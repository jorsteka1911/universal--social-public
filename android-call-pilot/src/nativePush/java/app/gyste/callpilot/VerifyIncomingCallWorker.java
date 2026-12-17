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
        if (isStopped() || call == null || recipient == null || queued <= 0 || queued > now
                || now - queued >= 60_000L) return Result.success();
        NativeCallRuntime.handle(new NativePushHint(call, recipient), this::isStopped);
        // A later hint may re-check its own event. Don't retry a stale notification forever.
        return Result.success();
    }
}
