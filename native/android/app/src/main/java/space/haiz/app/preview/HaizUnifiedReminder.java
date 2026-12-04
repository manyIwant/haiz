package space.haiz.app.preview;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;

/** Explicitly set, inexact offline alarms. The lock screen never receives classroom text. */
public final class HaizUnifiedReminder extends BroadcastReceiver {
    private static final String CHANNEL = "unified-reminders";

    static PendingIntent intent(Context c, String id, boolean create) {
        return PendingIntent.getBroadcast(c, 0,
            new Intent(c, HaizUnifiedReminder.class).setData(Uri.fromParts("haiz-reminder", id, null)),
            PendingIntent.FLAG_IMMUTABLE | (create ? PendingIntent.FLAG_UPDATE_CURRENT : PendingIntent.FLAG_NO_CREATE));
    }

    static void set(Context c, String id, long when) {
        c.getSystemService(AlarmManager.class).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, intent(c, id, true));
    }

    static void clear(Context c, String id) {
        PendingIntent pending = intent(c, id, false);
        if (pending != null) {
            c.getSystemService(AlarmManager.class).cancel(pending);
            pending.cancel();
        }
    }

    @Override public void onReceive(Context c, Intent intent) {
        if (!BuildConfig.UNIFIED_PRODUCT || intent.getData() == null) return;
        String id = intent.getData().getSchemeSpecificPart();
        clear(c, id);
        NotificationManager manager = c.getSystemService(NotificationManager.class);
        if (!manager.areNotificationsEnabled()) return;
        if (Build.VERSION.SDK_INT >= 26) manager.createNotificationChannel(
            new NotificationChannel(CHANNEL, "HAIZ Unified 事项提醒", NotificationManager.IMPORTANCE_DEFAULT));
        Intent open = new Intent(c, MainActivity.class);
        PendingIntent launch = PendingIntent.getActivity(c, 0, open, PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26 ?
            new Notification.Builder(c, CHANNEL) : new Notification.Builder(c);
        manager.notify(id, 1, builder.setSmallIcon(R.mipmap.ic_launcher).setContentTitle("HAIZ 事项提醒")
            .setContentText("打开 HAIZ 查看已确认的事项").setContentIntent(launch)
            .setVisibility(Notification.VISIBILITY_PRIVATE).setAutoCancel(true).build());
    }
}
