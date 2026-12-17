package app.gyste.callenrollment;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.UUID;

public final class EnrollmentTest {
    private static int checks;
    private static final UUID A = UUID.fromString("10000000-0000-4000-8000-000000000001");
    private static final UUID B = UUID.fromString("10000000-0000-4000-8000-000000000002");
    // All credentials and registrations are synthetic. No network or Android framework needed.
    private static final String T1 = "synthetic.demo.token1", T2 = "synthetic.demo.token2", FCM = "synthetic_device:token000001";
    private static final class Time extends Clock {
        Instant now = Instant.parse("2026-12-17T14:00:00Z");
        @Override public Instant instant() { return now; }
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
    }
    private static final class Disk implements NativeCallLeaseStore.PrivateRecord {
        NativeCallLeaseStore.Record last;
        boolean failRead, failWrite;
        @Override public NativeCallLeaseStore.Record load() {
            if (failRead) throw new IllegalStateException("synthetic read failure");
            return last;
        }
        @Override public void save(UUID user, UUID installation, String bearer, Instant expiry) {
            if (failWrite) throw new IllegalStateException("synthetic write failure");
            last = new NativeCallLeaseStore.Record(user, installation, bearer, expiry);
        }
        @Override public void clear() { last = null; }
    }
    private static final class Registry implements DeviceEnrollment.UserScopedRegistry {
        String bearer, target;
        UUID id;
        int registrations, revocations;
        boolean failRevoke;
        Runnable duringRevoke = () -> {};
        @Override public void register(String access, UUID installation, String token) {
            registrations++; bearer = access; target = token; id = installation;
        }
        @Override public void revoke(String access, UUID installation) {
            revocations++; bearer = access; id = installation;
            duringRevoke.run();
            if (failRevoke) throw new IllegalStateException("synthetic network failure");
        }
    }

    private static void check(boolean value, String test) {
        checks++;
        if (!value) throw new AssertionError(test);
    }
    @FunctionalInterface interface Action { void run() throws Exception; }
    private static void rejects(Action f, String test) throws Exception {
        try {
            f.run();
        } catch (IllegalStateException | IllegalArgumentException good) {
            checks++;
            return;
        }
        throw new AssertionError(test);
    }
    public static void main(String[] args) throws Exception {
        Time time = new Time();
        Disk disk = new Disk();
        NativeCallLeaseStore sessions = new NativeCallLeaseStore(disk, time);
        Registry registry = new Registry();
        DeviceEnrollment device = new DeviceEnrollment(sessions, registry);
        var expires = time.now.plusSeconds(1800);
        check(sessions.currentSession() == null, "signed out initially");
        check(!device.enroll(null, FCM), "no session, no registration");
        rejects(() -> sessions.install(A, "opaque-service-token", expires), "reject non-user token shape");
        rejects(() -> sessions.install(A, T1, time.now.plusSeconds(5)), "reject near expiry");
        rejects(() -> sessions.install(A, T1, time.now.plusSeconds(7201)), "reject excessive lifetime");
        sessions.install(A,T1,expires);
        var first = sessions.currentSession();
        UUID installOne = sessions.installation(first);
        check(first == sessions.currentSession() && A.equals(first.account()), "stable verified account");
        check(T1.equals(first.accessToken()), "bearer on demand");
        check(!device.enroll(first,"bad\nheader"), "reject malformed token");
        check(registry.registrations == 0, "no invalid wire calls");
        check(device.enroll(first, FCM), "enroll with current verified lease");
        check(FCM.equals(registry.target) && T1.equals(registry.bearer) && installOne.equals(registry.id), "isolated scope");
        check(!sessions.rotate(first, B,T2,expires), "refresh cannot change account");
        check(sessions.rotate(first, A,T2,expires), "accepted refresh");
        check(first == sessions.currentSession() && T2.equals(first.accessToken()), "stable identity, fresh bearer");
        check(installOne.equals(sessions.installation(first)), "same installation on refresh");
        var restored = new NativeCallLeaseStore(disk,time);
        var cold = restored.currentSession();
        check(cold != first && cold == restored.currentSession(), "new process obtains one stable lease");
        check(A.equals(cold.account()) && T2.equals(cold.accessToken()), "restore credential after restart");
        check(installOne.equals(restored.installation(cold)), "restore same installation");
        disk.failRead = true;
        check(new NativeCallLeaseStore(disk,time).currentSession() == null, "broken or locked disk fails closed");
        disk.failRead = false;
        sessions.install(B,T1,expires);
        var second = sessions.currentSession();
        check(B.equals(second.account()) && !installOne.equals(sessions.installation(second)), "switch gets new installation");
        rejects(first::accessToken,"old bearer denied after switch");
        check(!device.enroll(first,FCM) && !sessions.rotate(first,A,T2,expires), "stale enrollment and refresh denied");
        registry.failRevoke = true;
        registry.duringRevoke = () -> check(sessions.currentSession() == null && disk.last == null,
                "logout invalidates lease before waiting for remote revoke");
        rejects(device::revokeAndClear,"network failure surfaced");
        check(registry.revocations == 1 && sessions.currentSession() == null && disk.last == null, "local logout survives revoke failure");
        rejects(second::accessToken,"stale worker blocked");
        sessions.install(A,T1,expires);
        var third = sessions.currentSession();
        time.now = expires.minusSeconds(2);
        check(sessions.currentSession() == null && !device.enroll(third,FCM), "near expiry stops background work");
        rejects(third::accessToken,"near expired credential denied");
        check(new NativeCallLeaseStore(disk,time).currentSession() == null, "cold restore rejects expired lease");
        disk.failWrite = true;
        rejects(() -> sessions.install(A,T2,time.now.plusSeconds(1800)),"storage failure surfaced");
        check(sessions.currentSession() == null && disk.last == null, "install failure does not reopen session");
        System.out.println("GYSTE native lease/enrollment: "+checks+" checks passed");
    }
}
