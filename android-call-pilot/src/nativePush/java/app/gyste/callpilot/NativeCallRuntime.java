package app.gyste.callpilot;

import android.app.PendingIntent;
import android.content.Context;
import app.gyste.calltransport.AuthenticatedInvitationSource;
import app.gyste.calltransport.IncomingCallReceiver;
import app.gyste.calltransport.SupabaseInvitationQuery;
import java.net.URI;
import java.time.Clock;
import java.util.UUID;
import java.util.Objects;
import java.util.function.BooleanSupplier;

/** Bind only from trusted native app startup/auth. No intent/public IPC configuration. */
public final class NativeCallRuntime {
    private static NativeCallRuntime installed;
    private final Context app;
    private final SessionProvider sessions;
    private final IncomingCallReceiver.InvitationSource source;
    private final SupabaseInvitationQuery query;
    private final ActionProvider actions;
    private Lease lease;

    private NativeCallRuntime(Context context, SessionProvider sessions,
            SupabaseInvitationQuery query, ActionProvider actions) {
        app = context.getApplicationContext();
        this.sessions = Objects.requireNonNull(sessions);
        this.query = Objects.requireNonNull(query);
        this.source = new AuthenticatedInvitationSource(query);
        this.actions = actions;
    }

    /** Reinstall every process start. Null actions leaves verified open plus the build-gated decline or local silence. */
    public static synchronized void configure(Context app, URI trustedSupabaseOrigin,
            String publishableKey, SessionProvider sessions, ActionProvider actions) {
        if (installed != null) NativeIncomingAlert.clear(installed.app);

        installed = new NativeCallRuntime(app, sessions,
                new SupabaseInvitationQuery(trustedSupabaseOrigin, publishableKey), actions);
    }

    /** Call on every successful login, logout or account switch, before showing that account's UI. */
    public static synchronized void sessionChanged() {
        if (installed == null) return;
        installed.lease = null;
        NativeIncomingAlert.clear(installed.app);
    }

    static synchronized boolean isConfigured() { return installed != null; }

    /** Long I/O runs on WorkManager, never the main/FCM callback thread. */
    static IncomingCallReceiver.Result handle(NativePushHint hint, BooleanSupplier isStopped) {
        if (hint == null || isStopped.getAsBoolean()) return IncomingCallReceiver.Result.IGNORED;
        final Lease work;
        synchronized (NativeCallRuntime.class) {
            if (installed == null) return IncomingCallReceiver.Result.IGNORED;
            work = installed.leaseFor(hint.recipientId());
        }
        if (work == null) return IncomingCallReceiver.Result.IGNORED;
        work.cancelled.set(isStopped);
        try {
            var result = work.receiver.receive(hint.fields());
            if (result == IncomingCallReceiver.Result.CLOSED) {
                // In-memory dedupe may be empty after process death. A verified terminal
                // row still cancels the exact persisted Android notification.
                work.runIfCurrent(() -> NativeIncomingAlert.cancel(work.runtime.app, hint.callId()));
            }
            return result;
        } finally { work.cancelled.remove(); }
    }

    static synchronized OpenLease beginOpen(UUID call, UUID recipient) {
        if (installed == null || call == null || recipient == null) return null;
        IncomingCallReceiver.Session current = installed.currentSession();
        if (current == null || !recipient.equals(current.account())) return null;
        return new OpenLease(installed, current, call);
    }

    static final class OpenLease {
        private final NativeCallRuntime runtime;
        private final IncomingCallReceiver.Session session;
        private final UUID call;
        private volatile IncomingCallReceiver.Invitation invitation;

        OpenLease(NativeCallRuntime runtime, IncomingCallReceiver.Session session, UUID call) {
            this.runtime = runtime;
            this.session = session;
            this.call = call;
        }
        URI resolve() {
            if (!current()) return null;
            try {
                invitation = runtime.source.read(session, call);
                return current() ? link() : null;
            } catch (Exception notVerified) { return null; }
        }
        private URI link() {
            return NativeCallHandoff.link(call, session.account(), invitation, Clock.systemUTC().instant());
        }
        private boolean current() {
            synchronized (NativeCallRuntime.class) {
                return installed == runtime && runtime.currentSession() == session;
            }
        }
        boolean stillValid() { return current() && link() != null; }

        boolean decline(BooleanSupplier foreground) {
            return NativeCallDecline.run(BuildConfig.GYSTE_NATIVE_DECLINE_CONFIGURED, call,
                    session.account(), Clock.systemUTC(), this::current, foreground,
                    exact -> runtime.source.read(session, exact),
                    exact -> {
                        String token = session.accessToken();
                        return current() && foreground.getAsBoolean()
                                && runtime.query.requestNativeDecline(token, exact);
                    },
                    exact -> NativeIncomingAlert.cancel(runtime.app, exact));
        }

    }

    private Lease leaseFor(UUID recipientId) {
        IncomingCallReceiver.Session current = currentSession();
        if (lease != null && lease.session != current) {
            lease = null;
            NativeIncomingAlert.clear(app);
        }
        if (current == null || !recipientId.equals(current.account())) return null;
        if (lease == null) lease = new Lease(this, current);
        return lease;
    }

    private IncomingCallReceiver.Session currentSession() {
        try { return sessions.currentSession(); }
        catch (RuntimeException noSession) { return null; }
    }

    private static final class Lease implements IncomingCallReceiver.AlertSink {
        final NativeCallRuntime runtime;
        final IncomingCallReceiver.Session session;
        final IncomingCallReceiver receiver;
        final ThreadLocal<BooleanSupplier> cancelled = new ThreadLocal<>();

        Lease(NativeCallRuntime runtime, IncomingCallReceiver.Session session) {
            this.runtime = runtime;
            this.session = session;
            receiver = new IncomingCallReceiver(runtime.source, this, Clock.systemUTC());
            receiver.replaceSession(session);
        }
        void runIfCurrent(Runnable runnable) {
            synchronized (NativeCallRuntime.class) {
                BooleanSupplier stopped = cancelled.get();
                if (stopped != null && !stopped.getAsBoolean()
                        && installed == runtime && runtime.lease == this && runtime.currentSession() == session) {
                    // NotificationManager does not require the main thread. Finish this
                    // bounded local operation BEFORE WorkManager releases the lifecycle.
                    runnable.run();
                }
            }
        }
        @Override public void show(IncomingCallReceiver.Alert alert) {
            runIfCurrent(() -> NativeIncomingAlert.show(runtime.app, alert, session.account(), runtime.actions));
        }
        @Override public void cancel(UUID invitationId) {
            runIfCurrent(() -> NativeIncomingAlert.cancel(runtime.app, invitationId));
        }
    }

    @FunctionalInterface public interface SessionProvider {
        /** Non-blocking, returns the SAME lease object on each read until sign-out/switch. */
        IncomingCallReceiver.Session currentSession();
    }

    @FunctionalInterface public interface ActionProvider {
        /**
         * Optional verified native actions. Non-blocking; supply explicit immutable intents,
         * unique per call. The action handler must re-read the authenticated invitation on
         * its exact account, take explicit user action and use allowed RPCs; no auto-connect.
         * With no provider the lab build can only mute, never fake a call answer.
         */
        CallActions forVerifiedInvitation(UUID callId);
    }
    public record CallActions(PendingIntent accept, PendingIntent decline) {}
}
