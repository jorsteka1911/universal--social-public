package app.gyste.callpilot;

import app.gyste.calltransport.IncomingCallReceiver;
import java.time.Instant;
import java.util.UUID;

public final class NativeCallHandoffTest {
    private static final UUID ID = UUID.fromString("12345678-4321-4321-b123-123456789011");
    private static final UUID OWN = UUID.fromString("12345678-4321-4321-b123-123456789022");
    private static final UUID CALLER = UUID.fromString("12345678-4321-4321-b123-123456789033");
    private static final Instant NOW = Instant.parse("2026-12-17T17:00:00Z");
    private static int passed;

    public static void main(String[] args) {
        var pending=record(ID, OWN, CALLER, IncomingCallReceiver.Status.PENDING, NOW.plusSeconds(45));
        check(NativeCallHandoff.link(ID, OWN, pending, NOW).toString().equals(
                "https://gyste-app.vercel.app/#gyste-llamada=" + ID));
        check(NativeCallHandoff.link(ID, CALLER, pending, NOW) == null);
        check(NativeCallHandoff.link(UUID.randomUUID(), OWN, pending, NOW) == null);
        check(NativeCallHandoff.link(ID, OWN, null, NOW) == null);
        check(NativeCallHandoff.link(ID, OWN, pending, NOW.plusSeconds(45)) == null);
        check(NativeCallHandoff.link(ID, OWN, record(ID, OWN, OWN, pending.status(), pending.expiresAt()), NOW) == null);
        check(NativeCallHandoff.link(ID, OWN, record(ID, OWN, CALLER, pending.status(), NOW.plusSeconds(61)), NOW) == null);
        for (var status : IncomingCallReceiver.Status.values()) {
            if (status != IncomingCallReceiver.Status.PENDING)
                check(NativeCallHandoff.link(ID, OWN, record(ID, OWN, CALLER, status, pending.expiresAt()), NOW) == null);
        }
        System.out.println("PASS: " + passed + " native handoff checks");
    }

    private static IncomingCallReceiver.Invitation record(UUID id, UUID recipient, UUID caller,
            IncomingCallReceiver.Status status, Instant expiry) {
        return new IncomingCallReceiver.Invitation(id, caller, recipient, status, true, expiry);
    }

    private static void check(boolean condition) {
        if (!condition) throw new AssertionError("Native handoff failure #" + (passed + 1));
        passed++;
    }

    private NativeCallHandoffTest() {}
}
