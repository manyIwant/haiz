package space.haiz.app.preview;

import static org.junit.Assert.*;
import android.content.Context;
import android.content.pm.PackageManager;
import android.content.pm.ProviderInfo;
import android.net.Uri;
import androidx.core.content.FileProvider;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class HaizUpdateFileProviderTest {
    @Test public void updateUriIsReadableAndRestrictedToUpdateCache() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        String authority = context.getPackageName() + ".updates";
        ProviderInfo provider = context.getPackageManager().resolveContentProvider(authority, PackageManager.GET_META_DATA);
        assertNotNull(provider);
        assertFalse(provider.exported);
        assertTrue(provider.grantUriPermissions);
        assertNotNull(provider.metaData);
        assertEquals(R.xml.update_paths, provider.metaData.getInt("android.support.FILE_PROVIDER_PATHS"));
        File dir = new File(context.getCacheDir(), "haiz_updates");
        assertTrue(dir.isDirectory() || dir.mkdirs());
        File apk = File.createTempFile("provider-test-", ".apk", dir);
        File outside = File.createTempFile("outside-update-", ".apk", context.getCacheDir());
        try {
            try (FileOutputStream out = new FileOutputStream(apk)) { out.write(42); }
            Uri uri = FileProvider.getUriForFile(context, authority, apk);
            assertEquals("content", uri.getScheme());
            assertEquals(authority, uri.getAuthority());
            try (InputStream in = context.getContentResolver().openInputStream(uri)) {
                assertNotNull(in);
                assertEquals(42, in.read());
            }
            try {
                FileProvider.getUriForFile(context, authority, outside);
                fail("Provider must reject files outside haiz_updates/");
            } catch (IllegalArgumentException expected) { }
        } finally {
            apk.delete();
            outside.delete();
        }
    }
}
