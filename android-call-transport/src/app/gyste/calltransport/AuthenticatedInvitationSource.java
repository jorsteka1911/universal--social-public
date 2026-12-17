package app.gyste.calltransport;

import java.util.List;
import java.util.UUID;

/** Adapter to the existing GYSTE invitation table. No network client or credentials bundled. */
public final class AuthenticatedInvitationSource implements IncomingCallReceiver.InvitationSource {
    public static final String TABLE = "gyste_call_invites";
    public static final String COLUMNS = "call_id,caller_id,recipient_id,status,video,expires_at";
    private final UserScopedQuery query;

    public AuthenticatedInvitationSource(UserScopedQuery query) {
        this.query = java.util.Objects.requireNonNull(query);
    }

    @Override public IncomingCallReceiver.Invitation read(IncomingCallReceiver.Session session, UUID invitationId) throws Exception {
        List<IncomingCallReceiver.Invitation> response = query.read(
                session.accessToken(), TABLE, COLUMNS, invitationId, session.account());
        if (response == null || response.size() != 1) return null;
        IncomingCallReceiver.Invitation row = response.get(0);
        return row != null && invitationId.equals(row.id()) && session.account().equals(row.recipientId()) ? row : null;
    }

    @FunctionalInterface public interface UserScopedQuery {
        /**
         * Implement GET against the configured project (not a push URL), using user bearer
         * + public project key, call_id=eq.invitationId AND recipient_id=eq.recipientId,
         * limit=2 and the selected columns. Require TLS, no redirects and bounded timeouts.
         * Do not substitute service-role access or translate transport failure to pending.
         * Supply a strict typed response representing only rows this user can read.
         */
        List<IncomingCallReceiver.Invitation> read(String userAccessToken, String table, String columns,
                UUID invitationId, UUID recipientId) throws Exception;
    }
}
