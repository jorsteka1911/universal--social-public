package app.gyste.callpilot;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.text.TextUtils;
import android.view.View;
import android.view.WindowManager;
import android.view.WindowInsets;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.util.concurrent.atomic.AtomicBoolean;

/** Native foreground-only opt-in for the pilot; no incoming Intent credentials. */
public final class NativeAccountActivity extends Activity {
    private final AtomicBoolean visible = new AtomicBoolean();
    private GysteNativeApplication app;
    private TextView status;
    private EditText email, password;
    private Button signIn, enroll, signOut;
    private boolean busy;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        app = (GysteNativeApplication) getApplication();
        LinearLayout form = MainActivity.layout(this);
        form.addView(MainActivity.line(this, "GYSTE · Avisos nativos de prueba", 25));
        form.addView(MainActivity.line(this, "Recibir un timbre no conecta la llamada. Este piloto aún no permite responder.", 16));
        status = MainActivity.line(this, "", 16);
        form.addView(status);
        if (app.configured()) {
            form.addView(MainActivity.line(this, "Cuenta de prueba de " + BuildConfig.GYSTE_SUPABASE_ORIGIN, 15));
            email = field("Correo de la cuenta", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS);
            password = field("Contraseña", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
            form.addView(email);
            form.addView(password);
            signIn = button(form, "Iniciar sesión", v -> enter());
            button(form, "Permitir avisos en Android", v -> {
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                        != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 29);
                else startActivity(new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName()));
            });
            enroll = button(form, "Inscribir este teléfono para avisos", v -> {
                if (!visible.get() || busy) return;
                busy = true;
                refresh();
                app.enroll(visible::get, this::result);
            });
            signOut = button(form, "Cerrar/restablecer sesión y dar de baja", v -> {
                if (!visible.get() || busy) return;
                busy = true;
                refresh();
                app.signOut(this::result);
            });
        }
        button(form, "Abrir prueba local del timbre", v -> startActivity(new Intent(this, MainActivity.class)));
        ScrollView scroll = new ScrollView(this);
        scroll.addView(form);
        scroll.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                var margin = insets.getInsets(WindowInsets.Type.systemBars());
                view.setPadding(margin.left, margin.top, margin.right, margin.bottom);
            } else {
                view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                        insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            }
            return insets;
        });
        setContentView(scroll);
    }
    @Override protected void onResume() { super.onResume(); visible.set(true); refresh(); }
    @Override protected void onPause() {
        visible.set(false);
        if (password != null) password.getText().clear();
        super.onPause();
    }
    private void enter() {
        if (!visible.get() || busy) return;
        String address = email.getText().toString().trim();
        var entered = password.getText();
        if (address.isEmpty() || entered.length() == 0) {
            status.setText("Escribe tu correo y contraseña de prueba.");
            return;
        }
        char[] chars = new char[entered.length()];
        TextUtils.getChars(entered, 0, entered.length(), chars, 0);
        entered.clear();
        busy = true;
        refresh();
        app.signIn(visible::get, address, chars, this::result);
    }
    private void result(String text) {
        if (isFinishing() || isDestroyed()) return;
        busy = false;
        refresh();
        status.setText(text);
    }
    private void refresh() {
        if (!app.configured()) {
            status.setText("Modo sin conexión remota. Este APK no contiene la configuración de un entorno de prueba.");
            return;
        }
        boolean authenticated = app.signedIn();
        email.setEnabled(!authenticated && !busy);
        password.setEnabled(!authenticated && !busy);
        signIn.setEnabled(!authenticated && !busy);
        enroll.setEnabled(authenticated && !busy);
        signOut.setEnabled(!busy);
        status.setText(busy ? "Comprobando..." : authenticated
                ? (app.optedIn() ? "Inscripción local registrada. Audibilidad no verificada." : "Sesión disponible; avisos sin activar.")
                : "No hay una sesión nativa activa.");
    }
    private EditText field(String label, int type) {
        EditText edit = new EditText(this);
        edit.setHint(label);
        edit.setInputType(type);
        edit.setSaveEnabled(false);
        edit.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        edit.setSingleLine(true);
        return edit;
    }
    private Button button(LinearLayout form, String label, View.OnClickListener action) {
        Button button = new Button(this);
        button.setText(label);
        button.setOnClickListener(action);
        form.addView(button);
        return button;
    }
}
