package app.gyste.callpilot;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

public final class NativePushHintTest {
    private static final UUID CALL = UUID.fromString("6e531014-4023-45a7-a44e-125f58366e2d");
    private static final UUID RECIPIENT = UUID.fromString("a0d4c604-6f7a-4a2d-8391-890a1981f5b0");
    public static void main(String[] args) {
        var hint = new NativePushHint(CALL, RECIPIENT);
        Map<String, String> fields = hint.fields();
        check(NativePushHint.parse(fields).equals(hint));
        check(hint.jobKey().equals("gyste-call:" + RECIPIENT + ":" + CALL));
        fields.put("expires_at", "5000000000000");
        fields.put("bearer", "not-a-session");
        fields.put("sender_url", "https://invalid.example");
        check(NativePushHint.parse(fields).fields().size() == 4);
        for (String key : hint.fields().keySet()) {
            var withoutField = new HashMap<>(hint.fields());
            withoutField.remove(key);
            check(NativePushHint.parse(withoutField) == null);
        }
        fields = hint.fields();
        fields.put("call_id", CALL.toString().toUpperCase(java.util.Locale.ROOT));
        check(NativePushHint.parse(fields).equals(hint));
        fields.put("call_id", "1-1-1-1-1");
        check(NativePushHint.parse(fields) == null);
        check(NativePushHint.parse(null) == null);
        check(!hint.jobKey().equals(new NativePushHint(CALL, CALL).jobKey()));
        System.out.println("NativePushHint: 11 checks passed");
    }
    private static void check(boolean value) {
        if (!value) throw new AssertionError("Native push hint tests failed");
    }
}
