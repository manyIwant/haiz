package space.haiz.app.preview;

import android.app.Notification;
import androidx.core.app.NotificationCompat;
import androidx.core.app.Person;
import java.util.List;

/** Reads only the final current MessagingStyle entry for debug aggregate diagnostics. */
final class HaizMessagingShape {
    private HaizMessagingShape() { }

    static final class Observed {
        final int signals;
        final String key;
        Observed(int signals, String key) { this.signals = signals; this.key = key; }
    }

    static Observed inspect(Notification notice, String displayed, long postedAt) {
        try {
            NotificationCompat.MessagingStyle style =
                NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(notice);
            if (style == null) return new Observed(0, null);
            List<NotificationCompat.MessagingStyle.Message> messages = style.getMessages();
            if (messages.isEmpty()) return new Observed(0, null);
            NotificationCompat.MessagingStyle.Message message = messages.get(messages.size() - 1);
            Person sender = message.getPerson();
            CharSequence name = sender == null ? null : sender.getName();
            CharSequence text = message.getText();
            String key = sender == null ? null : sender.getKey();
            int signals = HaizNoticeShape.signals(displayed, text == null ? null : text.toString(),
                name == null ? null : name.toString(), key != null && !key.trim().isEmpty(),
                message.getTimestamp(), postedAt);
            return new Observed(signals, (signals & 4) != 0 ? key : null);
        } catch (RuntimeException invalidExtras) {
            return new Observed(0, null);
        }
    }
}
