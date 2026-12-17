package app.gyste.callenrollment;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.net.URL;
import java.security.cert.Certificate;
import java.util.UUID;
import javax.net.ssl.HttpsURLConnection;

final class RegistryTest {
    private static final URI ORIGIN = URI.create("https://abcdefghijklmnopqrst.supabase.co/");
    private static final String KEY = "sb_publishable_test", TOKEN = "synthetic-fcm:abcdefgh",
        BEARER = "synthetic.demo.jwt";
    private static final UUID ID = UUID.fromString("10000000-0000-4000-8000-000000000001");
    private static final class Fake extends HttpsURLConnection {
        final ByteArrayOutputStream payload = new ByteArrayOutputStream();
        int response = 204;
        boolean closed;
        Fake(URL url) { super(url); }
        @Override public int getResponseCode() { return response; }
        @Override public ByteArrayOutputStream getOutputStream() { return payload; }
        @Override public void connect() {}
        @Override public void disconnect() { closed = true; }
        @Override public boolean usingProxy() { return false; }
        @Override public String getCipherSuite() { return "test"; }
        @Override public Certificate[] getLocalCertificates() { return null; }
        @Override public Certificate[] getServerCertificates() { return null; }
    }
    private static void check(boolean value, String test) {
        if (!value) throw new AssertionError(test);
    }
    public static void main(String[] args) throws Exception {
        Fake[] requests = new Fake[1];
        int[] response = {204}, count = {0};
        var registry = new SupabaseDeviceRegistry(ORIGIN, KEY, url -> {
            count[0]++; requests[0] = new Fake(url); requests[0].response = response[0]; return requests[0];
        });
        registry.register(BEARER, ID, TOKEN);
        var call = requests[0];
        check(call.getURL().toString().equals(ORIGIN + "functions/v1/gyste-native-enroll"), "trusted fixed path");
        check(call.payload.toString().equals("{\"action\":\"register\",\"installation_id\":\"" + ID + "\",\"token\":\"" + TOKEN + "\"}"), "exact scope and body");
        check(("Bearer " + BEARER).equals(call.getRequestProperty("Authorization")), "user credentials header");
        check(KEY.equals(call.getRequestProperty("apikey")) && "application/json".equals(call.getRequestProperty("Content-Type")), "public project key and content-type");
        check(call.getRequestMethod().equals("POST") && !call.getInstanceFollowRedirects() && !call.getUseCaches(), "direct POST only");
        check(call.closed && call.getConnectTimeout() == 2000 && call.getReadTimeout() == 2500, "bounded connections and cleanup");
        registry.revoke(BEARER, ID);
        check(requests[0].payload.toString().equals("{\"action\":\"revoke\",\"installation_id\":\"" + ID + "\"}"), "revocation omits FCM token");
        for (int bad : new int[]{200,302,307,400,401,409,413,415,503}) {
            response[0] = bad;
            try {
                registry.revoke(BEARER, ID);
                throw new AssertionError("Unexpected success " + bad);
            } catch (IOException expected) {
                check(requests[0].closed && expected.getMessage().contains("" + bad), "error safe, connection closed");
            }
        }
        var previousCount = count[0];
        try { registry.register(BEARER, ID, TOKEN + "\""); throw new AssertionError("Unsafe token"); }
        catch (IllegalArgumentException expected) { check(previousCount == count[0], "no I/O for unsafe token"); }
        try { registry.revoke("bad\nnew-header:evil", ID); throw new AssertionError("Unsafe bearer"); }
        catch (IllegalArgumentException expected) { check(previousCount == count[0], "no I/O for malformed header"); }
        try { new SupabaseDeviceRegistry(URI.create("https://abcdefghijklmnopqrst.supabase.co.evil.example"), KEY); throw new AssertionError("unsafe origin"); }
        catch (IllegalArgumentException expected) { check(previousCount == count[0], "origin rejected"); }
        try { new SupabaseDeviceRegistry(ORIGIN, "sb_secret_test"); throw new AssertionError("secret key"); }
        catch (IllegalArgumentException expected) { check(previousCount == count[0], "secret key rejected"); }
        System.out.println("GYSTE native registry: 20 checks passed (synthetic HTTPS)");
    }
}
