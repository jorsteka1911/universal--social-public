package app.gyste.calltransport;

import javax.net.ssl.HttpsURLConnection;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.URL;
import java.security.cert.Certificate;
import java.time.Instant;
import java.util.UUID;

public final class SupabaseQueryTest {
    private static final String ORIGIN = "https://abcdefghijklmnopqrst.supabase.co";
    private static final String KEY = "sb_publishable_test-fixture";
    private static final String JWT = "fake.header.signature";
    private static final UUID CALL = UUID.fromString("12345678-1000-4000-8000-0123456789ab");
    private static final UUID USER = UUID.fromString("12345678-1000-4000-8000-0123456789ad");
    private static final UUID CALLER = UUID.fromString("12345678-1000-4000-8000-0123456789ac");
    private static final String ROW = "{\"video\":true,\"expires_at\":\"2026-12-17T14:00:45.123456+01:00\",\n"
            + "\"call_id\":\"" + CALL + "\",\"caller_id\":\"" + CALLER + "\",\"recipient_id\":\"" + USER
            + "\",\"status\":\"pending\"}";
    private static int cases;

    public static void main(String[] args) throws Exception {
        Fixture f = new Fixture();
        var rows = f.read();
        require(rows.size() == 1 && rows.get(0).id().equals(CALL) && rows.get(0).callerId().equals(CALLER)
                && rows.get(0).recipientId().equals(USER) && rows.get(0).video()
                && rows.get(0).status() == IncomingCallReceiver.Status.PENDING
                && rows.get(0).expiresAt().equals(Instant.parse("2026-12-17T13:00:45.123456Z")), "typed response and UTC expiry");
        require(f.last.getURL().toString().equals(ORIGIN + "/rest/v1/gyste_call_invites?select="
                + AuthenticatedInvitationSource.COLUMNS + "&call_id=eq." + CALL + "&recipient_id=eq." + USER + "&limit=2"),
                "exact fixed route, projection, ID filters and two-row limit");
        require("GET".equals(f.last.getRequestMethod()) && !f.last.getInstanceFollowRedirects() && !f.last.getUseCaches()
                && f.last.getConnectTimeout() == 2000 && f.last.getReadTimeout() == 2500, "bounded no-cache GET never follows redirects");
        require(("Bearer " + JWT).equals(f.last.getRequestProperty("Authorization"))
                && KEY.equals(f.last.getRequestProperty("apikey"))
                && "application/json".equals(f.last.getRequestProperty("Accept"))
                && "identity".equals(f.last.getRequestProperty("Accept-Encoding")), "user token and public key only in headers");
        require(f.last.disconnected, "closes successful request");

        f.body = "[ ]";
        require(f.read().isEmpty(), "empty RLS response is not a pending invitation");
        f.body = "[" + ROW.replace("pending", "cancelled").replace("true", "false") + "]";
        require(f.read().get(0).status() == IncomingCallReceiver.Status.CANCELLED && !f.read().get(0).video(),
                "authoritative cancellation and false video parse");
        f.body = "[" + ROW + "," + ROW + "]";
        require(new AuthenticatedInvitationSource(f.query).read(new IncomingCallReceiver.Session(USER, () -> JWT), CALL) == null,
                "two well-formed rows rejected by authoritative source");
        f.body = "[" + ROW.replace(USER.toString(), CALLER.toString()) + "]";
        require(new AuthenticatedInvitationSource(f.query).read(new IncomingCallReceiver.Session(USER, () -> JWT), CALL) == null,
                "well-formed wrong recipient rejected by authoritative source");
        f.body = "[" + ROW.replace(CALL.toString(), CALLER.toString()) + "]";
        require(new AuthenticatedInvitationSource(f.query).read(new IncomingCallReceiver.Session(USER, () -> JWT), CALL) == null,
                "well-formed wrong call ID rejected by authoritative source");

        for (String invalid : new String[]{ROW, "[" + ROW + "]{}", "[" + ROW + ",]", "[" + ROW + "," + ROW + "," + ROW + "]",
                "[" + ROW.replace("true", "\"true\"") + "]", "[" + ROW.replace("true", "null") + "]",
                "[" + ROW.replace("true", "true,\"video\":false") + "]", "[" + ROW.replace("true", "true,\"other\":false") + "]",
                "[" + ROW.replace("true", "true,\"other\":\"n\"") + "]", "[" + ROW.replace("pending", "PENDING") + "]",
                "[" + ROW.replace("pending", "not_a_state") + "]", "[" + ROW.replace("pending", "pénding") + "]",
                "[" + ROW.replace("pending", "pen\\u0064ing") + "]", "[" + ROW.replace(CALL.toString(), "1-1-1-1-1") + "]",
                "[" + ROW.replace("+01:00", "") + "]", "[" + ROW.replace("expires_at", "ignored") + "]", "[null]", "[{}]"})
        {
            f.body = invalid;
            fails(f::read, IOException.class, "reject nonconforming response #" + cases);
        }

        f.body = "[" + ROW + "]";
        for (int status : new int[]{201, 302, 307, 401, 403, 429, 500}) {
            f.status = status;
            fails(f::read, IOException.class, "reject HTTP " + status);
            require(f.last.disconnected && !f.last.readBody, "ignore error body, close HTTP " + status);
        }
        f.status = 200;
        f.contentType = "text/html";
        fails(f::read, IOException.class, "reject non-JSON Content-Type");
        f.contentType = "Application/JSON; charset=utf-8";
        require(f.read().size() == 1, "JSON media type parameters and case supported");
        f.length = 2049;
        fails(f::read, IOException.class, "reject oversized declared body");
        require(!f.last.readBody, "declared body rejected before reading");
        f.length = -1;
        f.body = "[" + ROW + "]" + " ".repeat(2200);
        fails(f::read, IOException.class, "reject oversized chunked body");
        require(f.last.readBody && f.last.disconnected, "oversized stream closed");

        for (String origin : new String[]{ORIGIN.replace("https", "http"), ORIGIN + ".evil.example", ORIGIN + "/evil",
                ORIGIN + "?x=y", ORIGIN + "#x", ORIGIN + ":443", ORIGIN.replace("://", "://fake@"),
                "https://abcdefghijklmnopqrst.supabase.co:"}) {
            fails(() -> new SupabaseInvitationQuery(URI.create(origin), KEY), IllegalArgumentException.class,
                    "reject non-project origin #" + cases);
        }
        for (String key : new String[]{"sb_secret_test", JWT, "sb_publishable_\r\nAuthorization: nope"}) {
            fails(() -> new SupabaseInvitationQuery(URI.create(ORIGIN), key), IllegalArgumentException.class,
                    "reject privileged or malformed project key #" + cases);
        }
        int priorOpens = f.opens;
        fails(() -> f.query.read(JWT, "profiles", AuthenticatedInvitationSource.COLUMNS, CALL, USER),
                IOException.class, "reject different table before HTTP");
        fails(() -> f.query.read(JWT, AuthenticatedInvitationSource.TABLE, "*", CALL, USER),
                IOException.class, "reject injected column projection");
        fails(() -> f.query.read(JWT + "\r\nX-Header: test", AuthenticatedInvitationSource.TABLE,
                AuthenticatedInvitationSource.COLUMNS, CALL, USER), IOException.class, "reject malformed auth header");
        require(f.opens == priorOpens, "bad inputs never open transport");
        f.status = 200;
        require(f.query.requestNativeDecline(JWT, CALL), "native-only decline accepted when the server confirms");
        require((ORIGIN + "/rest/v1/rpc/gyste_native_call_invite_reject_v1")
                .equals(f.last.getURL().toString()), "fixed versioned native-only endpoint, no legacy fallback");
        require("POST".equals(f.last.getRequestMethod()) && !f.last.getInstanceFollowRedirects()
                && f.last.getConnectTimeout() == 2000 && f.last.getReadTimeout() == 2500,
                "decline write is bounded and does not redirect");
        require(("{\"p_call_id\":\"" + CALL + "\"}").equals(f.last.written.toString(java.nio.charset.StandardCharsets.UTF_8)),
                "only exact call UUID in decline body");
        require(("Bearer " + JWT).equals(f.last.getRequestProperty("Authorization"))
                && KEY.equals(f.last.getRequestProperty("apikey")) && f.last.disconnected, "recipient bearer, public key and disconnect");
        for (int status : new int[]{302, 307, 400, 401, 403, 404, 409, 429, 500}) {
            f.status = status;
            int attempts = f.opens;
            require(!f.query.requestNativeDecline(JWT, CALL) && f.opens == attempts + 1
                    && f.last.disconnected && !f.last.readBody, "no retry or fallback on HTTP " + status);
        }
        priorOpens = f.opens;
        fails(() -> f.query.requestNativeDecline(JWT + "\r\nnope", CALL), IOException.class, "bad decline bearer");
        fails(() -> f.query.requestNativeDecline(JWT, null), IOException.class, "missing decline call ID");
        require(f.opens == priorOpens, "invalid decline never opened a connection");
        System.out.println("PASS: " + cases + " PostgREST adapter checks, synthetic HTTPS connection only");
    }

    private static void require(boolean value, String label) {
        if (!value) throw new AssertionError(label);
        cases++;
        System.out.println("OK " + label);
    }

    @FunctionalInterface interface Operation { Object run() throws Exception; }
    private static void fails(Operation op, Class<? extends Exception> error, String label) throws Exception {
        try {
            op.run();
        } catch (Exception observed) {
            require(error.isInstance(observed), label);
            return;
        }
        throw new AssertionError(label);
    }

    private static final class Fixture {
        String body = "[" + ROW + "]";
        int status = 200;
        String contentType = "application/json";
        long length = -1;
        int opens;
        SyntheticConnection last;
        SupabaseInvitationQuery query = new SupabaseInvitationQuery(URI.create(ORIGIN + "/"), KEY, this::open);
        java.util.List<IncomingCallReceiver.Invitation> read() throws IOException {
            return query.read(JWT, AuthenticatedInvitationSource.TABLE, AuthenticatedInvitationSource.COLUMNS, CALL, USER);
        }
        SyntheticConnection open(URL url) {
            opens++;
            last = new SyntheticConnection(url, this);
            return last;
        }
    }

    private static final class SyntheticConnection extends HttpsURLConnection {
        final Fixture fixture;
        boolean disconnected;
        boolean readBody;
        final java.io.ByteArrayOutputStream written = new java.io.ByteArrayOutputStream();
        @Override public java.io.OutputStream getOutputStream() { return written; }
        SyntheticConnection(URL url, Fixture fixture) { super(url); this.fixture = fixture; }
        @Override public int getResponseCode() { return fixture.status; }
        @Override public String getContentType() { return fixture.contentType; }
        @Override public long getContentLengthLong() { return fixture.length; }
        @Override public InputStream getInputStream() {
            readBody = true;
            return new ByteArrayInputStream(fixture.body.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        }
        @Override public String getCipherSuite() { return "synthetic"; }
        @Override public Certificate[] getLocalCertificates() { return null; }
        @Override public Certificate[] getServerCertificates() { return null; }
        @Override public void connect() { }
        @Override public void disconnect() { disconnected = true; }
        @Override public boolean usingProxy() { return false; }
    }
}
