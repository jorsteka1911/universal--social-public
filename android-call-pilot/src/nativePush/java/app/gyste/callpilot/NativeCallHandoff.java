package app.gyste.callpilot;

import app.gyste.calltransport.IncomingCallReceiver;
import java.net.URI;
import java.time.Instant;
import java.util.UUID;

/** A browser fragment contains only the opaque invitation ID. The web session checks it again. */
final class NativeCallHandoff {
    private static final String WEB_ROOT = "https://gyste-app.vercel.app/#gyste-llamada=";

    static URI link(UUID call, UUID recipient, IncomingCallReceiver.Invitation invitation, Instant now) {
        if (call == null || recipient == null || invitation == null || now == null
                || !call.equals(invitation.id()) || !recipient.equals(invitation.recipientId())
                || invitation.callerId() == null || recipient.equals(invitation.callerId())
                || invitation.status() != IncomingCallReceiver.Status.PENDING
                || invitation.expiresAt() == null || !invitation.expiresAt().isAfter(now)
                || invitation.expiresAt().isAfter(now.plusSeconds(60))) return null;
        return URI.create(WEB_ROOT + call);
    }
    private NativeCallHandoff() {}
}
