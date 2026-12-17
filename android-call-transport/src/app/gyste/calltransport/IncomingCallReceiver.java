package app.gyste.calltransport;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Headless gate for a future Android push adapter. A push is a hint, never a call
 * authorization. Call on an I/O worker; the sink must not block or reenter this gate.
 */
public final class IncomingCallReceiver {
    static final long MAX_REMAINING_MS = 60_000;
    private static final long RETAIN_MS = 120_000;
    private static final int MAX_TRACKED_IDS = 256;
    private static final String VERSION = "1";
    private static final String KIND = "gyste_call_changed";
    private final InvitationSource source;
    private final AlertSink sink;
    private final Clock clock;
    private final Map<UUID, Entry> tracked = new HashMap<>();
    private Session session;

    public IncomingCallReceiver(InvitationSource source, AlertSink sink, Clock clock) {
        this.source = java.util.Objects.requireNonNull(source);
        this.sink = java.util.Objects.requireNonNull(sink);
        this.clock = java.util.Objects.requireNonNull(clock);
    }

    /** Called only by trusted app auth, not push. Clear alerts before replacing auth. */
    public synchronized void replaceSession(Session next) {
        if (next == session) return;
        session = next;
        List<UUID> toCancel = new ArrayList<>();
        tracked.forEach((id, entry) -> { if (!entry.terminal()) toCancel.add(id); });
        tracked.clear();
        // The adapter must implement idempotent exact-ID cancel and must not throw.
        for (UUID id : toCancel) sink.cancel(id);
    }

    public Result receive(Map<String, String> data) {
        if (data == null || !VERSION.equals(data.get("v")) || !KIND.equals(data.get("kind"))) return Result.IGNORED;
        UUID callId = parseUuid(data.get("call_id"));
        UUID recipient = parseUuid(data.get("recipient_id"));
        if (callId == null || recipient == null) return Result.IGNORED;
        Session requestSession;
        synchronized (this) {
            requestSession = session;
            if (requestSession == null || !recipient.equals(requestSession.account())) return Result.IGNORED;
        }
        Invitation authoritative;
        try {
            // The source is required to fetch/refresh user authorization scoped to
            // this session; it must not use a privileged service credential.
            authoritative = source.read(requestSession, callId);
        } catch (Exception notVerified) {
            return Result.UNAVAILABLE;
        }
        synchronized (this) {
            if (session != requestSession || authoritative == null
                    || !callId.equals(authoritative.id()) || !recipient.equals(authoritative.recipientId())
                    || authoritative.callerId() == null || recipient.equals(authoritative.callerId())
                    || authoritative.expiresAt() == null || authoritative.status() == null) {
                return Result.IGNORED;
            }
            Instant now = clock.instant();
            tracked.entrySet().removeIf(entry -> !entry.getValue().keepUntil().isAfter(now));
            Entry old = tracked.get(callId);
            if (old != null && old.terminal()) return Result.DUPLICATE;
            if (!authoritative.expiresAt().isAfter(now) || authoritative.status() != Status.PENDING) {
                if (old != null || tracked.size() < MAX_TRACKED_IDS) {
                    // Once closed, a late pending lookup for the same ID cannot reopen it.
                    tracked.put(callId, new Entry(true, now.plusMillis(RETAIN_MS)));
                }
                // The device notification can outlive this process and its in-memory map.
                // This row is already authenticated and exact; cancel even after recreation.
                sink.cancel(callId);
                return Result.CLOSED;
            }
            if (authoritative.expiresAt().isAfter(now.plusMillis(MAX_REMAINING_MS))) return Result.IGNORED;
            if (old != null) return Result.DUPLICATE;
            if (tracked.size() >= MAX_TRACKED_IDS) return Result.IGNORED;
            // Do not surface names, URLs or capabilities from the transport.
            // Implement equivalent Android per-notification expiry in the sink.
            sink.show(new Alert(callId, authoritative.video(), authoritative.expiresAt()));
            tracked.put(callId, new Entry(false, authoritative.expiresAt().plusMillis(RETAIN_MS)));
            return Result.SHOWN;
        }
    }

    private static UUID parseUuid(String value) {
        if (value == null || value.length() != 36) return null;
        try {
            UUID id = UUID.fromString(value);
            return id.toString().equalsIgnoreCase(value) ? id : null;
        } catch (IllegalArgumentException ignored) {
            return null;
        }
    }

    public enum Result { IGNORED, UNAVAILABLE, CLOSED, DUPLICATE, SHOWN }
    public enum Status { PENDING, ACCEPTED, REJECTED, CANCELLED, EXPIRED }
    public record Invitation(UUID id, UUID callerId, UUID recipientId, Status status, boolean video, Instant expiresAt) {}
    public record Alert(UUID invitationId, boolean video, Instant expiresAt) {}
    private record Entry(boolean terminal, Instant keepUntil) {}

    /** Authenticated account and one sign-in lease. Construct a new object for each sign-in. */
    public static final class Session {
        private final UUID account;
        private final CredentialSource credentialSource;

        public Session(UUID account, CredentialSource credentialSource) {
            this.account = java.util.Objects.requireNonNull(account);
            this.credentialSource = java.util.Objects.requireNonNull(credentialSource);
        }
        public UUID account() { return account; }

        /** Adapter only: fetch user-scoped access token on demand, never log or persist it here. */
        public String accessToken() throws Exception {
            String token = credentialSource.userAccessToken();
            if (token == null || token.trim().isEmpty()) throw new IllegalStateException("User authentication unavailable");
            return token;
        }
    }

    @FunctionalInterface public interface CredentialSource { String userAccessToken() throws Exception; }
    @FunctionalInterface public interface InvitationSource {
        /** Return the authoritative RLS-filtered row for exact ID/account, or null if inaccessible. */
        Invitation read(Session session, UUID invitationId) throws Exception;
    }
    public interface AlertSink {
        /** Post a bounded, local notification only. Must not launch media or signal an answer. */
        void show(Alert alert);
        /** Cancel only the notification for this invitation ID. */
        void cancel(UUID invitationId);
    }
}
