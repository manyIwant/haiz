package space.haiz.app.preview;

import org.junit.Test;
import static org.junit.Assert.assertEquals;

public class HaizNoticeShapeTest {
    @Test public void readsOnlyMetadataForAlignedCurrentBody() {
        assertEquals(15, HaizNoticeShape.signals("星河老师: 明天交手册", "明天交手册", "星河老师", true, 100L, 500L));
        assertEquals(0, HaizNoticeShape.signals("[2条新消息]", "明天交手册", "星河老师", true, 100L, 500L));
        assertEquals(0, HaizNoticeShape.signals("另一人: 明天交手册", "明天交手册", "星河老师", true, 100L, 500L));
    }

    @Test public void distinguishesTimestampAvailabilityFromNotificationPostTime() {
        assertEquals(1, HaizNoticeShape.signals("明天交手册", "明天交手册", null, false, 600L, 500L));
        assertEquals(1, HaizNoticeShape.signals("明天交手册", "明天交手册", null, false, 100L, 99_000_000L));
        assertEquals(9, HaizNoticeShape.signals("明天交手册", "明天交手册", null, false, 100L, 500L));
    }
}
