package app.gyste.callpilot;

import android.app.Application;
import android.app.NotificationManager;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import app.gyste.callauth.NativeAuthController;
import app.gyste.callauth.SupabaseNativeAuth;
import app.gyste.callenrollment.DeviceEnrollment;
import app.gyste.callenrollment.KeystoreCallRecord;
import app.gyste.callenrollment.NativeCallLeaseStore;
import app.gyste.callenrollment.SupabaseDeviceRegistry;
import app.gyste.calltransport.IncomingCallReceiver;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.messaging.FirebaseMessaging;
import java.net.URI;
import java.time.Clock;
import java.util.Arrays;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;

/** Opt-in pilot's one application context. Absent configuration means no remote I/O. */
public final class GysteNativeApplication extends Application {
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    private NativeCallLeaseStore store;
    private DeviceEnrollment devices;
    private NativeAuthController auth;
    private volatile boolean configured;
    private volatile boolean retiring;

    @Override public void onCreate() {
        super.onCreate();
        if (!BuildConfig.GYSTE_REMOTE_CONFIGURED) return;
        try {
            var origin = URI.create(BuildConfig.GYSTE_SUPABASE_ORIGIN);
            var publicKey = BuildConfig.GYSTE_SUPABASE_KEY;
            var clock = Clock.systemUTC();
            var registry = new SupabaseDeviceRegistry(origin, publicKey);
            var gateway = new SupabaseNativeAuth(origin, publicKey, clock);
            var options = new FirebaseOptions.Builder()
                    .setApplicationId(BuildConfig.GYSTE_FIREBASE_APP_ID)
                    .setApiKey(BuildConfig.GYSTE_FIREBASE_API_KEY)
                    .setProjectId(BuildConfig.GYSTE_FIREBASE_PROJECT_ID)
                    .setGcmSenderId(BuildConfig.GYSTE_FIREBASE_SENDER_ID).build();
            FirebaseApp.initializeApp(this, options);
            store = new NativeCallLeaseStore(new KeystoreCallRecord(this), clock);
            devices = new DeviceEnrollment(store, registry);
            auth = new NativeAuthController(store, devices, gateway);
            NativeCallRuntime.configure(this, origin, publicKey, this::notificationSession, null);
            configured = true;
        } catch (RuntimeException invalidConfig) {
            // Fail closed; do not print project configuration or authentication material.
        }
    }

    boolean configured() { return configured; }
    boolean signedIn() { return session() != null; }
    private IncomingCallReceiver.Session session() {
        return retiring || store == null ? null : store.currentSession();
    }
    private IncomingCallReceiver.Session notificationSession() {
        var current = session();
        UUID install = current == null ? null : store.installation(current);
        return install != null && install.toString().equals(consentInstallation()) ? current : null;
    }
    private String consentInstallation() {
        return getSharedPreferences("gyste-native-notice-opt-in", Context.MODE_PRIVATE)
                .getString("installation", "");
    }
    boolean optedIn() {
        var current = session();
        UUID install = current == null ? null : store.installation(current);
        return install != null && install.toString().equals(consentInstallation());
    }
    private boolean saveOptIn(UUID installation) {
        return getSharedPreferences("gyste-native-notice-opt-in", Context.MODE_PRIVATE).edit()
                .putString("installation", installation.toString()).commit();
    }
    private void revokeOptIn() {
        getSharedPreferences("gyste-native-notice-opt-in", Context.MODE_PRIVATE).edit()
                .remove("installation").apply();
    }
    private void report(Consumer<String> completion, String message) {
        if (completion != null) main.post(() -> completion.accept(message));
    }
    void signIn(BooleanSupplier visible, String email, char[] password, Consumer<String> completion) {
        if (!configured || retiring || !visible.getAsBoolean()) {
            Arrays.fill(password, '\0');
            report(completion, "No se inició sesión.");
            return;
        }
        io.execute(() -> {
            try {
                boolean ok = !retiring && auth.signIn(visible, email, password);
                if (ok) revokeOptIn();
                report(completion, ok ? "Sesión iniciada. Puedes elegir activar los avisos."
                        : "No se inició sesión. Vuelve a abrir la pantalla de cuenta.");
            } catch (Exception failed) {
                report(completion, "No se pudo iniciar sesión. Revisa tus datos y conexión.");
            } finally { Arrays.fill(password, '\0'); }
        });
    }
    void enroll(BooleanSupplier visible, Consumer<String> completion) {
        var expected = session();
        if (!configured || expected == null || !visible.getAsBoolean() || !mayNotify()) {
            report(completion, "Inicia sesión y permite las notificaciones antes de activarlas.");
            return;
        }
        try {
            // Only an explicit foreground activation requests a new Firebase token.
            FirebaseMessaging.getInstance().getToken().addOnCompleteListener(result -> {
                if (!result.isSuccessful() || session() != expected || !visible.getAsBoolean()) {
                    report(completion, "No se activaron los avisos; vuelve a intentarlo con esta pantalla abierta.");
                    return;
                }
                register(expected, result.getResult(), completion, true);
            });
        } catch (RuntimeException failed) {
            report(completion, "No se activaron los avisos. Revisa la configuración del piloto.");
        }
    }
    void reEnrollRotatedToken(String token) {
        var current = session();
        if (configured && current != null && optedIn() && mayNotify()) register(current, token, null, false);
    }
    private void register(IncomingCallReceiver.Session expected, String token,
            Consumer<String> completion, boolean explicit) {
        io.execute(() -> {
            if (session() != expected || !mayNotify() || (!explicit && !optedIn())) {
                report(completion, "No se activaron los avisos.");
                return;
            }
            try {
                boolean ok = devices.enroll(expected, token) && session() == expected;
                if (ok && explicit) {
                    var id = store.installation(expected);
                    if (id == null) ok = false;
                    else ok = saveOptIn(id);
                }
                report(completion, ok ? "Dispositivo inscrito. Aún falta una llamada de prueba."
                        : "No se activaron los avisos: la sesión cambió.");
            } catch (Exception failed) {
                report(completion, "El servidor piloto no confirmó la inscripción.");
            }
        });
    }
    void signOut(Consumer<String> completion) {
        if (!configured || retiring) {
            report(completion, "No hay una sesión que cerrar.");
            return;
        }
        retiring = true; // immediately drop incoming work, while backend revocation is in flight
        revokeOptIn();
        NativeCallRuntime.sessionChanged();
        io.execute(() -> {
            try {
                auth.signOut();
                report(completion, "Sesión cerrada y baja del dispositivo procesada.");
            } catch (Exception failed) {
                report(completion, "No se pudo confirmar la baja remota. Los avisos quedan desactivados.");
            } finally {
                // A failed private-storage retirement must not re-enable this lease.
                if (store.currentSession() == null) retiring = false;
                NativeCallRuntime.sessionChanged();
            }
        });
    }
    private boolean mayNotify() {
        return getSystemService(NotificationManager.class).areNotificationsEnabled();
    }
}
