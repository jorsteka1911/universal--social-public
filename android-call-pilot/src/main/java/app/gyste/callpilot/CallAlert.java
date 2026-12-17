package app.gyste.callpilot;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Person;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import java.util.Map;
import java.util.UUID;

/** Local-only prototype. No registration, network transport, account or media permissions. */
final class CallAlert {
    static final String CHANNEL = "gyste_incoming_pilot_v1";
    static final String COMPLETED = "app.gyste.callpilot.CALL_COMPLETED";
    static final String EXTRA = "call_id";
    static final String ACCEPT = "accept";
    static final String FIRE = "local_pilot_fire";
    static final String DECLINE = "decline";
    private static final long DEMO_DURATION = 30_000L;
    private static final String SEEN = "shown_call:";
    private static final int MAX_SEEN = 64;
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static Runnable queued;
    private static Runnable timeout;

    static NotificationManager manager(Context context) {
        return context.getSystemService(NotificationManager.class);
    }

    static void ensureChannel(Context context) {
        NotificationChannel incoming = new NotificationChannel(CHANNEL, "Llamadas entrantes de prueba",
                NotificationManager.IMPORTANCE_HIGH);
        Uri ringtone = new Uri.Builder().scheme(ContentResolver.SCHEME_ANDROID_RESOURCE)
                .authority(context.getPackageName()).appendPath("raw").appendPath("gyste_ring").build();
        incoming.setSound(ringtone, new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build());
        incoming.enableVibration(true);
        incoming.setVibrationPattern(new long[]{0, 320, 180, 320, 180, 520});
        incoming.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        manager(context).createNotificationChannel(incoming);
    }

    static boolean canNotify(Context context) {
        ensureChannel(context);
        return manager(context).areNotificationsEnabled()
                && manager(context).getNotificationChannel(CHANNEL).getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    private static SharedPreferences state(Context context) {
        return context.getSharedPreferences("pilot", Context.MODE_PRIVATE);
    }

    static void schedule(Context context, long delay) {
        Context app = context.getApplicationContext();
        stop(app);
        String id = UUID.randomUUID().toString();
        long due = SystemClock.elapsedRealtime() + delay;
        long deadline = System.currentTimeMillis() + delay + DEMO_DURATION;
        state(app).edit().putString("scheduled", id).putLong("due", due)
                .putLong("scheduled_deadline", deadline).apply();
        // Fast path while the process runs; the inexact alarm can recover after a normal
        // close or loss of the process. Both paths consume the same once-only ID.
        queued = () -> fireScheduled(app, id);
        MAIN.postDelayed(queued, delay);
        if (delay > 0) app.getSystemService(AlarmManager.class).setAndAllowWhileIdle(
                AlarmManager.ELAPSED_REALTIME_WAKEUP, due, broadcast(app, id, FIRE));
    }

    static void fireScheduled(Context context, String id) {
        SharedPreferences prefs = state(context);
        if (id == null || !id.equals(prefs.getString("scheduled", null))) return;
        long due = prefs.getLong("due", 0);
        long remaining = due - SystemClock.elapsedRealtime();
        if (remaining > 0) {
            // Handler uptime cannot normally reach here early, but keep the alarm path guarded.
            if (queued != null) MAIN.removeCallbacks(queued);
            queued = () -> fireScheduled(context.getApplicationContext(), id);
            MAIN.postDelayed(queued, remaining);
            return;
        }
        long deadline = prefs.getLong("scheduled_deadline", 0);
        clearSchedule(context, prefs);
        showUntil(context.getApplicationContext(), id, deadline, due + DEMO_DURATION);
    }

    static boolean active(Context context, String id) {
        SharedPreferences prefs = state(context);
        return AlertWindow.matches(id, prefs.getString("active", null))
                && AlertWindow.remaining(prefs.getLong("deadline", 0), System.currentTimeMillis(),
                        prefs.getLong("until", 0), SystemClock.elapsedRealtime()) > 0;
    }

    static void complete(Context context, String id, String action) {
        if (!active(context, id)) return;
        dismiss(context, id);
        state(context).edit().putString("last_action", action).apply();
    }

    private static void clearSchedule(Context context, SharedPreferences prefs) {
        if (queued != null) MAIN.removeCallbacks(queued);
        queued = null;
        String scheduled = prefs.getString("scheduled", null);
        prefs.edit().remove("scheduled").remove("due").remove("scheduled_deadline").apply();
        if (scheduled != null) {
            PendingIntent alarm = broadcast(context, scheduled, FIRE);
            context.getSystemService(AlarmManager.class).cancel(alarm);
            alarm.cancel();
        }
    }

    static void stop(Context context) {
        SharedPreferences prefs = state(context);
        clearSchedule(context, prefs);

        dismiss(context, prefs.getString("active", null));
    }

    // Main-thread sink for an exact, already verified invitation. Never dismiss a
    // different alert or extend its deadline on a retry.
    static void dismiss(Context context, String id) {
        SharedPreferences prefs = state(context);
        if (!AlertWindow.matches(id, prefs.getString("active", null))) return;
        if (timeout != null) MAIN.removeCallbacks(timeout);
        timeout = null;
        prefs.edit().remove("active").remove("until").remove("deadline").apply();
        manager(context).cancel(id, 1);
        context.sendBroadcast(new Intent(COMPLETED).setPackage(context.getPackageName()).putExtra(EXTRA, id));
    }

    // Future caller: pass the authenticated #49 Alert UUID and original Instant
    // converted to epoch milliseconds. This method does not authenticate by itself.
    static void showUntil(Context context, String id, long deadline) {
        showUntil(context, id, deadline, Long.MAX_VALUE);
    }

    private static void showUntil(Context context, String id, long deadline, long scheduledCap) {
        if (!canNotify(context)) return;
        final long elapsed = SystemClock.elapsedRealtime();
        final long wall = System.currentTimeMillis();
        final long duration = AlertWindow.remaining(deadline, wall, scheduledCap, elapsed);
        if (duration == 0) return;
        final long until = elapsed + duration;
        final SharedPreferences prefs = state(context);
        if (!AlertWindow.canShow(id, prefs.getString("active", null), prefs.contains(SEEN + id))) return;
        int outstanding = 0;
        SharedPreferences.Editor seen = prefs.edit();
        for (Map.Entry<String, ?> entry : prefs.getAll().entrySet()) {
            if (!entry.getKey().startsWith(SEEN)) continue;
            if (!(entry.getValue() instanceof Long) || (Long) entry.getValue() <= wall)
                seen.remove(entry.getKey());
            else
                outstanding++;
        }
        seen.apply();
        // Fail closed rather than evict a still-valid ID and allow a retry to ring twice.
        if (outstanding >= MAX_SEEN) return;

        Intent ui = new Intent(context, CallActivity.class).setData(uri(id, "show")).putExtra(EXTRA, id)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent screen = PendingIntent.getActivity(context, 0, ui, PendingIntent.FLAG_IMMUTABLE);
        Intent accepted = new Intent(ui).setData(uri(id, ACCEPT)).setAction(ACCEPT);
        PendingIntent answer = PendingIntent.getActivity(context, 0, accepted, PendingIntent.FLAG_IMMUTABLE);
        PendingIntent decline = broadcast(context, id, DECLINE);
        Notification.Builder builder = new Notification.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.ic_call)
                .setContentTitle("Llamada de prueba · GYSTE")
                .setContentText("Simulación local. No conecta con otra persona.")
                .setShowWhen(false)
                .setCategory(Notification.CATEGORY_CALL)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setContentIntent(screen)
                .setDeleteIntent(decline);
        if (Build.VERSION.SDK_INT < 34 || manager(context).canUseFullScreenIntent()) {
            builder.setFullScreenIntent(screen, true);
        }
        if (Build.VERSION.SDK_INT >= 31) {
            Person person = new Person.Builder().setName("GYSTE · Llamada de prueba").setImportant(true).build();
            builder.setStyle(Notification.CallStyle.forIncomingCall(person, decline, answer));
        } else {
            builder.addAction(new Notification.Action.Builder(R.drawable.ic_call, "Rechazar", decline).build())
                    .addAction(new Notification.Action.Builder(R.drawable.ic_call, "Aceptar", answer).build());
        }
        // All three expiry consumers use the same end: the button guard, Android's
        // notification timeout, and the main-thread cleanup while the process lives.
        long left = AlertWindow.remaining(deadline, System.currentTimeMillis(),
                until, SystemClock.elapsedRealtime());
        if (left == 0) return;
        dismiss(context, prefs.getString("active", null));
        left = AlertWindow.remaining(deadline, System.currentTimeMillis(),
                until, SystemClock.elapsedRealtime());
        if (left == 0) return;
        if (!prefs.edit().putString("active", id).putLong("until", until)
                .putLong("deadline", deadline).putLong(SEEN + id, deadline).commit()) {
            dismiss(context, id);
            return;
        }
        left = AlertWindow.remaining(deadline, System.currentTimeMillis(),
                until, SystemClock.elapsedRealtime());
        if (left == 0) { dismiss(context, id); return; }
        Notification notification = builder.setTimeoutAfter(left).build();
        notification.flags |= Notification.FLAG_INSISTENT;
        manager(context).notify(id, 1, notification);
        timeout = () -> dismiss(context, id);
        MAIN.postDelayed(timeout, AlertWindow.remaining(deadline, System.currentTimeMillis(),
                until, SystemClock.elapsedRealtime()));
    }

    private static PendingIntent broadcast(Context context, String id, String action) {
        Intent target = new Intent(context, CallActionReceiver.class)
                .setAction(action).setData(uri(id, action)).putExtra(EXTRA, id);
        return PendingIntent.getBroadcast(context, 0, target, PendingIntent.FLAG_IMMUTABLE);
    }

    private static Uri uri(String id, String action) {
        return Uri.parse("gyste-pilot://incoming/" + id + "/" + action);
    }

    private CallAlert() {}
}
