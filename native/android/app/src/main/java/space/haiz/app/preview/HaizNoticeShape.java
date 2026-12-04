package space.haiz.app.preview;

/** Classify only the currently displayed message. The result never contains identifying text. */
final class HaizNoticeShape {
    private static final long MAX_AGE = 24L * 60 * 60 * 1000;

    private HaizNoticeShape() { }

    static int signals(String shown, String body, String senderName, boolean senderKey,
                       long messageAt, long postedAt) {
        if (shown == null || body == null || body.trim().isEmpty()) return 0;
        String text = body.trim();
        String name = senderName == null ? "" : senderName.trim();
        String displayed = shown.trim();
        boolean attributablySame = displayed.equals(text) || (!name.isEmpty()
            && (displayed.equals(name + ": " + text) || displayed.equals(name + "：" + text)));
        if (!attributablySame) return 0;
        int result = 1;
        if (!name.isEmpty()) result |= 2;
        if (senderKey) result |= 4;
        if (messageAt > 0 && postedAt >= messageAt && postedAt - messageAt <= MAX_AGE) result |= 8;
        return result;
    }
}
