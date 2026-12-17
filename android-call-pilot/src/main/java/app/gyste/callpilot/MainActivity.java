package app.gyste.callpilot;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.WindowInsets;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.ScrollView;
import android.text.util.Linkify;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;

public final class MainActivity extends Activity {
    private TextView status;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        CallAlert.ensureChannel(this);
        LinearLayout layout = layout(this);
        layout.addView(line(this, "GYSTE · Timbre en Android", 26));
        layout.addView(line(this, "Piloto local. No recibe llamadas reales ni necesita iniciar sesión.", 17));
        status = line(this, "", 16);
        layout.addView(status);
        addButton(layout, "Permitir notificaciones", v -> notifications());
        addButton(layout, "Ajustar sonido y vibración", v -> startActivity(new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()).putExtra(Settings.EXTRA_CHANNEL_ID, CallAlert.CHANNEL)));
        if (Build.VERSION.SDK_INT >= 34) {
            addButton(layout, "Permitir pantalla completa al bloquear", v -> startActivity(
                    new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:" + getPackageName()))));
        }
        addButton(layout, "Simular llamada ahora", v -> simulate(0));
        addButton(layout, "Simular llamada en 10 segundos", v -> simulate(10_000));
        addButton(layout, "Cancelar prueba", v -> { CallAlert.stop(this); status.setText("Prueba cancelada."); });
        addButton(layout, "Créditos del timbre", v -> showAttribution());
        ScrollView scroll = new ScrollView(this);
        scroll.addView(layout);
        scroll.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets margin = insets.getInsets(WindowInsets.Type.systemBars());
                view.setPadding(margin.left, margin.top, margin.right, margin.bottom);
            } else {
                view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                        insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            }
            return insets;
        });
        setContentView(scroll);
    }

    @Override protected void onResume() {
        super.onResume();
        String last = getSharedPreferences("pilot", MODE_PRIVATE).getString("last_action", "");
        String lastLabel = CallAlert.ACCEPT.equals(last) ? " Última prueba: aceptada."
                : CallAlert.DECLINE.equals(last) ? " Última prueba: rechazada." : "";
        status.setText((CallAlert.canNotify(this) ? "Notificaciones habilitadas." : "Activa las notificaciones para probar el timbre.")
                + (Build.VERSION.SDK_INT >= 34 && !CallAlert.manager(this).canUseFullScreenIntent()
                ? " La pantalla completa está desactivada; aparecerá un aviso." : "") + lastLabel);
    }

    private void simulate(long delay) {
        if (!CallAlert.canNotify(this)) { notifications(); return; }
        CallAlert.schedule(this, delay);
        if (delay > 0) status.setText("Pulsa Inicio o bloquea la pantalla. La prueba se prepara en 10 segundos; Android puede retrasar el aviso.");
    }

    private void notifications() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 28);
        } else {
            startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
        }
    }

    private void showAttribution() {
        StringBuilder text = new StringBuilder();
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(
                getResources().openRawResource(R.raw.gyste_ring_license), StandardCharsets.UTF_8))) {
            for (String line; (line = reader.readLine()) != null;) text.append(line).append('\n');
        } catch (IOException ignored) {
            text.append("Campana Model 500, CianMcCann. Adaptación CC BY-SA 3.0.");
        }
        TextView credits = line(this, text.toString(), 16);
        credits.setPadding(24, 8, 24, 8);
        Linkify.addLinks(credits, Linkify.WEB_URLS);
        ScrollView wrap = new ScrollView(this);
        wrap.addView(credits);
        new android.app.AlertDialog.Builder(this).setTitle("Créditos del timbre")
                .setView(wrap).setPositiveButton("Cerrar", null).show();
    }

    private void addButton(LinearLayout layout, String label, View.OnClickListener click) {
        Button button = new Button(this);
        button.setText(label);
        button.setOnClickListener(click);
        layout.addView(button);
    }

    static LinearLayout layout(Context context) {
        LinearLayout result = new LinearLayout(context);
        result.setOrientation(LinearLayout.VERTICAL);
        int p = (int) (context.getResources().getDisplayMetrics().density * 24);
        result.setPadding(p, p, p, p);
        return result;
    }

    static TextView line(Context context, String text, int sp) {
        TextView result = new TextView(context);
        result.setTextSize(sp);
        result.setText(text);
        return result;
    }
}
