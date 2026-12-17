package app.gyste.callpilot;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public final class NativeSilenceReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context app, Intent intent) {
        // This is local silence, not a server-side decline. Retain the seen marker.
        NativeIncomingAlert.cancel(app, NativePushHint.uuid(intent.getStringExtra(NativeIncomingAlert.EXTRA)));
    }
}
