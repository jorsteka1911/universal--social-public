package app.gyste.callauth;

import app.gyste.callenrollment.DeviceEnrollment;
import app.gyste.callenrollment.NativeCallLeaseStore;
import app.gyste.calltransport.IncomingCallReceiver;
import java.io.IOException;
import java.time.Instant;
import java.util.Arrays;
import java.util.Objects;
import java.util.UUID;
import java.util.function.BooleanSupplier;

/** The native account controller. No Intent, WebView or message can supply credentials here. */
public final class NativeAuthController {
    private final NativeCallLeaseStore leases;
    private final DeviceEnrollment devices;
    private final AuthSource gateway;
    private long epoch;
    private boolean signOutRunning;
    private boolean requestRunning;
    private String refreshToken;
    private IncomingCallReceiver.Session refreshOwner;

    public NativeAuthController(NativeCallLeaseStore leases, DeviceEnrollment devices, SupabaseNativeAuth gateway) {
        this(leases, devices, (AuthSource) gateway);
    }

    NativeAuthController(NativeCallLeaseStore leases, DeviceEnrollment devices, AuthSource gateway) {
        this.leases = Objects.requireNonNull(leases);
        this.devices = Objects.requireNonNull(devices);
        this.gateway = Objects.requireNonNull(gateway);
    }

    /** Call on controlled worker after a user gesture in the visible Activity. Takes ownership of passwordChars. */
    public boolean signIn(BooleanSupplier visible, String email, char[] passwordChars) throws IOException {
        long op = -1;
        try {
            synchronized (this) {
                if (visible == null || !visible.getAsBoolean() || signOutRunning || requestRunning
                    || refreshOwner != null || leases.currentSession() != null) return false;
                requestRunning = true;
                op = ++epoch;
            }
            VerifiedSession response = gateway.password(email, passwordChars);
            synchronized (this) {
                if (op != epoch || !visible.getAsBoolean()) return false;
                try {
                    leases.install(response.account, response.bearer, response.expiresAt);
                } catch (Exception failure) {
                    throw new IOException("Unable to activate native call session");
                }
                refreshOwner = leases.currentSession();
                if (refreshOwner == null) return false;
                refreshToken = response.refresh;
                return true;
            }
        } finally {
            if (passwordChars != null) Arrays.fill(passwordChars, '\0');
            finish(op);
        }
    }

    /** Single-flight rotation; call before the user bearer expires. Never retry a token automatically. */
    public boolean refresh(IncomingCallReceiver.Session expected) throws IOException {
        long op = -1;
        String token;
        synchronized (this) {
            if (expected == null || expected != refreshOwner || signOutRunning || requestRunning
                    || refreshToken == null || leases.currentSession() != expected) return false;
            requestRunning = true;
            op = ++epoch;
            token = refreshToken;
            // Responses can rotate refresh material. On failure require a fresh sign-in.
            refreshToken = null;
        }
        try {
            VerifiedSession response = gateway.refresh(token);
            synchronized (this) {
                if (op != epoch || expected != refreshOwner || !expected.account().equals(response.account)) return false;
                try {
                    if (!leases.rotate(expected, response.account, response.bearer, response.expiresAt)) return false;
                } catch (Exception failure) {
                    throw new IOException("Unable to refresh native call session");
                }
                refreshToken = response.refresh;
                return true;
            }
        } finally {
            finish(op);
        }
    }

    /** Off-main: invalidate pending responses, clear local credentials, and revoke the retired installation. */
    public void signOut() throws IOException {
        synchronized (this) {
            if (signOutRunning) return;
            signOutRunning = true;
            requestRunning = false;
            ++epoch;
            refreshToken = null;
            refreshOwner = null;
        }
        try {
            devices.revokeAndClear();
        } catch (Exception failure) {
            throw new IOException("Unable to finish device revocation");
        } finally {
            synchronized (this) { signOutRunning = false; }
        }
    }

    private synchronized void finish(long op) {
        if (op == epoch) requestRunning = false;
    }

    interface AuthSource {
        VerifiedSession password(String email, char[] password) throws IOException;
        VerifiedSession refresh(String token) throws IOException;
    }

    /** Package-private, never logs token fields or uses generated toString(). */
    static final class VerifiedSession {
        final UUID account;
        final String bearer, refresh;
        final Instant expiresAt;
        VerifiedSession(UUID account, String bearer, String refresh, Instant expiresAt) {
            this.account = account;
            this.bearer = bearer;
            this.refresh = refresh;
            this.expiresAt = expiresAt;
        }
    }
}
