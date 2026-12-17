package app.gyste.callpilot;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public final class CallActionReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        if (CallAlert.FIRE.equals(intent.getAction())) {
            CallAlert.fireScheduled(context, intent.getStringExtra(CallAlert.EXTRA));
        } else if (CallAlert.DECLINE.equals(intent.getAction())) {
            CallAlert.complete(context, intent.getStringExtra(CallAlert.EXTRA), CallAlert.DECLINE);
        }
    }
}
