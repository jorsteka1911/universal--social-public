package app.gyste.callpilot;

/** Shared pure deadline arithmetic for the pilot and a future authenticated sink. */
final class AlertWindow {
    private static final long MAX_REMAINING = 60_000L; // same bound as transport #49

    static long remaining(long deadline, long wallNow, long elapsedUntil, long elapsedNow) {
        if (wallNow <= 0 || elapsedNow < 0 || deadline <= wallNow || elapsedUntil <= elapsedNow)
            return 0;
        long remaining = deadline - wallNow;
        if (remaining > MAX_REMAINING) return 0;
        return Math.min(remaining, elapsedUntil - elapsedNow);
    }

    static boolean matches(String requestedId, String activeId) {
        return requestedId != null && requestedId.equals(activeId);
    }

    static boolean canShow(String id, String activeId, boolean seen) {
        return id != null && !seen && !matches(id, activeId);
    }

    private AlertWindow() {}
}
