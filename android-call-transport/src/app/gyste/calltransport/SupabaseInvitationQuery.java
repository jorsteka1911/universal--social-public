package app.gyste.calltransport;

import javax.net.ssl.HttpsURLConnection;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

/** Exact lookup and versioned decline with the project's public key and the signed-in user's token. */
public final class SupabaseInvitationQuery implements AuthenticatedInvitationSource.UserScopedQuery {
    private static final Pattern PROJECT_HOST = Pattern.compile("[a-z0-9]{20}\\.supabase\\.co");
    private static final Pattern PUBLIC_KEY = Pattern.compile("sb_publishable_[a-zA-Z0-9_-]{1,256}");
    private static final Pattern BEARER = Pattern.compile("[a-zA-Z0-9_-]+\\.[a-zA-Z0-9_-]+\\.[a-zA-Z0-9_-]+");
    private static final Pattern UUID_TEXT = Pattern.compile("[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}");
    private static final int CONNECT_MS = 2000;
    private static final int READ_MS = 2500;
    private static final int BODY_BYTES = 2048;
    private final String origin;
    private final String publicKey;
    private final ConnectionFactory connections;

    public SupabaseInvitationQuery(URI projectOrigin, String publishableKey) {
        this(projectOrigin, publishableKey, url -> (HttpsURLConnection) url.openConnection());
    }

    SupabaseInvitationQuery(URI projectOrigin, String publishableKey, ConnectionFactory connections) {
        String host = Objects.requireNonNull(projectOrigin).getHost();
        String path = projectOrigin.getRawPath();
        if (!"https".equals(projectOrigin.getScheme()) || host == null || !PROJECT_HOST.matcher(host).matches()
                || projectOrigin.getRawUserInfo() != null || projectOrigin.getPort() != -1
                || !host.equals(projectOrigin.getRawAuthority())
                || !(path.isEmpty() || "/".equals(path))
                || projectOrigin.getRawQuery() != null || projectOrigin.getRawFragment() != null) {
            throw new IllegalArgumentException("Expected a configured Supabase project HTTPS origin");
        }
        if (publishableKey == null || !PUBLIC_KEY.matcher(publishableKey).matches()) {
            throw new IllegalArgumentException("Expected a Supabase publishable key");
        }
        this.origin = "https://" + host;
        this.publicKey = publishableKey;
        this.connections = Objects.requireNonNull(connections);
    }

    /**
     * Native-only RPC name: a missing version cannot fall back to the older web transition.
     * HTTP success must still be confirmed by an exact authorized terminal row.
     */
    public boolean requestNativeDecline(String userAccessToken, UUID invitationId) throws IOException {
        if (invitationId == null || userAccessToken == null || userAccessToken.length() > 8192
                || !BEARER.matcher(userAccessToken).matches()) throw new IOException("Invalid decline request");
        byte[] body = ("{\"p_call_id\":\"" + invitationId + "\"}").getBytes(StandardCharsets.US_ASCII);
        URL url = URI.create(origin + "/rest/v1/rpc/gyste_native_call_invite_reject_v1").toURL();
        HttpsURLConnection connection = connections.open(url);
        try {
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(CONNECT_MS);
            connection.setReadTimeout(READ_MS);
            connection.setUseCaches(false);
            connection.setRequestMethod("POST");
            connection.setRequestProperty("Content-Type", "application/json");
            connection.setRequestProperty("apikey", publicKey);
            connection.setRequestProperty("Authorization", "Bearer " + userAccessToken);
            connection.setDoOutput(true);
            connection.setFixedLengthStreamingMode(body.length);
            try (var stream = connection.getOutputStream()) { stream.write(body); }
            int status = connection.getResponseCode();
            return status == 200 || status == 204;
        } finally { connection.disconnect(); }
    }

    @Override public List<IncomingCallReceiver.Invitation> read(String userAccessToken, String table, String columns,
            UUID invitationId, UUID recipientId) throws IOException {
        if (!AuthenticatedInvitationSource.TABLE.equals(table) || !AuthenticatedInvitationSource.COLUMNS.equals(columns)
                || invitationId == null || recipientId == null || userAccessToken == null
                || userAccessToken.length() > 8192 || !BEARER.matcher(userAccessToken).matches()) {
            throw new IOException("Invalid invitation lookup");
        }
        URL url = URI.create(origin + "/rest/v1/" + table + "?select=" + columns + "&call_id=eq." + invitationId
                + "&recipient_id=eq." + recipientId + "&limit=2").toURL();
        long started = System.nanoTime();
        HttpsURLConnection connection = connections.open(url);
        try {
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(CONNECT_MS);
            connection.setReadTimeout(READ_MS);
            connection.setUseCaches(false);
            connection.setRequestMethod("GET");
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("Accept-Encoding", "identity");
            connection.setRequestProperty("apikey", publicKey);
            connection.setRequestProperty("Authorization", "Bearer " + userAccessToken);
            if (connection.getResponseCode() != 200) throw new IOException("Invitation lookup did not succeed");
            String type = connection.getContentType();
            if (type == null || !"application/json".equalsIgnoreCase(type.split(";", 2)[0].trim())
                    || connection.getContentLengthLong() > BODY_BYTES) {
                throw new IOException("Invalid invitation response");
            }
            try (InputStream stream = connection.getInputStream()) {
                ByteArrayOutputStream body = new ByteArrayOutputStream();
                byte[] chunk = new byte[512];
                while (true) {
                    if (System.nanoTime() - started >= TimeUnit.MILLISECONDS.toNanos(CONNECT_MS + READ_MS)) {
                        throw new IOException("Invitation lookup timed out");
                    }
                    int count = stream.read(chunk, 0, Math.min(chunk.length, BODY_BYTES + 1 - body.size()));
                    if (count < 0) break;
                    if (body.size() + count > BODY_BYTES) throw new IOException("Invitation response too large");
                    body.write(chunk, 0, count);
                }
                if (System.nanoTime() - started >= TimeUnit.MILLISECONDS.toNanos(CONNECT_MS + READ_MS)) {
                    throw new IOException("Invitation lookup timed out");
                }
                return new WireResponse(new String(body.toByteArray(), StandardCharsets.US_ASCII)).readRows();
            }
        } finally {
            connection.disconnect();
        }
    }

    @FunctionalInterface interface ConnectionFactory {
        HttpsURLConnection open(URL url) throws IOException;
    }

    // Intentionally accepts only the fixed PostgREST projection: these names and scalar
    // values (UUID, restricted status, timestamptz, boolean) never need escaping or Unicode.
    // Reject duplicate/missing keys, nulls, other JSON types, trailing data and >2 rows.
    private static final class WireResponse {
        private final String input;
        private int index;

        WireResponse(String input) { this.input = input; }

        List<IncomingCallReceiver.Invitation> readRows() throws IOException {
            List<IncomingCallReceiver.Invitation> rows = new ArrayList<>(2);
            expect('[');
            if (!take(']')) {
                do {
                    if (rows.size() == 2) throw invalidRow();
                    rows.add(readRow());
                } while (take(','));
                expect(']');
            }
            whitespace();
            if (index != input.length()) throw invalidRow();
            return rows;
        }

        IncomingCallReceiver.Invitation readRow() throws IOException {
            Map<String, String> fields = new HashMap<>(6);
            expect('{');
            do {
                String field = quoted();
                expect(':');
                String value;
                switch (field) {
                    case "call_id": case "caller_id": case "recipient_id":
                    case "status": case "expires_at":
                        value = quoted();
                        break;
                    case "video":
                        whitespace();
                        if (input.startsWith("true", index)) { value = "true"; index += 4; }
                        else if (input.startsWith("false", index)) { value = "false"; index += 5; }
                        else throw invalidRow();
                        break;
                    default: throw invalidRow();
                }
                if (fields.put(field, value) != null) throw invalidRow();
            } while (take(','));
            expect('}');
            if (fields.size() != 6) throw invalidRow();
            try {
                String status = fields.get("status");
                if (!status.matches("[a-z]+")) throw invalidRow();
                return new IncomingCallReceiver.Invitation(uuid(fields.get("call_id")), uuid(fields.get("caller_id")),
                        uuid(fields.get("recipient_id")), IncomingCallReceiver.Status.valueOf(status.toUpperCase(Locale.ROOT)),
                        Boolean.parseBoolean(fields.get("video")), OffsetDateTime.parse(fields.get("expires_at")).toInstant());
            } catch (IllegalArgumentException | java.time.DateTimeException invalid) {
                throw invalidRow();
            }
        }

        void whitespace() {
            while (index < input.length() && " \t\r\n".indexOf(input.charAt(index)) >= 0) index++;
        }

        boolean take(char token) {
            whitespace();
            if (index == input.length() || input.charAt(index) != token) return false;
            index++;
            return true;
        }

        void expect(char token) throws IOException {
            if (!take(token)) throw invalidRow();
        }

        String quoted() throws IOException {
            expect('"');
            int start = index;
            while (index < input.length()) {
                char ch = input.charAt(index++);
                if (ch == '"') return input.substring(start, index - 1);
                if (ch == '\\' || ch <= 0x1f || ch > 0x7e) throw invalidRow();
            }
            throw invalidRow();
        }

        static UUID uuid(String text) throws IOException {
            if (!UUID_TEXT.matcher(text).matches()) throw invalidRow();
            return UUID.fromString(text);
        }

        static IOException invalidRow() { return new IOException("Invalid invitation JSON"); }
    }
}
