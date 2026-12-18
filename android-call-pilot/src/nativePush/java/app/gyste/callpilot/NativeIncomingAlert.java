package app.gyste.callpilot;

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
import android.service.notification.StatusBarNotification;
import app.gyste.calltransport.IncomingCallReceiver;
import java.util.Map;
import java.util.UUID;

/** Uses Android's notification ringtone path, not WebView audio or a media gain override. */
final class NativeIncomingAlert {
    static final String EXTRA = "call_id";
    private static final String PREFIX = "gyste-native-incoming:";
    private static final String CHANNEL = "gyste_native_incoming_v1";
    private static final int NOTICE_ID = 2;
    private static final int MAX_SEEN = 64;

    static synchronized void show(Context app, IncomingCallReceiver.Alert alert,
            UUID recipient, NativeCallRuntime.ActionProvider provider) {
        NotificationManager notices = app.getSystemService(NotificationManager.class);
        if (!notices.areNotificationsEnabled()) return;
        var id = alert.invitationId();
        long deadline = alert.expiresAt().toEpochMilli();
        long now = System.currentTimeMillis();
        if (AlertWindow.remaining(deadline, now, Long.MAX_VALUE, 0) <= 0) return;
        setup(app, notices);
        if (notices.getNotificationChannel(CHANNEL).getImportance() == NotificationManager.IMPORTANCE_NONE) return;
        String tag = PREFIX + id;
        SharedPreferences seen = app.getSharedPreferences("gyste-native-incoming", Context.MODE_PRIVATE);
        var edit = seen.edit();
        int remaining = 0;
        for (Map.Entry<String, ?> entry : seen.getAll().entrySet()) {
            if (!(entry.getValue() instanceof Long) || (Long) entry.getValue() <= now) edit.remove(entry.getKey());
            else if (tag.equals(entry.getKey())) return;
            else remaining++;
        }
        // Never evict a still-valid ID and cause the same canceled alert to ring again.
        if (remaining >= MAX_SEEN || !edit.putLong(tag, deadline).commit()) return;

        Intent mute = new Intent(app, NativeSilenceReceiver.class)
                .setData(Uri.parse("gyste-native://incoming/" + id + "/mute")).putExtra(EXTRA, id.toString());
        PendingIntent silence = PendingIntent.getBroadcast(app, 0, mute, PendingIntent.FLAG_IMMUTABLE);
        PendingIntent open = NativeOpenCallActivity.intent(app, id, recipient);
        Notification.Builder builder = new Notification.Builder(app, CHANNEL)
                .setSmallIcon(R.drawable.ic_call)
                .setCategory(Notification.CATEGORY_CALL)
                .setShowWhen(false)
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .setOnlyAlertOnce(true)
                .setDeleteIntent(silence)
                .setContentIntent(open)
                .setContentTitle("GYSTE · Llamada entrante")
                .setContentText(alert.video() ? "Videollamada entrante" : "Llamada de voz entrante");
        NativeCallRuntime.CallActions actions = null;
        if (provider != null) {
            try { actions = provider.forVerifiedInvitation(id); }
            catch (RuntimeException unavailable) { /* allow local silence, never fake an action */ }
        }
        boolean usable = actions != null && actions.accept() != null && actions.decline() != null
                && app.getPackageName().equals(actions.accept().getCreatorPackage())
                && app.getPackageName().equals(actions.decline().getCreatorPackage())
                && (Build.VERSION.SDK_INT < 31 || (actions.accept().isImmutable() && actions.decline().isImmutable()));
        if (usable && Build.VERSION.SDK_INT >= 31) {
            Person label = new Person.Builder().setName("GYSTE").setImportant(true).build();
            builder.setStyle(Notification.CallStyle.forIncomingCall(label, actions.decline(), actions.accept()));
        } else if (usable) {
            builder.addAction(new Notification.Action.Builder(R.drawable.ic_call, "Rechazar", actions.decline()).build());
            builder.addAction(new Notification.Action.Builder(R.drawable.ic_call, "Aceptar", actions.accept()).build());
        } else {
            builder.addAction(new Notification.Action.Builder(R.drawable.ic_call, "Abrir llamada", open).build());
            if (BuildConfig.GYSTE_NATIVE_DECLINE_CONFIGURED) {
                PendingIntent decline = NativeOpenCallActivity.declineIntent(app, id, recipient);
                builder.addAction(new Notification.Action.Builder(R.drawable.ic_call, "Rechazar", decline).build());
            } else {
                builder.addAction(new Notification.Action.Builder(R.drawable.ic_call, "Silenciar", silence).build());
            }
        }
        if (Build.VERSION.SDK_INT < 34 || notices.canUseFullScreenIntent()) {
            builder.setFullScreenIntent(NativeIncomingScreen.intent(app, id, recipient, deadline), true);
        }
        long left = AlertWindow.remaining(deadline, System.currentTimeMillis(), Long.MAX_VALUE, 0);
        if (left <= 0) return;
        Notification notification = builder.setTimeoutAfter(left).build();
        notification.flags |= Notification.FLAG_INSISTENT;
        try { notices.notify(tag, NOTICE_ID, notification); }
        catch (SecurityException permissionChanged) { /* revoked after the previous permission check */ }
    }

    private static void setup(Context app, NotificationManager notices) {
        NotificationChannel incoming = new NotificationChannel(CHANNEL, "Llamadas entrantes de GYSTE",
                NotificationManager.IMPORTANCE_HIGH);
        Uri ringtone = new Uri.Builder().scheme(ContentResolver.SCHEME_ANDROID_RESOURCE)
                .authority(app.getPackageName()).appendPath("raw").appendPath("gyste_ring").build();
        incoming.setSound(ringtone, new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build());
        incoming.enableVibration(true);
        incoming.setVibrationPattern(new long[]{0, 320, 180, 320, 180, 520});
        incoming.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
        notices.createNotificationChannel(incoming);
    }

    static boolean isPosted(Context app, UUID id) {
        if (id == null) return false;
        NotificationManager notices = app.getSystemService(NotificationManager.class);
        for (StatusBarNotification notification : notices.getActiveNotifications()) {
            if (notification.getId() == NOTICE_ID && (PREFIX + id).equals(notification.getTag())) return true;
        }
        return false;
    }

    static synchronized void cancel(Context app, UUID id) {
        if (id != null) app.getSystemService(NotificationManager.class).cancel(PREFIX + id, NOTICE_ID);
    }

    static synchronized void clear(Context app) {
        NotificationManager notices = app.getSystemService(NotificationManager.class);
        for (StatusBarNotification notification : notices.getActiveNotifications()) {
            String tag = notification.getTag();
            if (notification.getId() == NOTICE_ID && tag != null && tag.startsWith(PREFIX)) {
                notices.cancel(tag, NOTICE_ID);
            }
        }
    }
    private NativeIncomingAlert() {}
}
