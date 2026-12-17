package app.gyste.callpilot;

import app.gyste.calltransport.IncomingCallReceiver;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

public final class NativeCallRetryTest {
    private static void check(boolean value, String label) {
        if (!value) throw new AssertionError(label);
        System.out.println("PASS: " + label);
    }

    public static void main(String[] args) {
        long queued = 123_000;
        var unavailable = IncomingCallReceiver.Result.UNAVAILABLE;
        check(NativeCallRetry.shouldRetry(unavailable, 0, queued, queued, false), "first unavailable read retries");
        check(!NativeCallRetry.shouldRetry(unavailable, 1, queued, queued, false), "retry is bounded");
        check(!NativeCallRetry.shouldRetry(unavailable, 0, queued, queued, true), "stopped worker does not retry");
        check(!NativeCallRetry.shouldRetry(unavailable, 0, queued, queued + 50_000, false), "no retry without time");
        check(!NativeCallRetry.fresh(queued, queued + 60_000), "expired job is ignored");
        check(!NativeCallRetry.fresh(queued, queued - 1), "time preceding queue is ignored");
        for (var result : IncomingCallReceiver.Result.values()) {
            if (result != unavailable) {
                check(!NativeCallRetry.shouldRetry(result, 0, queued, queued, false),
                        result + " does not retry");
            }
        }

        UUID recipient = new UUID(0, 1), caller = new UUID(0, 2), call = new UUID(0, 3);
        var expiry = Instant.ofEpochMilli(queued + 45_000);
        var clock = Clock.fixed(Instant.ofEpochMilli(queued), ZoneOffset.UTC);
        var reads = new AtomicInteger();
        var showed = new AtomicInteger();
        var cancelled = new AtomicInteger();
        var receiver = new IncomingCallReceiver((session, id) -> {
            int read = reads.incrementAndGet();
            if (read == 2) throw new java.io.IOException("simulated temporary failure");
            return new IncomingCallReceiver.Invitation(call, caller, recipient, read == 1
                    ? IncomingCallReceiver.Status.PENDING : IncomingCallReceiver.Status.CANCELLED, false, expiry);
        }, new IncomingCallReceiver.AlertSink() {
            public void show(IncomingCallReceiver.Alert alert) { showed.incrementAndGet(); }
            public void cancel(UUID invitation) { if (call.equals(invitation)) cancelled.incrementAndGet(); }
        }, clock);
        receiver.replaceSession(new IncomingCallReceiver.Session(recipient, () -> "fixture-only"));
        Map<String, String> hint = Map.of("v", "1", "kind", "gyste_call_changed", "call_id", call.toString(),
                "recipient_id", recipient.toString());
        check(receiver.receive(hint) == IncomingCallReceiver.Result.SHOWN, "verified call rings");
        var first = receiver.receive(hint);
        check(first == unavailable && cancelled.get() == 0, "offline terminal lookup cannot cancel unverified");
        if (NativeCallRetry.shouldRetry(first, 0, queued, queued, false)) {
            check(receiver.receive(hint) == IncomingCallReceiver.Result.CLOSED
                    && showed.get() == 1 && cancelled.get() == 1, "verified retry cancels only the same call");
        } else throw new AssertionError("transient lookup should be retried");
    }
}
