package app.spendwell;

import android.app.job.JobParameters;
import android.app.job.JobService;

/** Installs a downloaded update while nobody is using the phone, when automatic updates are on. */
public class UpdateJob extends JobService {

    @Override
    public boolean onStartJob(JobParameters params) {
        AppUpdate.get(this).installQuietly(() -> jobFinished(params, false));
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        // The phone is in use again. The app plans the job anew when it next opens.
        return false;
    }
}
