package app.spendwell;

import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Log;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Updates from inside the app. It reads android.json from the newest release of the public updates
 * repository, downloads the APK it names, checks it and hands it to Android's installer. Android
 * only accepts it when it is signed with the same key as this app, and keeps the app's data.
 */
final class AppUpdate {

    enum Status { IDLE, CHECKING, DOWNLOADING, READY, INSTALLING, FAILED }

    private static final String TAG = "AppUpdate";
    private static final long EVERY_MS = 4 * 60 * 60_000L;
    private static final int JOB_ID = 1;
    private static final String EXTRA_QUIET = "quiet";

    private static final class Release {
        final long code;
        final String name;
        final String url;
        final long size;
        final String sha256;

        Release(JSONObject json) throws JSONException {
            code = json.getLong("versionCode");
            name = json.getString("versionName");
            url = json.getString("url");
            size = json.getLong("size");
            sha256 = json.getString("sha256");
        }
    }

    /** What happened, and what to do about it. */
    private static final class Problem {
        final String title;
        final String hint;

        Problem(String title, String hint) {
            this.title = title;
            this.hint = hint;
        }
    }

    private static final class Cancelled extends IOException {}

    private static AppUpdate instance;

    static synchronized AppUpdate get(Context context) {
        if (instance == null) instance = new AppUpdate(context.getApplicationContext());
        return instance;
    }

    private final Context app;
    private final SharedPreferences settings;
    private final File file;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();

    private Status status = Status.IDLE;
    private Release latest;
    private double progress;
    private Problem error;
    private long checkedAt;
    /** Downloading without having been asked to, so the app says nothing about it yet. */
    private boolean isQuiet;
    private boolean isCancelled;
    /** Update was tapped, and Android's setting for it is open. */
    private boolean isWaitingForPermission;
    /** Android's own "Update this app?" is on the screen. */
    private boolean isAsking;
    private Runnable listener = () -> {};

    private AppUpdate(Context app) {
        this.app = app;
        settings = app.getSharedPreferences("updates", Context.MODE_PRIVATE);
        file = new File(app.getCacheDir(), "update.apk");
    }

    void setListener(Runnable listener) {
        this.listener = listener;
    }

    synchronized JSONObject view() throws JSONException {
        JSONObject view = new JSONObject()
            .put("kind", "android")
            .put("automatic", isAutomatic())
            .put("status", status.name().toLowerCase(java.util.Locale.ROOT))
            .put("latest", latest == null ? JSONObject.NULL : new JSONObject().put("version", latest.name).put("size", latest.size))
            .put("progress", progress)
            .put("isQuiet", isQuiet)
            .put("error", error == null ? JSONObject.NULL : new JSONObject().put("title", error.title).put("hint", error.hint))
            .put("checkedAt", checkedAt == 0 ? JSONObject.NULL : checkedAt);
        return view.put("needsPermission", !canInstall());
    }

    /** The app came to the front. */
    synchronized void resume() {
        if (isWaitingForPermission) {
            isWaitingForPermission = false;
            if (canInstall()) {
                update();
                return;
            }
            changed();
        }
        if (isAsking) {
            // Left without an answer, or answered, in which case Android is about to close the app.
            isAsking = false;
            if (status == Status.INSTALLING) set(Status.READY, null);
        }
        if (System.currentTimeMillis() - checkedAt > EVERY_MS) check(false);
    }

    synchronized void check(boolean isByHand) {
        if (status != Status.IDLE && status != Status.FAILED) return;
        set(Status.CHECKING, null);
        worker.execute(() -> {
            try {
                Release found = new Release(new JSONObject(readText(new URL(BuildConfig.UPDATES_URL))));
                boolean isNewer = found.code > installedCode();
                boolean isDownloaded = isNewer && file.length() == found.size && found.sha256.equalsIgnoreCase(sha256());
                if (!isNewer) file.delete();
                synchronized (this) {
                    checkedAt = System.currentTimeMillis();
                    latest = isNewer ? found : null;
                    set(isDownloaded ? Status.READY : Status.IDLE, null);
                    if (isDownloaded) installWhenUnused();
                    else if (isNewer && isAutomatic()) download(true);
                }
            } catch (Exception e) {
                Log.w(TAG, "Could not check for updates", e);
                if (isByHand) set(Status.FAILED, new Problem("Couldn’t check for updates", "Check your connection"));
                else set(Status.IDLE, null);
            }
        });
    }

    /** The user said yes. */
    synchronized void update() {
        if (latest == null || status == Status.CHECKING || status == Status.INSTALLING) return;
        if (!canInstall()) {
            isWaitingForPermission = true;
            Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + app.getPackageName()));
            app.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            return;
        }
        if (status == Status.DOWNLOADING) {
            isQuiet = false;
            changed();
        } else if (status == Status.READY) {
            install(false);
        } else {
            download(false);
        }
    }

    synchronized void cancel() {
        if (status == Status.DOWNLOADING) isCancelled = true;
    }

    synchronized void setAutomatic(boolean isAutomatic) {
        settings.edit().putBoolean("automatic", isAutomatic).apply();
        if (!isAutomatic) app.getSystemService(JobScheduler.class).cancel(JOB_ID);
        else if (status == Status.READY) installWhenUnused();
        else if (status == Status.IDLE && latest != null) download(true);
        changed();
    }

    private boolean isAutomatic() {
        return settings.getBoolean("automatic", true);
    }

    private synchronized void download(boolean quiet) {
        Release release = latest;
        isQuiet = quiet;
        isCancelled = false;
        progress = 0;
        set(Status.DOWNLOADING, null);
        worker.execute(() -> {
            try {
                fetch(release);
                if (!release.sha256.equalsIgnoreCase(sha256())) throw new IOException("The file is not the one that was released");
                synchronized (this) {
                    boolean isWanted = !isQuiet;
                    isQuiet = false;
                    set(Status.READY, null);
                    if (isWanted) install(false);
                    else installWhenUnused();
                }
            } catch (Cancelled e) {
                file.delete();
                set(Status.IDLE, null);
            } catch (Exception e) {
                Log.w(TAG, "Could not download the update", e);
                file.delete();
                synchronized (this) {
                    if (isQuiet) set(Status.IDLE, null);
                    else set(Status.FAILED, new Problem("Download stopped", "Check your connection"));
                    isQuiet = false;
                }
            }
        });
    }

    /** Asks Android to run {@link UpdateJob} while the phone lies unused. Before Android 12 every install needs a tap. */
    private void installWhenUnused() {
        if (Build.VERSION.SDK_INT < 31 || !isAutomatic() || !canInstall()) return;
        JobInfo job = new JobInfo.Builder(JOB_ID, new ComponentName(app, UpdateJob.class)).setRequiresDeviceIdle(true).build();
        app.getSystemService(JobScheduler.class).schedule(job);
    }

    /** From {@link UpdateJob}, maybe in a new process that has not checked anything yet. */
    void installQuietly(Runnable done) {
        worker.execute(() -> {
            try {
                Release found = new Release(new JSONObject(readText(new URL(BuildConfig.UPDATES_URL))));
                synchronized (this) {
                    boolean isReady = found.code > installedCode() && file.length() == found.size && found.sha256.equalsIgnoreCase(sha256());
                    if (isReady && isAutomatic() && canInstall() && status != Status.INSTALLING) {
                        latest = found;
                        install(true);
                    }
                }
            } catch (Exception e) {
                Log.w(TAG, "Could not update in the background", e);
            }
            done.run();
        });
    }

    private synchronized void install(boolean quiet) {
        set(Status.INSTALLING, null);
        worker.execute(() -> {
            PackageInstaller installer = app.getPackageManager().getPackageInstaller();
            PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            params.setAppPackageName(app.getPackageName());
            params.setSize(file.length());
            // Without a question where Android allows it. Otherwise it answers STATUS_PENDING_USER_ACTION.
            if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
            int id = -1;
            try {
                id = installer.createSession(params);
                try (PackageInstaller.Session session = installer.openSession(id)) {
                    try (InputStream in = new FileInputStream(file); OutputStream out = session.openWrite("spendwell.apk", 0, file.length())) {
                        copy(in, out);
                        session.fsync(out);
                    }
                    Intent answer = new Intent(app, InstallResultReceiver.class).putExtra(EXTRA_QUIET, quiet);
                    int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
                    session.commit(PendingIntent.getBroadcast(app, id, answer, flags).getIntentSender());
                }
            } catch (Exception e) {
                Log.w(TAG, "Could not start the installer", e);
                if (id != -1) abandon(id);
                if (quiet) set(Status.READY, null);
                else set(Status.FAILED, new Problem("Android couldn’t start the update", "Nothing has changed"));
            }
        });
    }

    /** Android's answer. After a success it has already closed the old version, so that case rarely gets here. */
    void onInstallResult(Intent answer) {
        boolean quiet = answer.getBooleanExtra(EXTRA_QUIET, false);
        int result = answer.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        Log.i(TAG, "Installer: " + result + " " + answer.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
        if (result == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent question = answer.getParcelableExtra(Intent.EXTRA_INTENT);
            if (quiet || question == null) {
                // Nobody is there to answer. The app asks next time it is open.
                abandon(answer.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1));
                set(Status.READY, null);
            } else {
                synchronized (this) {
                    isAsking = true;
                }
                app.startActivity(question.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            }
        } else if (result == PackageInstaller.STATUS_SUCCESS) {
            file.delete();
            set(Status.IDLE, null);
        } else if (quiet || result == PackageInstaller.STATUS_FAILURE_ABORTED) {
            set(Status.READY, null);
        } else if (result == PackageInstaller.STATUS_FAILURE_STORAGE) {
            set(Status.FAILED, new Problem("Not enough space", "Free some up on this phone"));
        } else {
            set(Status.FAILED, new Problem("Android couldn’t install the update", "Nothing has changed"));
        }
    }

    private void abandon(int session) {
        try {
            app.getPackageManager().getPackageInstaller().abandonSession(session);
        } catch (RuntimeException e) {
            Log.w(TAG, "The install was already over", e);
        }
    }

    private boolean canInstall() {
        return Build.VERSION.SDK_INT < 26 || app.getPackageManager().canRequestPackageInstalls();
    }

    private long installedCode() throws Exception {
        PackageInfo info = app.getPackageManager().getPackageInfo(app.getPackageName(), 0);
        return Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode;
    }

    private synchronized void set(Status status, Problem error) {
        this.status = status;
        this.error = error;
        changed();
    }

    private void changed() {
        listener.run();
    }

    private static HttpURLConnection open(URL url) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) url.openConnection();
        connection.setConnectTimeout(15_000);
        connection.setReadTimeout(30_000);
        connection.setUseCaches(false);
        if (connection.getResponseCode() != 200) throw new IOException("HTTP " + connection.getResponseCode());
        return connection;
    }

    private static String readText(URL url) throws IOException {
        HttpURLConnection connection = open(url);
        try (InputStream in = connection.getInputStream()) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            copy(in, out);
            return out.toString("UTF-8");
        } finally {
            connection.disconnect();
        }
    }

    private void fetch(Release release) throws IOException {
        HttpURLConnection connection = open(new URL(new URL(BuildConfig.UPDATES_URL), release.url));
        try (InputStream in = connection.getInputStream(); OutputStream out = new FileOutputStream(file)) {
            byte[] buffer = new byte[64 * 1024];
            long done = 0;
            for (int n; (n = in.read(buffer)) != -1; ) {
                out.write(buffer, 0, n);
                done += n;
                synchronized (this) {
                    if (isCancelled) throw new Cancelled();
                    double share = Math.min(1, (double) done / release.size);
                    if (share - progress >= 0.02 || share == 1) {
                        progress = share;
                        changed();
                    }
                }
            }
        } finally {
            connection.disconnect();
        }
    }

    private String sha256() throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new DigestInputStream(new FileInputStream(file), digest)) {
            byte[] buffer = new byte[64 * 1024];
            while (in.read(buffer) != -1) { /* The stream feeds the digest. */ }
        }
        StringBuilder hex = new StringBuilder();
        for (byte b : digest.digest()) hex.append(String.format("%02x", b));
        return hex.toString();
    }

    private static void copy(InputStream in, OutputStream out) throws IOException {
        byte[] buffer = new byte[64 * 1024];
        for (int n; (n = in.read(buffer)) != -1; ) out.write(buffer, 0, n);
    }
}
