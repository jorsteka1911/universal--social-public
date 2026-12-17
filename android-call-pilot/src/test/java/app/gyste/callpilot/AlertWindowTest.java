package app.gyste.callpilot;

public final class AlertWindowTest {
    private static final long WALL = 1_800_000_000_000L;
    private static final long NOW = 100_000L;
    private static int checked;

    private static void expect(long expected, long actual) {
        if (actual != expected) throw new AssertionError("Expected " + expected + ", got " + actual);
        checked++;
    }
    private static void expect(boolean expected, boolean actual) {
        if (actual != expected) throw new AssertionError("Expected " + expected + ", got " + actual);
        checked++;
    }
    public static void main(String[] args) {
        expect(0, AlertWindow.remaining(WALL - 1, WALL, Long.MAX_VALUE, NOW));
        expect(0, AlertWindow.remaining(WALL, WALL, Long.MAX_VALUE, NOW));
        expect(2_000, AlertWindow.remaining(WALL + 2_000, WALL, Long.MAX_VALUE, NOW));
        expect(45_000, AlertWindow.remaining(WALL + 45_000, WALL, Long.MAX_VALUE, NOW));
        expect(0, AlertWindow.remaining(WALL + 60_001, WALL, Long.MAX_VALUE, NOW));
        expect(1_000, AlertWindow.remaining(WALL + 2_000, WALL + 1_000, NOW + 2_000, NOW + 1_000));
        expect(0, AlertWindow.remaining(WALL + 2_000, WALL + 2_001, NOW + 2_000, NOW + 2_001));
        expect(1_000, AlertWindow.remaining(WALL + 2_000, WALL - 1_000, NOW + 2_000, NOW + 1_000));
        expect(0, AlertWindow.remaining(WALL + 30_000, WALL, NOW, NOW));
        expect(true, AlertWindow.matches("current", "current"));
        expect(false, AlertWindow.matches("cancelled", "replacement"));
        expect(false, AlertWindow.matches(null, "current"));
        expect(false, AlertWindow.matches("cancelled", null));
        expect(false, AlertWindow.canShow("current", "current", false));
        expect(false, AlertWindow.canShow("cancelled", "replacement", true));
        expect(false, AlertWindow.canShow("cancelled", null, true));
        expect(false, AlertWindow.canShow(null, "active", false));
        expect(true, AlertWindow.canShow("new", "replacement", false));
        System.out.println("PASS: " + checked + " deadline and exact-ID assertions (JVM only)");
    }
}
