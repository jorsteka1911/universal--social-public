package app.gyste.callpilot;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.util.UUID;

/** A passive presentation of an already posted, locally verified notification. */
public final class NativeIncomingScreen extends Activity {
    private static final String PRESENT = "app.gyste.callpilot.PRESENT_VERIFIED_CALL";
    private static final String RECIPIENT = "call_recipient";
    private static final String DEADLINE = "call_deadline";
    private final Handler timer = new Handler(Looper.getMainLooper());
    private UUID call, recipient;
    private long deadline, elapsedDeadline, initialGrace;
    private boolean wasPresent, dispatching;
    private Button open, dismiss;

    private static Uri key(UUID call, UUID recipient) {
        return Uri.parse("gyste-native://present/" + recipient + "/" + call);
    }

    static PendingIntent intent(Context app, UUID call, UUID recipient, long deadline) {
        return PendingIntent.getActivity(app, 0,
                new Intent(app, NativeIncomingScreen.class).setAction(PRESENT)
                        .setData(key(call, recipient))
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        .putExtra(NativeIncomingAlert.EXTRA, call.toString())
                        .putExtra(RECIPIENT, recipient.toString())
                        .putExtra(DEADLINE, deadline),
                PendingIntent.FLAG_IMMUTABLE);
    }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        Intent data = getIntent();
        call = NativePushHint.uuid(data.getStringExtra(NativeIncomingAlert.EXTRA));
        recipient = NativePushHint.uuid(data.getStringExtra(RECIPIENT));
        deadline = data.getLongExtra(DEADLINE, 0);
        long now = SystemClock.elapsedRealtime();
        long left = AlertWindow.remaining(deadline, System.currentTimeMillis(), Long.MAX_VALUE, now);
        if (!PRESENT.equals(data.getAction()) || call == null || recipient == null
                || !key(call, recipient).equals(data.getData()) || left <= 0) {
            finish();
            return;
        }
        // Preserve the original elapsed deadline over activity recreation.
        elapsedDeadline = state == null ? now + left : Math.min(now + left, state.getLong(DEADLINE, 0));
        initialGrace = now + 800;
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        int padding = (int) (24 * getResources().getDisplayMetrics().density);
        var panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setGravity(Gravity.CENTER);
        panel.setPadding(padding, padding, padding, padding);
        var title = new TextView(this);
        title.setText("Llamada entrante de GYSTE");
        title.setTextSize(25);
        title.setGravity(Gravity.CENTER);
        panel.addView(title);
        var explanation = new TextView(this);
        explanation.setText("La llamada no se abre hasta que tú lo decidas.");
        explanation.setGravity(Gravity.CENTER);
        explanation.setPadding(0, padding, 0, padding);
        panel.addView(explanation);
        open = new Button(this);
        open.setText("Abrir llamada");
        open.setEnabled(false);
        open.setOnClickListener(v -> forward(false));
        panel.addView(open);
        dismiss = new Button(this);
        dismiss.setText(BuildConfig.GYSTE_NATIVE_DECLINE_CONFIGURED ? "Rechazar" : "Silenciar");
        dismiss.setEnabled(false);
        dismiss.setOnClickListener(v -> {
            if (BuildConfig.GYSTE_NATIVE_DECLINE_CONFIGURED) forward(true);
            else if (active()) {
                NativeIncomingAlert.cancel(getApplicationContext(), call);
                finish();
            }
        });
        panel.addView(dismiss);
        setContentView(panel);
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        state.putLong(DEADLINE, elapsedDeadline);
        super.onSaveInstanceState(state);
    }

    private boolean active() {
        return AlertWindow.remaining(deadline, System.currentTimeMillis(), elapsedDeadline,
                SystemClock.elapsedRealtime()) > 0 && NativeIncomingAlert.isPosted(this, call);
    }

    private final Runnable check = new Runnable() {
        @Override public void run() {
            if (isFinishing() || open == null) return;
            boolean live = active();
            if (live) wasPresent = true;
            if (!live && (wasPresent || SystemClock.elapsedRealtime() >= initialGrace)) {
                finish();
                return;
            }
            open.setEnabled(live && !dispatching);
            dismiss.setEnabled(live && !dispatching);
            timer.postDelayed(this, 350);
        }
    };

    private void forward(boolean decline) {
        if (dispatching || !active()) return;
        dispatching = true;
        try {
            // The action activity still re-reads the exact invitation for the
            // recipient's current account before opening or declining it.
            (decline ? NativeOpenCallActivity.declineIntent(this, call, recipient)
                     : NativeOpenCallActivity.intent(this, call, recipient)).send();
            finish();
        } catch (PendingIntent.CanceledException unavailable) {
            dispatching = false;
        }
    }

    @Override protected void onStart() {
        super.onStart();
        check.run();
    }

    @Override protected void onStop() {
        timer.removeCallbacks(check);
        super.onStop();
    }
}
