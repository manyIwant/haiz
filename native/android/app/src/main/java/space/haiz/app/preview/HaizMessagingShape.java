package space.haiz.app.preview;

import android.app.Notification;
import androidx.core.app.NotificationCompat;
import androidx.core.app.Person;
import java.util.List;

/** Reads only the final current MessagingStyle entry for debug aggregate diagnostics. */
final class HaizMessagingShape {
    private HaizMessagingShape() { }

    static int inspect(Notification notice, String displayed, long postedAt) {
        try {
            NotificationCompat.MessagingStyle style =
                NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(notice);
            if (style == null) return 0;
            List<NotificationCompat.MessagingStyle.Message> messages = style.getMessages();
            if (messages.isEmpty()) return 0;
            NotificationCompat.MessagingStyle.Message message = messages.get(messages.size() - 1);
            Person sender = message.getPerson();
            CharSequence name = sender == null ? null : sender.getName();
            CharSequence text = message.getText();
            String key = sender == null ? null : sender.getKey();
            return HaizNoticeShape.signals(displayed, text == null ? null : text.toString(),
                name == null ? null : name.toString(), key != null && !key.trim().isEmpty(),
                message.getTimestamp(), postedAt);
        } catch (RuntimeException invalidExtras) {
            return 0;
        }
    }
}
