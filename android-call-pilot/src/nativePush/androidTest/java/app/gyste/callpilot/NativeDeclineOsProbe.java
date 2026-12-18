package app.gyste.callpilot;

import android.app.Activity;
import android.app.Instrumentation;
import android.app.KeyguardManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.content.Context;
import android.os.Bundle;
import android.os.PowerManager;
import android.os.ParcelFileDescriptor;
import android.os.SystemClock;
import android.service.notification.StatusBarNotification;
import android.view.accessibility.AccessibilityNodeInfo;
import app.gyste.calltransport.IncomingCallReceiver;
import java.time.Clock;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

/** Debug-only OS fixture. No Firebase, remote endpoint or real account. */
public final class NativeDeclineOsProbe extends Instrumentation {
    private static final String TAG_PREFIX = "gyste-native-incoming:";

    @Override public void onCreate(Bundle arguments) {
        super.onCreate(arguments);
        start();
    }

    private static void must(boolean condition, String reason) {
        if (!condition) throw new AssertionError(reason);
    }

    private static StatusBarNotification find(NotificationManager notices, UUID id) {
        for (var n : notices.getActiveNotifications()) {
            if ((TAG_PREFIX + id).equals(n.getTag())) return n;
        }
        return null;
    }

    private static void waitFor(NotificationManager notices, UUID id, boolean present) {
        long end = SystemClock.elapsedRealtime() + 3000;
        while (SystemClock.elapsedRealtime() < end) {
            if ((find(notices, id) != null) == present) return;
            SystemClock.sleep(80);
        }
        throw new AssertionError(present ? "Local alert never appeared" : "Alert remained after verified terminal result");
    }

    private static void verifyRestoredAlertDismissed(Context app, NotificationManager notices,
            UUID surviving, UUID recipient, UUID caller, IncomingCallReceiver.Status terminal) {
        UUID id = UUID.randomUUID(), wrongRecipient = UUID.randomUUID();
        Instant expires = Instant.now().plusSeconds(25);
        NativeIncomingAlert.show(app, new IncomingCallReceiver.Alert(id, false, expires), recipient, null);
        try {
            waitFor(notices, id, true);
            // The alert lives in Android now. Use a fresh receiver (no memory of posting it).
            var row = new java.util.concurrent.atomic.AtomicReference<>(new IncomingCallReceiver.Invitation(
                    id, caller, wrongRecipient, terminal, false, expires));
            AtomicInteger cancelled = new AtomicInteger();
            var receiver = new IncomingCallReceiver((session, exact) -> id.equals(exact) ? row.get() : null,
                    new IncomingCallReceiver.AlertSink() {
                        @Override public void show(IncomingCallReceiver.Alert ignored) {
                            throw new AssertionError("Terminal result must not produce an alert");
                        }
                        @Override public void cancel(UUID exact) {
                            cancelled.incrementAndGet();
                            NativeIncomingAlert.cancel(app, exact);
                        }
                    }, Clock.systemUTC());
            receiver.replaceSession(new IncomingCallReceiver.Session(recipient, () -> "fixture-only"));
            var hint = new NativePushHint(id, recipient).fields();
            must(receiver.receive(hint) == IncomingCallReceiver.Result.IGNORED && cancelled.get() == 0,
                    "mismatched recipient attempted to dismiss a notification");
            waitFor(notices, id, true);
            row.set(new IncomingCallReceiver.Invitation(id, caller, recipient, terminal, false, expires));
            must(receiver.receive(hint) == IncomingCallReceiver.Result.CLOSED && cancelled.get() == 1,
                    "verified " + terminal + " did not dismiss exactly once");
            must(receiver.receive(hint) == IncomingCallReceiver.Result.DUPLICATE && cancelled.get() == 1,
                    "duplicate terminal result must not dismiss again");
            waitFor(notices, id, false);
            waitFor(notices, surviving, true);
        } finally {
            NativeIncomingAlert.cancel(app, id);
        }
    }

    private void verifyLockedButton(Context app, NotificationManager notices, String label, String action)
            throws java.io.IOException {
        PowerManager power = app.getSystemService(PowerManager.class);
        KeyguardManager keyguard = app.getSystemService(KeyguardManager.class);
        must(keyguard.isDeviceSecure(), "requires a disposable emulator PIN");
        must(notices.canUseFullScreenIntent(), "full-screen fixture permission missing");
        var ui = getUiAutomation();
        var sleep = ui.executeShellCommand("input keyevent KEYCODE_SLEEP");
        try (var reply = new ParcelFileDescriptor.AutoCloseInputStream(sleep)) {
            while (reply.read() != -1) { /* wait for input to finish */ }
        }
        long wait = SystemClock.elapsedRealtime() + 5000;
        while ((power.isInteractive() || !keyguard.isDeviceLocked()) && SystemClock.elapsedRealtime() < wait) {
            SystemClock.sleep(80);
        }
        must(!power.isInteractive() && keyguard.isDeviceLocked(), "fixture did not lock and turn off the screen");
        String id = UUID.randomUUID().toString();
        var prefs = app.getSharedPreferences("pilot", Context.MODE_PRIVATE);
        runOnMainSync(() -> {
            prefs.edit().remove("last_action").apply();
            CallAlert.showUntil(app, id, System.currentTimeMillis() + 25_000);
        });
        try {
            wait = SystemClock.elapsedRealtime() + 4000;
            while (!hasLocalNotice(notices, id) && SystemClock.elapsedRealtime() < wait) SystemClock.sleep(80);
            must(hasLocalNotice(notices, id), "no real Android notification for " + label);
            wait = SystemClock.elapsedRealtime() + 10_000;
            boolean clicked = false;
            while (!clicked && SystemClock.elapsedRealtime() < wait) {
                var root = ui.getRootInActiveWindow();
                if (root != null) {
                    var explanation = root.findAccessibilityNodeInfosByText("Simulación local, sin micrófono ni cámara.");
                    if (!explanation.isEmpty() && app.getPackageName().equals(String.valueOf(root.getPackageName()))) {
                        for (var node : root.findAccessibilityNodeInfosByText(label)) {
                            if (node.getText() != null && label.equalsIgnoreCase(node.getText().toString())
                                    && node.isVisibleToUser() && node.isClickable()) {
                                must(power.isInteractive() && keyguard.isDeviceLocked(),
                                        "user control was not shown on the locked display");
                                clicked = node.performAction(AccessibilityNodeInfo.ACTION_CLICK);
                                if (clicked) break;
                            }
                        }
                    }
                }
                if (!clicked) SystemClock.sleep(120);
            }
            must(clicked, "full-screen GYSTE button never became clickable: " + label);
            wait = SystemClock.elapsedRealtime() + 4000;
            while ((hasLocalNotice(notices, id) || !action.equals(prefs.getString("last_action", "")))
                    && SystemClock.elapsedRealtime() < wait) SystemClock.sleep(80);
            must(action.equals(prefs.getString("last_action", "")), "button outcome not recorded: " + label);
            must(!hasLocalNotice(notices, id), "notification remained after locked " + label);
            must(keyguard.isDeviceLocked(), "QA click must not unlock a secure Android device");
        } finally {
            runOnMainSync(() -> CallAlert.stop(app));
        }
    }

    private void verifyLockedNativePresentation(Context app, NotificationManager notices) throws java.io.IOException {
        PowerManager power = app.getSystemService(PowerManager.class);
        KeyguardManager keyguard = app.getSystemService(KeyguardManager.class);
        var ui = getUiAutomation();
        var sleep = ui.executeShellCommand("input keyevent KEYCODE_SLEEP");
        try (var reply = new ParcelFileDescriptor.AutoCloseInputStream(sleep)) {
            while (reply.read() != -1) { /* wait for input to finish */ }
        }
        long wait = SystemClock.elapsedRealtime() + 5000;
        while ((power.isInteractive() || !keyguard.isDeviceLocked()) && SystemClock.elapsedRealtime() < wait) {
            SystemClock.sleep(80);
        }
        must(!power.isInteractive() && keyguard.isDeviceLocked(), "fixture did not lock for native presentation");
        UUID id = UUID.randomUUID(), recipient = UUID.randomUUID();
        try {
            NativeIncomingAlert.show(app, new IncomingCallReceiver.Alert(id, false, Instant.now().plusSeconds(24)),
                    recipient, null);
            waitFor(notices, id, true);
            must(find(notices, id).getNotification().fullScreenIntent != null, "native notification lacks full-screen route");
            wait = SystemClock.elapsedRealtime() + 10_000;
            boolean clicked = false;
            while (!clicked && SystemClock.elapsedRealtime() < wait) {
                var root = ui.getRootInActiveWindow();
                if (root != null && app.getPackageName().equals(String.valueOf(root.getPackageName()))
                        && !root.findAccessibilityNodeInfosByText("La llamada no se abre hasta que tú lo decidas.").isEmpty()) {
                    must(power.isInteractive() && keyguard.isDeviceLocked(), "native presentation did not stay securely locked");
                    must(!root.findAccessibilityNodeInfosByText("Abrir llamada").isEmpty(), "explicit open action absent");
                    for (var node : root.findAccessibilityNodeInfosByText("Silenciar")) {
                        if (node.getText() != null && "Silenciar".equalsIgnoreCase(node.getText().toString())
                                && node.isVisibleToUser() && node.isClickable() && node.isEnabled()) {
                            clicked = node.performAction(AccessibilityNodeInfo.ACTION_CLICK);
                            if (clicked) break;
                        }
                    }
                }
                if (!clicked) SystemClock.sleep(120);
            }
            must(clicked, "native lock screen did not show a usable Silenciar action");
            waitFor(notices, id, false);
            must(keyguard.isDeviceLocked(), "silencing must not unlock a secure Android device");
        } finally {
            NativeIncomingAlert.cancel(app, id);
        }
    }

    private static boolean hasLocalNotice(NotificationManager notices, String id) {
        for (var n : notices.getActiveNotifications()) {
            if (n.getId() == 1 && id.equals(n.getTag())) return true;
        }
        return false;
    }

    @Override public void onStart() {
        Bundle report = new Bundle();
        final Context app = getTargetContext();
        final NotificationManager notices = app.getSystemService(NotificationManager.class);
        UUID first = UUID.randomUUID(), other = UUID.randomUUID();
        try {
            must(!BuildConfig.GYSTE_REMOTE_CONFIGURED && !BuildConfig.GYSTE_NATIVE_DECLINE_CONFIGURED,
                    "OS test requires an offline APK with real decline disabled");
            must(!app.getSystemService(PowerManager.class).isInteractive(), "emulator display was not asleep");
            must(notices.areNotificationsEnabled(), "fixture notification permission missing");

            UUID recipient = UUID.randomUUID(), caller = UUID.randomUUID();
            Instant expiry = Instant.now().plusSeconds(35);
            NativeIncomingAlert.show(app, new IncomingCallReceiver.Alert(first, false, expiry), recipient, null);
            NativeIncomingAlert.show(app, new IncomingCallReceiver.Alert(other, false, expiry), recipient, null);
            waitFor(notices, first, true);
            waitFor(notices, other, true);
            var active = find(notices, first);
            must((active.getNotification().flags & Notification.FLAG_INSISTENT) != 0, "ring request not repeating");
            must(notices.getNotificationChannel(active.getNotification().getChannelId()).getSound()
                    .toString().endsWith("/raw/gyste_ring"), "expected ringtone URI missing");

            var pending = new IncomingCallReceiver.Invitation(first, caller, recipient,
                    IncomingCallReceiver.Status.PENDING, false, expiry);
            var terminal = new IncomingCallReceiver.Invitation(first, caller, recipient,
                    IncomingCallReceiver.Status.REJECTED, false, expiry);
            AtomicInteger posts = new AtomicInteger();
            boolean failed = NativeCallDecline.run(true, first, recipient, Clock.systemUTC(),
                    () -> true, () -> true, exact -> first.equals(exact) ? pending : null,
                    exact -> { posts.incrementAndGet(); return false; },
                    id -> NativeIncomingAlert.cancel(app, id));
            must(!failed && posts.get() == 1, "negative fixture request was not exercised");
            must(find(notices, first) != null && find(notices, other) != null,
                    "unconfirmed reply silenced a notification");

            AtomicInteger reads = new AtomicInteger();
            boolean confirmed = NativeCallDecline.run(true, first, recipient, Clock.systemUTC(),
                    () -> true, () -> true,
                    exact -> !first.equals(exact) ? null : reads.getAndIncrement() == 0 ? pending : terminal,
                    exact -> first.equals(exact),
                    exact -> NativeIncomingAlert.cancel(app, exact));
            must(confirmed && reads.get() == 2, "server terminal result was not rechecked");
            waitFor(notices, first, false);
            waitFor(notices, other, true);
            verifyRestoredAlertDismissed(app, notices, other, recipient, caller, IncomingCallReceiver.Status.ACCEPTED);
            verifyRestoredAlertDismissed(app, notices, other, recipient, caller, IncomingCallReceiver.Status.CANCELLED);
            NativeIncomingAlert.cancel(app, other);
            verifyLockedButton(app, notices, "Aceptar", CallAlert.ACCEPT);
            SystemClock.sleep(2200); // Some System UI builds rate-limit consecutive full-screen launches.
            verifyLockedButton(app, notices, "Rechazar", CallAlert.DECLINE);
            SystemClock.sleep(3000);
            verifyLockedNativePresentation(app, notices);
            report.putString("stream", "\nGYSTE_NATIVE_DECLINE_OS_PROBE PASS: display asleep; active notifications used r140; "
                    + "synthetic failure preserved both; verified rejection, acceptance and cancellation removed only the target, "
                    + "including a receiver with no previous state. Both local UI buttons were clicked while securely locked "
                    + "and removed their notifications without unlocking. Verified native notification opened "
                    + "its passive locked screen, where Silenciar removed its exact notification without unlocking. "
                    + "No FCM, call media or acoustic verification.\n");
            finish(Activity.RESULT_OK, report);
        } catch (Throwable failure) {
            report.putString("stream", "\nGYSTE_NATIVE_DECLINE_OS_PROBE FAIL: " + failure + "\n");
            finish(Activity.RESULT_CANCELED, report);
        } finally {
            NativeIncomingAlert.cancel(app, first);
            NativeIncomingAlert.cancel(app, other);
        }
    }
}
