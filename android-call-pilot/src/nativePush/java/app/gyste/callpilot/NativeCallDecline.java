package app.gyste.callpilot;

import app.gyste.calltransport.IncomingCallReceiver;
import java.time.Clock;
import java.util.UUID;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;

/** Exact authenticated handoff from an explicit tap to the versioned server action. */
final class NativeCallDecline {
    @FunctionalInterface interface Read {
        IncomingCallReceiver.Invitation get(UUID call) throws Exception;
    }
    @FunctionalInterface interface Reject {
        boolean post(UUID call) throws Exception;
    }

    static boolean run(boolean enabled, UUID call, UUID recipient, Clock clock,
            BooleanSupplier currentSession, BooleanSupplier foreground, Read source,
            Reject rpc, Consumer<UUID> confirmedSilence) {
        if (!enabled || call == null || recipient == null || !currentSession.getAsBoolean()
                || !foreground.getAsBoolean()) return false;
        try {
            var pending = source.get(call);
            if (!currentSession.getAsBoolean() || !foreground.getAsBoolean()
                    || NativeCallHandoff.link(call, recipient, pending, clock.instant()) == null) return false;
            if (!rpc.post(call) || !currentSession.getAsBoolean()) return false;
            // HTTP success is not a hang-up: the authenticated exact row must be terminal.
            var terminal = source.get(call);
            if (!currentSession.getAsBoolean() || terminal == null || !call.equals(terminal.id())
                    || !recipient.equals(terminal.recipientId()) || !pending.callerId().equals(terminal.callerId())
                    || terminal.status() != IncomingCallReceiver.Status.REJECTED) return false;
            confirmedSilence.accept(call);
            return true;
        } catch (Exception notConfirmed) { return false; }
    }

    private NativeCallDecline() {}
}
