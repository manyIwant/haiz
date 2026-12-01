package space.haiz.app.preview;

import android.content.Context;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * HAIZ Native 004 · serves resource packs to the page under the URLs the page already uses.
 *
 *  - /painting/twin/assets/runtime/** → files/packs/twin3d/** (the 3D campus pack). The bytes are the
 *    exact files the APK used to carry; HaizAssets put them there only after size + sha256 matched.
 *    When the pack is not installed the request gets a 404 and the page shows the painting without
 *    the 3D twin (the app adds twin=off before opening it).
 *  - /painting/lanren/assets/campus-v3/architecture.glb → public/models/architecture.glb, the
 *    byte-identical copy that stays in the APK (the duplicate was dropped at build time).
 * Only https://localhost GET requests are touched; paths are resolved canonically inside the pack.
 */
final class HaizPackServer {
    private static final String TWIN = "/painting/twin/assets/runtime/";
    private static final String ARCH = "/painting/lanren/assets/campus-v3/architecture.glb";
    private static final Map<String, String> MIME = new HashMap<>();
    static {
        MIME.put("glb", "model/gltf-binary"); MIME.put("gltf", "model/gltf+json"); MIME.put("bin", "application/octet-stream");
        MIME.put("png", "image/png"); MIME.put("jpg", "image/jpeg"); MIME.put("jpeg", "image/jpeg"); MIME.put("webp", "image/webp");
        MIME.put("ktx2", "image/ktx2"); MIME.put("json", "application/json");
    }
    private HaizPackServer() { }

    static WebResourceResponse serve(Context ctx, WebResourceRequest req) {
        Uri u = req.getUrl();
        if (!"GET".equalsIgnoreCase(req.getMethod()) || !"localhost".equals(u.getHost())) return null;
        String path = u.getPath();
        if (path == null) return null;
        try {
            if (path.equals(ARCH)) return ok(ctx.getAssets().open("public/models/architecture.glb"), "glb");
            if (!path.startsWith(TWIN)) return null;
            File root = new File(new File(ctx.getFilesDir(), "packs"), "twin3d").getCanonicalFile();
            File f = new File(root, path.substring(TWIN.length())).getCanonicalFile();
            if (!f.getPath().startsWith(root.getPath() + File.separator) || !f.isFile()) return missing();
            return ok(new FileInputStream(f), ext(f.getName()));
        } catch (Exception e) {
            return missing();
        }
    }
    private static String ext(String n) { int i = n.lastIndexOf('.'); return i < 0 ? "" : n.substring(i + 1).toLowerCase(Locale.ROOT); }
    private static WebResourceResponse ok(InputStream in, String ext) {
        String mime = MIME.containsKey(ext) ? MIME.get(ext) : "application/octet-stream";
        Map<String, String> h = new HashMap<>();
        h.put("Access-Control-Allow-Origin", "*");
        h.put("Cache-Control", "no-cache");
        return new WebResourceResponse(mime, mime.startsWith("application/json") ? "utf-8" : null, 200, "OK", h, in);
    }
    private static WebResourceResponse missing() {
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", new HashMap<>(), new java.io.ByteArrayInputStream(new byte[0]));
    }
}
