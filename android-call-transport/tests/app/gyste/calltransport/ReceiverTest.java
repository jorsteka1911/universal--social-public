package app.gyste.calltransport;

import static app.gyste.calltransport.IncomingCallReceiver.Result.*;
import static app.gyste.calltransport.IncomingCallReceiver.Status.*;
import static app.gyste.calltransport.IncomingCallReceiver.*;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

public final class ReceiverTest {
    private static final UUID CALLEE = UUID.fromString("2388b0fb-a8f7-48c6-bc16-3085aec7a28a");
    private static final UUID OTHER = UUID.fromString("c0da463e-437a-4271-9af0-6fe27225caa3");
    private static final UUID CALLER = UUID.fromString("84485202-5c0e-4e16-a69f-c53fda576277");
    private static final UUID CALL = UUID.fromString("f80aab19-9eb3-4f82-a48e-1b4985257ee8");
    private static final Instant NOW = Instant.parse("2026-12-17T08:30:00Z");
    private static int passed;

    public static void main(String[] args) throws Exception {
        Fixture f = new Fixture();
        eq(IGNORED, f.receiver.receive(hint(CALLEE))); eq(0, f.reads); pass("logged-out hint never hits transport");
        f.login(CALLEE);
        eq(IGNORED, f.receiver.receive(hint(OTHER))); eq(0, f.reads); pass("other-account hint never hits transport");
        eq(IGNORED, f.receiver.receive(Map.of("v","1","kind","gyste_call_changed","call_id","a-b-c-d-e","recipient_id",CALLEE.toString())));
        eq(IGNORED, f.receiver.receive(Map.of("v","2","kind","gyste_call_changed","call_id",CALL.toString(),"recipient_id",CALLEE.toString())));
        eq(0, f.reads); pass("malformed fields or version rejected before I/O");
        f.receiver.replaceSession(new Session(CALLEE, () -> null));
        eq(UNAVAILABLE, f.receiver.receive(hint(CALLEE))); eq(0, f.reads); pass("missing authenticated credential fails closed");
        f.login(CALLEE);
        eq(IGNORED, f.receiver.receive(hint(CALLEE))); pass("RLS unreadable non-existent row never rings");
        f.row = row(OTHER, PENDING, NOW.plusSeconds(45));
        eq(IGNORED, f.receiver.receive(hint(CALLEE))); pass("server result for other recipient rejected");
        f.row = new Invitation(OTHER, CALLER, CALLEE, PENDING, true, NOW.plusSeconds(45));
        eq(IGNORED, f.receiver.receive(hint(CALLEE))); pass("server result with wrong call ID rejected");
        f.row = new Invitation(CALL, CALLEE, CALLEE, PENDING, true, NOW.plusSeconds(45));
        eq(IGNORED, f.receiver.receive(hint(CALLEE))); pass("self-invitation rejected");
        f.row = row(CALLEE, PENDING, NOW.plusSeconds(250));
        eq(IGNORED, f.receiver.receive(hint(CALLEE))); pass("unexpected long deadline never extends ringing");
        f.row = row(CALLEE, PENDING, NOW.plusSeconds(30));
        Map<String,String> noisy = new HashMap<>(hint(CALLEE));
        noisy.put("video", "false"); noisy.put("name", "Forged name"); noisy.put("url", "https://example.invalid/");
        eq(SHOWN, f.receiver.receive(noisy));
        eq(List.of(new Alert(CALL,true,NOW.plusSeconds(30))), f.shown); pass("one alert with only authoritative video and original expiry");
        eq(DUPLICATE, f.receiver.receive(hint(CALLEE))); eq(1, f.shown.size()); pass("duplicate delivery never restarts sound or extends deadline");
        f.row = row(OTHER, CANCELLED, NOW.plusSeconds(30));
        eq(IGNORED, f.receiver.receive(hint(CALLEE))); eq(List.of(), f.cancelled); pass("wrong-account cancellation cannot silence valid alert");
        f.error = true; eq(UNAVAILABLE, f.receiver.receive(hint(CALLEE))); eq(List.of(), f.cancelled); f.error = false;
        pass("backend failure never fabricates a decision");
        f.row = row(CALLEE, CANCELLED, NOW.plusSeconds(30));
        eq(CLOSED, f.receiver.receive(hint(CALLEE))); eq(List.of(CALL), f.cancelled); pass("verified cancellation dismisses the exact notification");
        f.row = row(CALLEE, PENDING, NOW.plusSeconds(45));
        eq(DUPLICATE, f.receiver.receive(hint(CALLEE))); eq(1, f.shown.size()); pass("late stale pending cannot resurrect a terminal invitation");
        f = new Fixture(); f.login(CALLEE);
        f.row = row(CALLEE,PENDING,NOW);
        eq(CLOSED, f.receiver.receive(hint(CALLEE))); eq(0, f.shown.size()); pass("deadline exactly now fails closed");
        f = new Fixture(); f.login(CALLEE);
        f.row = row(CALLEE,PENDING,NOW.plusSeconds(1)); f.readDelay = Duration.ofSeconds(2);
        eq(CLOSED, f.receiver.receive(hint(CALLEE))); eq(0, f.shown.size()); pass("deadline rechecked after network latency");
        f = new Fixture(); f.login(CALLEE); f.row = row(CALLEE,PENDING,NOW.plusSeconds(45));
        eq(SHOWN, f.receiver.receive(hint(CALLEE))); f.receiver.replaceSession(null);
        eq(List.of(CALL), f.cancelled); eq(IGNORED, f.receiver.receive(hint(CALLEE))); pass("logout clears exact local alert and future deliveries");
        for (Status s : List.of(ACCEPTED, REJECTED, CANCELLED, EXPIRED)) {
            f = new Fixture(); f.login(CALLEE); f.row = row(CALLEE,s,NOW.plusSeconds(45));
            eq(CLOSED, f.receiver.receive(hint(CALLEE))); eq(0, f.shown.size());
            eq(List.of(CALL), f.cancelled);
            eq(DUPLICATE, f.receiver.receive(hint(CALLEE))); eq(List.of(CALL), f.cancelled);
            pass(s + " on a fresh process cancels the exact persisted alert once");
        }
        f = new Fixture(); f.login(CALLEE); f.row = row(CALLEE,PENDING,NOW.plusSeconds(45)); f.multiple = true;
        eq(IGNORED, f.receiver.receive(hint(CALLEE))); eq(0, f.shown.size()); pass("more than one backend row fails closed");
        accountChangedDuringRead(false);
        accountChangedDuringRead(true);
        terminalResponseDuringRead();
        System.out.println("PASS: " + passed + " native transport checks (synthetic backend, no live Android/FCM/Supabase)");
    }

    private static void accountChangedDuringRead(boolean sameAccount) throws Exception {
        Fixture f = new Fixture(); f.login(CALLEE); f.row = row(CALLEE,PENDING,NOW.plusSeconds(45));
        f.readStarted = new CountDownLatch(1); f.releaseRead = new CountDownLatch(1);
        Worker w = new Worker(() -> f.receiver.receive(hint(CALLEE)));
        w.thread.start(); waitFor(f.readStarted);
        f.login(sameAccount ? CALLEE : OTHER);
        f.releaseRead.countDown(); eq(IGNORED, w.result());
        eq(0, f.shown.size());
        pass(sameAccount ? "same-account new sign-in invalidates previous lookup lease" : "switch accounts during lookup drops stale result");
    }

    private static void terminalResponseDuringRead() throws Exception {
        Fixture f = new Fixture(); f.login(CALLEE); f.row = row(CALLEE,PENDING,NOW.plusSeconds(45));
        CountDownLatch started = new CountDownLatch(1), go = new CountDownLatch(1);
        f.readStarted = started; f.releaseRead = go;
        Worker w = new Worker(() -> f.receiver.receive(hint(CALLEE)));
        w.thread.start(); waitFor(started);
        f.readStarted = null; f.releaseRead = null; f.row = row(CALLEE,CANCELLED,NOW.plusSeconds(45));
        eq(CLOSED, f.receiver.receive(hint(CALLEE)));
        go.countDown(); eq(DUPLICATE, w.result()); eq(0, f.shown.size());
        pass("cancellation arriving before older pending reply prevents ghost ring");
    }

    private static Map<String,String> hint(UUID recipient) {
        return Map.of("v","1","kind","gyste_call_changed","call_id",CALL.toString(),"recipient_id",recipient.toString());
    }
    private static Invitation row(UUID recipient, Status status, Instant exp) {
        return new Invitation(CALL,CALLER,recipient,status,true,exp);
    }
    private static void eq(Object expected, Object actual) {
        if (!java.util.Objects.equals(expected,actual)) throw new AssertionError("Expected "+expected+"; got "+actual);
    }
    private static void pass(String test) { passed++; System.out.println("OK "+test); }
    private static void waitFor(CountDownLatch latch) throws Exception {
        if (!latch.await(3, TimeUnit.SECONDS)) throw new AssertionError("Worker timeout");
    }

    private static final class Worker {
        final Thread thread;
        final AtomicReference<Object> outcome = new AtomicReference<>();
        Worker(java.util.function.Supplier<Result> invoke) {
            thread = new Thread(() -> {
                try { outcome.set(invoke.get()); }
                catch (Throwable ex) { outcome.set(ex); }
            });
        }
        Result result() throws Exception { thread.join(3000); return (Result) outcome.get(); }
    }

    private static final class FakeClock extends Clock {
        volatile Instant time = NOW;
        @Override public ZoneId getZone(){ return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone){ return Clock.fixed(time,zone); }
        @Override public Instant instant(){ return time; }
    }

    private static final class Fixture implements AlertSink {
        final FakeClock clock = new FakeClock();
        final List<Alert> shown = new ArrayList<>();
        final List<UUID> cancelled = new ArrayList<>();
        volatile Invitation row;
        volatile CountDownLatch readStarted;
        volatile CountDownLatch releaseRead;
        Duration readDelay = Duration.ZERO;
        boolean multiple, error;
        int reads;
        final IncomingCallReceiver receiver = new IncomingCallReceiver(new AuthenticatedInvitationSource(
                (bearer,table,columns,id,recipient) -> {
                    eq("test-token:"+recipient,bearer); eq("gyste_call_invites",table);
                    eq("call_id,caller_id,recipient_id,status,video,expires_at",columns); eq(CALL,id);
                    reads++;
                    if (error) throw new java.io.IOException("No test network");
                    clock.time = clock.time.plus(readDelay);
                    Invitation observed = row;
                    CountDownLatch entered = readStarted, continueRead = releaseRead;
                    if (entered != null) { entered.countDown(); waitFor(continueRead); }
                    if (observed == null) return List.of();
                    return multiple ? List.of(observed, observed) : List.of(observed);
                }), this, clock);
        void login(UUID account) { receiver.replaceSession(new Session(account, () -> "test-token:"+account)); }
        @Override public void show(Alert alert) { shown.add(alert); }
        @Override public void cancel(UUID invitationId) { cancelled.add(invitationId); }
    }
}
