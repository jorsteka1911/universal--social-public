package app.gyste.callenrollment;

import app.gyste.calltransport.IncomingCallReceiver;
import java.util.Objects;
import java.util.UUID;

/** Worker-side boundary: never persist FCM tokens separately, or queue for a stale user. */
public final class DeviceEnrollment {
    private final NativeCallLeaseStore sessions;
    private final UserScopedRegistry registry;

    public DeviceEnrollment(NativeCallLeaseStore sessions, UserScopedRegistry registry) {
        this.sessions = Objects.requireNonNull(sessions);
        this.registry = Objects.requireNonNull(registry);
    }

    /** Run on a bounded worker, not Android main thread. Share one instance per account controller. */
    public synchronized boolean enroll(IncomingCallReceiver.Session expected, String fcmToken) throws Exception {
        UUID id = expected == null ? null : sessions.installation(expected);
        if (id == null || fcmToken == null || !fcmToken.matches("[a-zA-Z0-9_:.-]{20,4096}")) return false;
        registry.register(expected.accessToken(), id, fcmToken);
        // A direct logout/account change invalidates this result even if the request raced with it.
        return id.equals(sessions.installation(expected));
    }

    /** Invalidate and clear locally first; revoke the exact retired installation even after a switch. */
    public synchronized void revokeAndClear() throws Exception {
        var retired = sessions.retireCurrent();
        if (retired != null) registry.revoke(retired.bearer, retired.installation);
    }

    public interface UserScopedRegistry {
        // HTTPS only to configured backend. Authenticated user's bearer, never device- or service-wide credentials.
        void register(String bearer, UUID installationId, String fcmToken) throws Exception;
        void revoke(String bearer, UUID installationId) throws Exception;
    }
}
