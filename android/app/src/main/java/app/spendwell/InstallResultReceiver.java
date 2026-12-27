package app.spendwell;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Android's installer answers here. */
public class InstallResultReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        AppUpdate.get(context).onInstallResult(intent);
    }
}
