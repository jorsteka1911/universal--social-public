package app.gyste.callpilot;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.widget.TextView;
import java.net.URI;
import java.util.UUID;

/** Non-exported notification action. Never connects media, accepts or relays an auth token. */
public final class NativeOpenCallActivity extends Activity {
    private static final String ACTION = "app.gyste.callpilot.OPEN_VERIFIED_CALL";
    private static final String DECLINE = "app.gyste.callpilot.DECLINE_VERIFIED_CALL";
    private static final String RECIPIENT = "call_recipient";
    private TextView status;
    private volatile int visit;
    private boolean handedOff;

    private static Uri key(UUID callId, UUID recipient, boolean decline) {
        return Uri.parse("gyste-native://" + (decline ? "decline" : "open") + "/" + recipient + "/" + callId);
    }

    static PendingIntent intent(Context app, UUID callId, UUID recipient) {
        return actionIntent(app, callId, recipient, false);
    }

    static PendingIntent declineIntent(Context app, UUID callId, UUID recipient) {
        return actionIntent(app, callId, recipient, true);
    }

    private static PendingIntent actionIntent(Context app, UUID callId, UUID recipient, boolean decline) {
        return PendingIntent.getActivity(app, 0,
                new Intent(app, NativeOpenCallActivity.class).setAction(decline ? DECLINE : ACTION)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        .setData(key(callId, recipient, decline))
                        .putExtra(NativeIncomingAlert.EXTRA, callId.toString())
                        .putExtra(RECIPIENT, recipient.toString()),
                PendingIntent.FLAG_IMMUTABLE);
    }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        status = new TextView(this);
        int p = (int) (24 * getResources().getDisplayMetrics().density);
        status.setPadding(p, p, p, p);
        status.setTextSize(18);
        setContentView(status);
    }

    @Override protected void onStart() {
        super.onStart();
        final int request = ++visit;
        final Intent command = getIntent();
        final UUID call = NativePushHint.uuid(command.getStringExtra(NativeIncomingAlert.EXTRA));
        final UUID recipient = NativePushHint.uuid(command.getStringExtra(RECIPIENT));
        final boolean decline = DECLINE.equals(command.getAction());
        if (handedOff || call == null || recipient == null
                || (decline ? !BuildConfig.GYSTE_NATIVE_DECLINE_CONFIGURED : !ACTION.equals(command.getAction()))
                || !key(call, recipient, decline).equals(command.getData())) {
            finish();
            return;
        }
        final var pending = NativeCallRuntime.beginOpen(call, recipient);
        if (pending == null) {
            status.setText("Abre tu cuenta de GYSTE para comprobar la llamada.");
            return;
        }
        status.setText("Comprobando la llamada…");
        new Thread(() -> {
            if (decline) {
                boolean confirmed = pending.decline(() -> visit == request);
                runOnUiThread(() -> {
                    if (visit != request || isFinishing() || isDestroyed()) return;
                    if (confirmed) { handedOff = true; finish(); }
                    else status.setText("No se confirmó el rechazo. Puedes revisar la llamada en GYSTE.");
                });
                return;
            }
            URI verified = pending.resolve();
            runOnUiThread(() -> {
                if (visit != request || isFinishing() || isDestroyed()) return;
                if (verified == null || !pending.stillValid()) {
                    status.setText("No hay una invitación vigente que se pueda abrir.");
                    return;
                }
                try {
                    // Only the app-owned HTTPS destination. Web signs in independently, checks
                    // the call recipient again, and asks the person to accept before using media.
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(verified.toString()))
                            .addCategory(Intent.CATEGORY_BROWSABLE));
                    handedOff = true;
                    NativeIncomingAlert.cancel(getApplicationContext(), call);
                    finish();
                } catch (ActivityNotFoundException unavailable) {
                    status.setText("No hay un navegador disponible para abrir la llamada.");
                }
            });
        }, "gyste-open-verified-call").start();
    }

    @Override protected void onStop() {
        ++visit;
        super.onStop();
    }
}
