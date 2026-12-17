package app.gyste.callenrollment;

import app.gyste.calltransport.IncomingCallReceiver;
import java.time.Clock;
import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/**
 * Session provider owned by the native Android account controller.
 * Only pass a user verified by the project's authenticated sign-in API.
 * No token is obtained from FCM, an exported intent, an unverified JWT decode, or the web.
 */
public final class NativeCallLeaseStore {
    private static final long MAX_TOKEN_SECONDS = 7200;
    private static final long MIN_TOKEN_SECONDS = 10;
    private final PrivateRecord disk;
    private final Clock clock;
    private Lease active;
    private boolean restored;

    public NativeCallLeaseStore(PrivateRecord disk, Clock clock) {
        this.disk = Objects.requireNonNull(disk);
        this.clock = Objects.requireNonNull(clock);
    }

    /** Source accepts a validated result from a trusted native auth adapter, not raw app-link input. */
    public synchronized void install(UUID verifiedUser, String accessToken, Instant expiresAt) throws Exception {
        requireUsable(verifiedUser, accessToken, expiresAt);
        // A re-login (including the same account) always receives a new lease and installation ID.
        clear();
        Lease next = new Lease(verifiedUser, UUID.randomUUID(), accessToken, expiresAt);
        disk.save(next.account, next.installation, next.token, next.expiresAt);
        active = next;
    }

    /** Retain the same Session identity on normal refresh; a stale refresh cannot reopen a logout. */
    public synchronized boolean rotate(IncomingCallReceiver.Session expected, UUID verifiedUser,
            String accessToken, Instant expiresAt) throws Exception {
        Lease old = loadOnce();
        if (old == null || old.session != expected || !old.account.equals(verifiedUser)) return false;
        requireUsable(verifiedUser, accessToken, expiresAt);
        disk.save(old.account, old.installation, accessToken, expiresAt);
        old.token = accessToken;
        old.expiresAt = expiresAt;
        return true;
    }

    public synchronized IncomingCallReceiver.Session currentSession() {
        Lease lease = loadOnce();
        return lease != null && usable(lease.account, lease.token, lease.expiresAt) ? lease.session : null;
    }

    /** Invalidate live workers first. A storage error is surfaced and must not be hidden. */
    public synchronized void clear() throws Exception {
        active = null;
        restored = true;
        disk.clear();
    }

    public synchronized UUID installation(IncomingCallReceiver.Session expected) {
        Lease old = loadOnce();
        return old != null && old.session == expected && usable(old.account, old.token, old.expiresAt)
                ? old.installation : null;
    }

    /** Capture the revocation scope and invalidate the current lease before any network waits. */
    synchronized Retirement retireCurrent() throws Exception {
        Lease old = loadOnce();
        Retirement info = old != null && usable(old.account, old.token, old.expiresAt)
                ? new Retirement(old.installation, old.token) : null;
        clear();
        return info;
    }

    static final class Retirement {
        final UUID installation;
        final String bearer;
        Retirement(UUID installation, String bearer) {
            this.installation = installation;
            this.bearer = bearer;
        }
    }

    private Lease loadOnce() {
        if (!restored) {
            restored = true;
            try {
                Record r = disk.load();
                if (r != null && r.installation != null && usable(r.account, r.accessToken, r.expiresAt))
                    active = new Lease(r.account, r.installation, r.accessToken, r.expiresAt);
            } catch (Exception ignored) {
                // Storage locked, missing key, or invalid ciphertext: no session, no notification.
                // Recreate the provider after the user unlocks or signs in again.
                active = null;
            }
        }
        return active;
    }

    private void requireUsable(UUID account, String token, Instant expiresAt) {
        if (!usable(account, token, expiresAt)) throw new IllegalArgumentException("Invalid or expired call lease");
    }

    private boolean usable(UUID account, String token, Instant expiresAt) {
        Instant now = clock.instant();
        // Access token obtained from Supabase sign-in, never a service API key.
        return account != null && token != null && token.length() <= 8192
            && token.matches("[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+")
            && expiresAt != null && expiresAt.isAfter(now.plusSeconds(MIN_TOKEN_SECONDS))
            && !expiresAt.isAfter(now.plusSeconds(MAX_TOKEN_SECONDS));
    }

    private final class Lease {
        private final UUID account;
        private final UUID installation;
        private final IncomingCallReceiver.Session session;
        private String token;
        private Instant expiresAt;

        private Lease(UUID account, UUID installation, String token, Instant expiresAt) {
            this.account = account;
            this.installation = installation;
            this.token = token;
            this.expiresAt = expiresAt;
            this.session = new IncomingCallReceiver.Session(account, () -> {
                synchronized (NativeCallLeaseStore.this) {
                    if (active != this || !usable(this.account, this.token, this.expiresAt))
                        throw new IllegalStateException("Call lease no longer available");
                    return this.token;
                }
            });
        }
    }

    public interface PrivateRecord {
        Record load() throws Exception;
        void save(UUID account, UUID installation, String accessToken, Instant expiresAt) throws Exception;
        void clear() throws Exception;
    }

    /** Class, not record: do not accidentally expose a credential in generated toString(). */
    public static final class Record {
        private final UUID account;
        private final UUID installation;
        private final String accessToken;
        private final Instant expiresAt;
        public Record(UUID account, UUID installation, String accessToken, Instant expiresAt) {
            this.account = account;
            this.installation = installation;
            this.accessToken = accessToken;
            this.expiresAt = expiresAt;
        }
    }
}
