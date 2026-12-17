package app.gyste.callenrollment;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.time.Instant;
import java.util.UUID;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Single-process, API 26+. Encrypted in credential-protected app storage. Never a source of auth by itself. */
public final class KeystoreCallRecord implements NativeCallLeaseStore.PrivateRecord {
    private static final String PROVIDER = "AndroidKeyStore";
    private static final String ALIAS = "app.gyste.native.calls.lease.v1";
    private static final byte[] AAD = "gyste-calls-lease-v1".getBytes(StandardCharsets.US_ASCII);
    private static final int NONCE_BYTES = 12;
    private static final int MAX_STORED = 12288;
    private final SharedPreferences prefs;

    public KeystoreCallRecord(Context context) {
        if (context.isDeviceProtectedStorage()) throw new IllegalArgumentException("Credential-protected storage required");
        prefs = context.getApplicationContext().getSharedPreferences("gyste_native_call_lease_v1", Context.MODE_PRIVATE);
    }

    private KeyStore keyStore() throws Exception {
        KeyStore ks = KeyStore.getInstance(PROVIDER);
        ks.load(null);
        return ks;
    }

    private SecretKey getKey(boolean create) throws Exception {
        KeyStore ks = keyStore();
        KeyStore.Entry old = ks.getEntry(ALIAS, null);
        if (old instanceof KeyStore.SecretKeyEntry) return ((KeyStore.SecretKeyEntry) old).getSecretKey();
        if (!create) throw new IllegalStateException("Call lease key unavailable");
        KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, PROVIDER);
        kg.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setRandomizedEncryptionRequired(true)
            .setKeySize(256)
            .build());
        return kg.generateKey();
    }

    @Override public NativeCallLeaseStore.Record load() throws Exception {
        String encoded = prefs.getString("sealed", null);
        if (encoded == null) return null;
        if (encoded.length() > MAX_STORED) throw new IllegalStateException("Invalid call lease");
        byte[] all = Base64.decode(encoded, Base64.NO_WRAP);
        if (all.length < NONCE_BYTES + 16) throw new IllegalStateException("Invalid call lease");
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, getKey(false), new GCMParameterSpec(128, all, 0, NONCE_BYTES));
        cipher.updateAAD(AAD);
        try (DataInputStream bytes = new DataInputStream(new ByteArrayInputStream(
                cipher.doFinal(all, NONCE_BYTES, all.length - NONCE_BYTES)))) {
            UUID user = new UUID(bytes.readLong(), bytes.readLong());
            UUID id = new UUID(bytes.readLong(), bytes.readLong());
            var expires = Instant.ofEpochSecond(bytes.readLong());
            String token = bytes.readUTF();
            if (bytes.read() != -1) throw new IllegalStateException("Invalid call lease");
            return new NativeCallLeaseStore.Record(user, id, token, expires);
        }
    }

    @Override public void save(UUID account, UUID installation, String token, Instant expiresAt) throws Exception {
        ByteArrayOutputStream raw = new ByteArrayOutputStream();
        try (DataOutputStream bytes = new DataOutputStream(raw)) {
            bytes.writeLong(account.getMostSignificantBits());
            bytes.writeLong(account.getLeastSignificantBits());
            bytes.writeLong(installation.getMostSignificantBits());
            bytes.writeLong(installation.getLeastSignificantBits());
            bytes.writeLong(expiresAt.getEpochSecond());
            bytes.writeUTF(token);
        }
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, getKey(true));
        cipher.updateAAD(AAD);
        byte[] nonce = cipher.getIV();
        if (nonce.length != NONCE_BYTES) throw new IllegalStateException("Invalid call lease nonce");
        ByteArrayOutputStream sealed = new ByteArrayOutputStream();
        sealed.write(nonce);
        sealed.write(cipher.doFinal(raw.toByteArray()));
        if (!prefs.edit().putString("sealed", Base64.encodeToString(sealed.toByteArray(), Base64.NO_WRAP)).commit())
            throw new IllegalStateException("Call lease save unavailable");
    }

    @Override public void clear() throws Exception {
        // Delete the key even if disk removal fails; an old ciphertext then cannot survive logout.
        Exception keyError = null;
        try {
            keyStore().deleteEntry(ALIAS);
        } catch (Exception failure) {
            keyError = failure;
        }
        boolean removed = prefs.edit().remove("sealed").commit();
        if (!removed && keyError != null)
            throw new IllegalStateException("Call lease revocation unavailable", keyError);
    }
}
