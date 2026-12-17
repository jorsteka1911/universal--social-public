package app.gyste.callpilot;

import android.os.Build;
import androidx.work.BackoffPolicy;
import androidx.work.Data;
import androidx.work.ExistingWorkPolicy;
import androidx.work.OneTimeWorkRequest;
import androidx.work.OutOfQuotaPolicy;
import androidx.work.WorkManager;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.concurrent.TimeUnit;

public final class GysteCallMessagingService extends FirebaseMessagingService {
    @Override public void onNewToken(String token) {
        if (getApplication() instanceof GysteNativeApplication app) app.reEnrollRotatedToken(token);
    }

    @Override public void onMessageReceived(RemoteMessage message) {
        // Server must send data only. Android can display a notification payload
        // in background without invoking this authenticated verification path.
        if (message.getNotification() != null || !NativeCallRuntime.isConfigured()) return;
        NativePushHint hint = NativePushHint.parse(message.getData());
        if (hint == null) return;
        Data input = new Data.Builder()
                .putString("call_id", hint.callId().toString())
                .putString("recipient_id", hint.recipientId().toString())
                .putLong("queued_at", System.currentTimeMillis())
                .build();
        OneTimeWorkRequest.Builder request = new OneTimeWorkRequest.Builder(VerifyIncomingCallWorker.class)
                .setInputData(input)
                .setBackoffCriteria(BackoffPolicy.LINEAR, NativeCallRetry.BACKOFF_MS, TimeUnit.MILLISECONDS);
        // Pre-31 expedited work requires another foreground notification before verification.
        // Leave those versions as best-effort regular work; never announce an unverified call.
        if (Build.VERSION.SDK_INT >= 31 && message.getPriority() == RemoteMessage.PRIORITY_HIGH) {
            request.setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST);
        }
        // KEEP would drop a cancel that arrived while an earlier lookup was running.
        WorkManager.getInstance(getApplicationContext()).enqueueUniqueWork(
                hint.jobKey(), ExistingWorkPolicy.APPEND_OR_REPLACE, request.build());
    }
}
