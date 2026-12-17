package app.gyste.callenrollment;

import java.io.IOException;
import java.io.OutputStream;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Objects;
import java.util.UUID;
import javax.net.ssl.HttpsURLConnection;

/** HTTPS POST to the optional, explicitly configured GYSTE device registration function. */
public final class SupabaseDeviceRegistry implements DeviceEnrollment.UserScopedRegistry {
    private static final String PATH = "/functions/v1/gyste-native-enroll";
    private final String origin;
    private final String publicKey;
    private final ConnectionFactory connection;

    public SupabaseDeviceRegistry(URI project, String publishableKey) {
        this(project, publishableKey, url -> (HttpsURLConnection) url.openConnection());
    }

    SupabaseDeviceRegistry(URI project, String publishableKey, ConnectionFactory connection) {
        String host = Objects.requireNonNull(project).getHost();
        String path = project.getRawPath();
        if (!"https".equals(project.getScheme()) || host == null || !host.matches("[a-z0-9]{20}\\.supabase\\.co")
                || !host.equals(project.getRawAuthority()) || project.getRawUserInfo() != null
                || project.getPort() != -1 || !(path.isEmpty() || "/".equals(path))
                || project.getRawQuery() != null || project.getRawFragment() != null) {
            throw new IllegalArgumentException("Expected a Supabase project HTTPS origin");
        }
        if (publishableKey == null || !publishableKey.matches("sb_publishable_[a-zA-Z0-9_-]{1,256}")) {
            throw new IllegalArgumentException("Expected a Supabase publishable key");
        }
        this.origin = "https://" + host;
        this.publicKey = publishableKey;
        this.connection = Objects.requireNonNull(connection);
    }

    @Override public void register(String bearer, UUID installationId, String fcmToken) throws IOException {
        if (fcmToken == null || !fcmToken.matches("[a-zA-Z0-9_:.-]{20,4096}"))
            throw new IllegalArgumentException("Invalid device token");
        request(bearer, installationId, fcmToken);
    }

    @Override public void revoke(String bearer, UUID installationId) throws IOException {
        request(bearer, installationId, null);
    }

    private void request(String bearer, UUID installationId, String token) throws IOException {
        if (installationId == null || bearer == null || bearer.length() > 8192
            || !bearer.matches("[a-zA-Z0-9_-]+\\.[a-zA-Z0-9_-]+\\.[a-zA-Z0-9_-]+")) {
            throw new IllegalArgumentException("Invalid device registration credentials");
        }
        // UUID and token are strictly allowed-character values. No escaped/raw input is templated.
        String body = token == null ? "{\"action\":\"revoke\",\"installation_id\":\"" + installationId + "\"}"
            : "{\"action\":\"register\",\"installation_id\":\"" + installationId + "\",\"token\":\"" + token + "\"}";
        byte[] bytes = body.getBytes(StandardCharsets.US_ASCII);
        HttpsURLConnection c = connection.open(URI.create(origin + PATH).toURL());
        try {
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(2000);
            c.setReadTimeout(2500);
            c.setUseCaches(false);
            c.setRequestMethod("POST");
            c.setRequestProperty("Authorization", "Bearer " + bearer);
            c.setRequestProperty("apikey", publicKey);
            c.setRequestProperty("Content-Type", "application/json");
            c.setDoOutput(true);
            c.setFixedLengthStreamingMode(bytes.length);
            try (OutputStream out = c.getOutputStream()) {
                out.write(bytes);
            }
            int status = c.getResponseCode();
            // The endpoint never returns credentials. Ignore all bodies, including upstream errors.
            if (status != 204) throw new IOException("Device registration failed (HTTP " + status + ")");
        } finally {
            c.disconnect();
        }
    }

    @FunctionalInterface interface ConnectionFactory { HttpsURLConnection open(URL url) throws IOException; }
}
