package app.gyste.callpilot;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/** FCM payload is only a wake-up hint; never a source of alert data or authorization. */
record NativePushHint(UUID callId, UUID recipientId) {
    private static final String VERSION = "1";
    private static final String KIND = "gyste_call_changed";
    static NativePushHint parse(Map<String, String> data) {
        if (data == null || !VERSION.equals(data.get("v")) || !KIND.equals(data.get("kind"))) return null;
        UUID call = uuid(data.get("call_id"));
        UUID recipient = uuid(data.get("recipient_id"));
        return call == null || recipient == null ? null : new NativePushHint(call, recipient);
    }
    static UUID uuid(String value) {
        if (value == null || value.length() != 36) return null;
        try {
            UUID id = UUID.fromString(value);
            return id.toString().equalsIgnoreCase(value) ? id : null;
        } catch (IllegalArgumentException ex) { return null; }
    }
    Map<String, String> fields() {
        Map<String, String> data = new HashMap<>();
        data.put("v", VERSION);
        data.put("kind", KIND);
        data.put("call_id", callId.toString());
        data.put("recipient_id", recipientId.toString());
        return data;
    }
    String jobKey() { return "gyste-call:" + recipientId + ":" + callId; }
}
