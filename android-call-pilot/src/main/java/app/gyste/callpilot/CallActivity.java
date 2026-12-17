package app.gyste.callpilot;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

public final class CallActivity extends Activity {
    private String id;
    private boolean registered;
    private final BroadcastReceiver closed = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            if (id != null && id.equals(intent.getStringExtra(CallAlert.EXTRA))) finish();
        }
    };

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                    | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        IntentFilter filter = new IntentFilter(CallAlert.COMPLETED);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(closed, filter, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(closed, filter);
        registered = true;
        render(getIntent());
    }
    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        render(intent);
    }
    @Override protected void onResume() {
        super.onResume();
        if (!CallAlert.active(this, id)) finish();
    }
    @Override protected void onDestroy() {
        if (registered) unregisterReceiver(closed);
        super.onDestroy();
    }
    private void render(Intent intent) {
        id = intent.getStringExtra(CallAlert.EXTRA);
        if (!CallAlert.active(this, id)) { finish(); return; }
        if (CallAlert.ACCEPT.equals(intent.getAction())) { complete(CallAlert.ACCEPT); return; }
        LinearLayout layout = MainActivity.layout(this);
        layout.setGravity(Gravity.CENTER);
        TextView title = MainActivity.line(this, "GYSTE · Llamada de prueba", 26);
        layout.addView(title);
        layout.addView(MainActivity.line(this, "Simulación local, sin micrófono ni cámara.", 17));
        Button accept = new Button(this);
        accept.setText("Aceptar");
        accept.setOnClickListener(v -> complete(CallAlert.ACCEPT));
        layout.addView(accept);
        Button decline = new Button(this);
        decline.setText("Rechazar");
        decline.setOnClickListener(v -> complete(CallAlert.DECLINE));
        layout.addView(decline);
        setContentView(layout);
    }
    private void complete(String action) {
        CallAlert.complete(this, id, action);
        finish();
    }
}
