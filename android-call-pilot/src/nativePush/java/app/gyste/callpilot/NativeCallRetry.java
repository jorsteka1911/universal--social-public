package app.gyste.callpilot;

import app.gyste.calltransport.IncomingCallReceiver;

/** Retry a transient read once; a stale queued hint never authorizes a ring. */
final class NativeCallRetry {
    static final long MAX_QUEUED_MS = 60_000L;
    static final long BACKOFF_MS = 10_000L;

    static boolean fresh(long queued, long now) {
        return queued > 0 && queued <= now && now - queued < MAX_QUEUED_MS;
    }

    static boolean shouldRetry(IncomingCallReceiver.Result result, int attempt,
            long queued, long now, boolean stopped) {
        return !stopped && attempt == 0 && result == IncomingCallReceiver.Result.UNAVAILABLE
                && fresh(queued, now) && now - queued < MAX_QUEUED_MS - BACKOFF_MS;
    }

    private NativeCallRetry() {}
}
