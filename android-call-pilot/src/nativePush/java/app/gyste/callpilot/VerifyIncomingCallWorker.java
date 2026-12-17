package app.gyste.callpilot;

import android.content.Context;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.util.UUID;

public final class VerifyIncomingCallWorker extends Worker {
    public VerifyIncomingCallWorker(Context app, WorkerParameters params) { super(app, params); }

    @Override public Result doWork() {
        long queued = getInputData().getLong("queued_at", 0);
        long now = System.currentTimeMillis();
        UUID call = NativePushHint.uuid(getInputData().getString("call_id"));
        UUID recipient = NativePushHint.uuid(getInputData().getString("recipient_id"));
        if (isStopped() || call == null || recipient == null || !NativeCallRetry.fresh(queued, now)) {
            return Result.success();
        }
        var result = NativeCallRuntime.handle(new NativePushHint(call, recipient), this::isStopped);
        return NativeCallRetry.shouldRetry(result, getRunAttemptCount(), queued,
                System.currentTimeMillis(), isStopped()) ? Result.retry() : Result.success();
    }
}
