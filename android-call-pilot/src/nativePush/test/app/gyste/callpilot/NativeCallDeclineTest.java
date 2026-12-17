package app.gyste.callpilot;

import app.gyste.calltransport.IncomingCallReceiver;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

public final class NativeCallDeclineTest {
    private static final UUID ID = UUID.fromString("12345678-4321-4321-b123-123456789011");
    private static final UUID OWN = UUID.fromString("12345678-4321-4321-b123-123456789022");
    private static final UUID CALLER = UUID.fromString("12345678-4321-4321-b123-123456789033");
    private static final Instant NOW = Instant.parse("2026-12-17T17:00:00Z");
    private static final Clock CLOCK = Clock.fixed(NOW, ZoneOffset.UTC);
    private static int cases;

    public static void main(String[] args) {
        var f = new Fixture();
        check(f.tap());
        check(f.events.equals(List.of("read", "post", "read", "silence")));
        check(ID.equals(f.cancelled));
        f = new Fixture(); f.enabled = false;
        check(!f.tap() && f.events.isEmpty() && f.cancelled == null);
        f = new Fixture(); f.foreground = false;
        check(!f.tap() && f.events.isEmpty());
        f = new Fixture(); f.moveDuringRead = true;
        check(!f.tap() && f.events.equals(List.of("read")) && f.cancelled == null);
        f = new Fixture(); f.pending = invite(ID, CALLER, OWN, IncomingCallReceiver.Status.CANCELLED, NOW.plusSeconds(45));
        check(!f.tap() && f.events.equals(List.of("read")));
        f = new Fixture(); f.pending = invite(ID, CALLER, OWN, IncomingCallReceiver.Status.PENDING, NOW);
        check(!f.tap() && f.events.equals(List.of("read")));
        f = new Fixture(); f.pending = invite(ID, CALLER, CALLER, IncomingCallReceiver.Status.PENDING, NOW.plusSeconds(45));
        check(!f.tap() && f.events.equals(List.of("read")));
        f = new Fixture(); f.postOk = false;
        check(!f.tap() && f.events.equals(List.of("read", "post")) && f.cancelled == null);
        f = new Fixture(); f.terminal = f.pending;
        check(!f.tap() && f.events.equals(List.of("read", "post", "read")) && f.cancelled == null);
        f = new Fixture(); f.terminal = invite(UUID.randomUUID(), CALLER, OWN, IncomingCallReceiver.Status.REJECTED, NOW.plusSeconds(45));
        check(!f.tap() && f.cancelled == null);
        f = new Fixture(); f.terminal = invite(ID, CALLER, CALLER, IncomingCallReceiver.Status.REJECTED, NOW.plusSeconds(45));
        check(!f.tap() && f.cancelled == null);
        f = new Fixture(); f.terminal = invite(ID, OWN, OWN, IncomingCallReceiver.Status.REJECTED, NOW.plusSeconds(45));
        check(!f.tap() && f.cancelled == null);
        f = new Fixture(); f.switchDuringTerminalRead = true;
        check(!f.tap() && f.events.equals(List.of("read", "post", "read")) && f.cancelled == null);
        f = new Fixture(); f.backgroundAfterPost = true;
        check(f.tap() && ID.equals(f.cancelled)); // server confirmed an already authorized tap
        System.out.println("PASS: " + cases + " native decline flow checks (no real Firebase, Android UI or data)");
    }

    private static IncomingCallReceiver.Invitation invite(UUID id, UUID caller, UUID recipient,
            IncomingCallReceiver.Status status, Instant expiry) {
        return new IncomingCallReceiver.Invitation(id, caller, recipient, status, false, expiry);
    }

    private static final class Fixture {
        boolean enabled = true, foreground = true, current = true, postOk = true;
        boolean moveDuringRead, switchDuringTerminalRead, backgroundAfterPost;
        final List<String> events = new ArrayList<>();
        UUID cancelled;
        IncomingCallReceiver.Invitation pending =
                invite(ID, CALLER, OWN, IncomingCallReceiver.Status.PENDING, NOW.plusSeconds(45));
        IncomingCallReceiver.Invitation terminal =
                invite(ID, CALLER, OWN, IncomingCallReceiver.Status.REJECTED, NOW.plusSeconds(45));

        boolean tap() {
            return NativeCallDecline.run(enabled, ID, OWN, CLOCK, () -> current, () -> foreground, exact -> {
                if (!ID.equals(exact)) throw new AssertionError("Mismatched read ID");
                events.add("read");
                if (events.size() == 1) {
                    if (moveDuringRead) foreground = false;
                    return pending;
                }
                if (switchDuringTerminalRead) current = false;
                return terminal;
            }, exact -> {
                if (!ID.equals(exact)) throw new AssertionError("Mismatched reject ID");
                events.add("post");
                if (backgroundAfterPost) foreground = false;
                return postOk;
            }, exact -> {
                cancelled = exact;
                events.add("silence");
            });
        }
    }

    private static void check(boolean value) {
        if (!value) throw new AssertionError("Native decline regression #" + (cases + 1));
        cases++;
    }

    private NativeCallDeclineTest() {}
}
