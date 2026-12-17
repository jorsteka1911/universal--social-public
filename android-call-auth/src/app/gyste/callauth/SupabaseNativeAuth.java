package app.gyste.callauth;

import app.gyste.callauth.NativeAuthController.VerifiedSession;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URI;
import java.net.URL;
import java.nio.ByteBuffer;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.util.Locale;
import java.util.Objects;
import java.util.UUID;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;
import org.json.JSONTokener;

/** First-party Supabase authentication. No magic redirects, arbitrary destinations or service keys. */
public final class SupabaseNativeAuth implements NativeAuthController.AuthSource {
    private static final String JWT = "[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+";
    private static final String REFRESH = "[A-Za-z0-9_-]{1,2048}";
    private static final int MAX_BYTES = 32768;
    private static final long BODY_LIMIT_NS = 3_000_000_000L;
    private final String origin;
    private final String publicKey;
    private final Clock clock;
    private final ConnectionFactory connection;

    public SupabaseNativeAuth(URI project, String publishableKey, Clock clock) {
        this(project, publishableKey, clock, url -> (HttpsURLConnection) url.openConnection());
    }

    SupabaseNativeAuth(URI project, String publishableKey, Clock clock, ConnectionFactory connection) {
        String host = Objects.requireNonNull(project).getHost();
        String path = project.getRawPath();
        if (!"https".equals(project.getScheme()) || host == null || !host.matches("[a-z0-9]{20}\\.supabase\\.co")
            || !host.equals(project.getRawAuthority()) || project.getRawUserInfo() != null
            || project.getPort() != -1 || !(path.isEmpty() || "/".equals(path))
            || project.getRawQuery() != null || project.getRawFragment() != null)
            throw new IllegalArgumentException("Expected a Supabase project HTTPS origin");
        if (publishableKey == null || !publishableKey.matches("sb_publishable_[a-zA-Z0-9_-]{1,256}"))
            throw new IllegalArgumentException("Expected a Supabase publishable key");
        this.origin = "https://" + host;
        this.publicKey = publishableKey;
        this.clock = Objects.requireNonNull(clock);
        this.connection = Objects.requireNonNull(connection);
    }

    @Override public VerifiedSession password(String email, char[] password) throws IOException {
        if (email == null || email.length() > 320 || !email.matches("[^\\s\\p{Cntrl}@]+@[^\\s\\p{Cntrl}@]+")
                || password == null || password.length < 1 || password.length > 1024) throw rejected();
        // Keep password in scope only until the request; controller clears passed character array.
        String body = "{\"email\":" + JSONObject.quote(email) + ",\"password\":"
                + JSONObject.quote(new String(password)) + "}";
        return exchange("password", body);
    }

    @Override public VerifiedSession refresh(String token) throws IOException {
        if (token == null || !token.matches(REFRESH)) throw rejected();
        return exchange("refresh_token", "{\"refresh_token\":" + JSONObject.quote(token) + "}");
    }

    private VerifiedSession exchange(String grant, String body) throws IOException {
        Instant start = clock.instant();
        try {
            JSONObject envelope = request("/auth/v1/token?grant_type=" + grant, body, null);
            Object maybeAccess = envelope.get("access_token"), maybeRefresh = envelope.get("refresh_token");
            Object ttl = envelope.get("expires_in");
            if (!(maybeAccess instanceof String access) || access.length() > 8192 || !access.matches(JWT)
                || !(maybeRefresh instanceof String refresh) || !refresh.matches(REFRESH)
                || !(ttl instanceof Integer || ttl instanceof Long)
                || !("bearer".equalsIgnoreCase(envelope.getString("token_type")))) throw rejected();
            long seconds = ((Number) ttl).longValue();
            if (seconds <= 10 || seconds > 7200) throw rejected();
            Instant expiry = start.plusSeconds(seconds);
            if (envelope.has("expires_at")) {
                Object exact = envelope.get("expires_at");
                if (!(exact instanceof Integer || exact instanceof Long)) throw rejected();
                Instant declared = Instant.ofEpochSecond(((Number) exact).longValue());
                if (declared.isBefore(expiry)) expiry = declared;
            }
            UUID candidate = id(envelope.getJSONObject("user"));
            JSONObject authoritative = request("/auth/v1/user", null, access);
            if (!candidate.equals(id(authoritative)) || !"authenticated".equals(authoritative.get("role"))
                || !Boolean.FALSE.equals(authoritative.get("is_anonymous"))
                || !expiry.isAfter(clock.instant().plusSeconds(10))) throw rejected();
            return new VerifiedSession(candidate, access, refresh, expiry);
        } catch (Exception failure) {
            // Neither parsed error body nor low-level error/cause is exposed or logged.
            throw rejected();
        }
    }

    private static UUID id(JSONObject user) throws Exception {
        String text = user.getString("id");
        UUID id = UUID.fromString(text);
        if (!id.toString().equals(text)) throw rejected();
        return id;
    }

    private JSONObject request(String path, String body, String bearer) throws Exception {
        HttpsURLConnection c = connection.open(URI.create(origin + path).toURL());
        byte[] bytes = body == null ? null : body.getBytes(StandardCharsets.UTF_8);
        try {
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(2000);
            c.setReadTimeout(2500);
            c.setUseCaches(false);
            c.setRequestMethod(body == null ? "GET" : "POST");
            c.setRequestProperty("apikey", publicKey);
            c.setRequestProperty("Accept", "application/json");
            c.setRequestProperty("Accept-Encoding", "identity");
            if (bearer != null) c.setRequestProperty("Authorization", "Bearer " + bearer);
            if (bytes != null) {
                c.setRequestProperty("Content-Type", "application/json");
                c.setDoOutput(true);
                c.setFixedLengthStreamingMode(bytes.length);
                try (OutputStream out = c.getOutputStream()) { out.write(bytes); }
            }
            if (c.getResponseCode() != 200) throw rejected();
            String type = c.getContentType();
            if (type == null || !"application/json".equals(type.split(";",2)[0].trim().toLowerCase(Locale.ROOT))
                || c.getContentLengthLong() > MAX_BYTES) throw rejected();
            long deadline = System.nanoTime() + BODY_LIMIT_NS;
            try (InputStream stream = c.getInputStream(); ByteArrayOutputStream result = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[2048];
                while (true) {
                    if (System.nanoTime() > deadline) throw rejected();
                    int n = stream.read(buffer);
                    if (n < 0) break;
                    if (n > MAX_BYTES - result.size()) throw rejected();
                    result.write(buffer,0,n);
                }
                if (System.nanoTime() > deadline) throw rejected();
                String text = StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(result.toByteArray())).toString();
                JSONTokener parser = new JSONTokener(text);
                Object parsed = parser.nextValue();
                if (!(parsed instanceof JSONObject obj) || parser.nextClean() != 0
                    || text.indexOf('\0') >= 0) throw rejected();
                return obj;
            }
        } finally {
            if (bytes != null) java.util.Arrays.fill(bytes, (byte) 0);
            c.disconnect();
        }
    }

    private static IOException rejected() { return new IOException("Native sign-in could not be verified"); }
    @FunctionalInterface interface ConnectionFactory { HttpsURLConnection open(URL url) throws IOException; }
}
