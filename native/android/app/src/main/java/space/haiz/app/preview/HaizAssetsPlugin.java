package space.haiz.app.preview;

import android.os.StatFs;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * HAIZ Native 004 · resource packs on disk (files/packs/, private to the app, removed with it).
 *
 * download: resumes a `.part` file with an HTTP Range request, checks the final size and sha256,
 * and only then renames it into place, so a half-written or tampered file is never used. Only
 * https URLs on the manifest's hosts are accepted. Progress is reported at most every 250 ms.
 * Nothing here starts on its own: the page calls it after the student pressed 下载 and saw the size.
 */
@CapacitorPlugin(name = "HaizAssets")
public class HaizAssetsPlugin extends Plugin {
    // GitHub releases, the project site, and jsDelivr (gcore / fastly / cdn: immutable copies of the repo at a
    // pinned commit). Any of them may be slow or blocked on a given network; the sha256 makes them interchangeable.
    private static final String[] HOSTS = { "github.com", "objects.githubusercontent.com", "release-assets.githubusercontent.com", "haiz.space", "cdn.jsdelivr.net", "fastly.jsdelivr.net", "gcore.jsdelivr.net" };
    private final ExecutorService io = Executors.newFixedThreadPool(2);
    private final Map<String, AtomicBoolean> pauses = new ConcurrentHashMap<>();

    private File root() { File d = new File(getContext().getFilesDir(), "packs"); d.mkdirs(); return d; }
    private File resolve(String rel) throws Exception {
        File f = new File(root(), rel).getCanonicalFile();
        if (!f.getPath().startsWith(root().getCanonicalPath() + File.separator)) throw new SecurityException("path outside packs");
        return f;
    }
    private static boolean allowed(URL u) {
        if (!"https".equals(u.getProtocol())) return false;
        for (String h : HOSTS) if (u.getHost().equals(h) || u.getHost().endsWith("." + h)) return true;
        return false;
    }
    private static String sha256(File f) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new FileInputStream(f)) { byte[] b = new byte[1 << 16]; int n; while ((n = in.read(b)) > 0) md.update(b, 0, n); }
        StringBuilder s = new StringBuilder();
        for (byte x : md.digest()) s.append(String.format("%02x", x));
        return s.toString();
    }

    @PluginMethod
    public void download(PluginCall call) {
        String id = call.getString("id"), url = call.getString("url"), path = call.getString("path"), want = call.getString("sha256", "");
        long bytes = call.getLong("bytes", -1L);
        AtomicBoolean pause = new AtomicBoolean(false);
        pauses.put(id, pause);
        io.execute(() -> {
            try {
                File dst = resolve(path), part = new File(dst.getPath() + ".part");
                dst.getParentFile().mkdirs();
                if (dst.isFile() && dst.length() == bytes && sha256(dst).equalsIgnoreCase(want)) { done(call, dst, "verified"); return; }
                StatFs fs = new StatFs(root().getPath());
                if (bytes > 0 && fs.getAvailableBytes() < (bytes - part.length()) + 64L * 1024 * 1024) throw new IllegalStateException("手机存储空间不足");
                URL u = new URL(url);
                int hops = 0;
                HttpURLConnection c;
                while (true) {
                    if (!allowed(u)) throw new SecurityException("不在允许的下载地址内：" + u.getHost());
                    c = (HttpURLConnection) u.openConnection();
                    c.setInstanceFollowRedirects(false);
                    c.setConnectTimeout(15000); c.setReadTimeout(30000);
                    if (part.length() > 0) c.setRequestProperty("Range", "bytes=" + part.length() + "-");
                    int code = c.getResponseCode();
                    if (code / 100 == 3 && hops++ < 5) { u = new URL(u, c.getHeaderField("Location")); c.disconnect(); continue; }
                    if (code == 416) { c.disconnect(); break; } // already complete
                    if (code != 200 && code != 206) throw new IllegalStateException("下载失败 HTTP " + code);
                    boolean append = code == 206;
                    long have = append ? part.length() : 0, last = 0;
                    try (InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(part, append)) {
                        byte[] b = new byte[1 << 16]; int n;
                        while ((n = in.read(b)) > 0) {
                            if (pause.get()) { out.flush(); JSObject r = new JSObject(); r.put("path", dst.getPath()); r.put("state", "paused"); call.resolve(r); return; }
                            out.write(b, 0, n); have += n;
                            if (bytes > 0 && have > bytes) throw new IllegalStateException("文件比清单里大，已停止");
                            long now = System.currentTimeMillis();
                            if (now - last > 250) { last = now; JSObject p = new JSObject(); p.put("id", id); p.put("received", have); p.put("total", bytes); p.put("bps", 0); notifyListeners("progress", p); }
                        }
                    } finally { c.disconnect(); }
                    break;
                }
                if (bytes > 0 && part.length() != bytes) throw new IllegalStateException("下载不完整（" + part.length() + " / " + bytes + "）");
                String got = sha256(part);
                if (!got.equalsIgnoreCase(want)) { part.delete(); throw new SecurityException("sha256 校验不通过，文件已删除"); }
                if (dst.exists()) dst.delete();
                if (!part.renameTo(dst)) throw new IllegalStateException("无法放入资源目录");
                done(call, dst, "verified");
            } catch (Throwable e) {
                call.reject(String.valueOf(e.getMessage()));
            } finally { pauses.remove(id); }
        });
    }
    private void done(PluginCall call, File f, String state) { JSObject r = new JSObject(); r.put("path", f.getPath()); r.put("state", state); call.resolve(r); }

    @PluginMethod public void pause(PluginCall call) { AtomicBoolean p = pauses.get(call.getString("id")); if (p != null) p.set(true); call.resolve(); }

    @PluginMethod
    public void stat(PluginCall call) {
        try {
            File f = resolve(call.getString("path")), part = new File(f.getPath() + ".part");
            JSObject r = new JSObject();
            r.put("exists", f.isFile()); r.put("bytes", f.isFile() ? f.length() : 0); r.put("partial", part.isFile() ? part.length() : 0); r.put("abs", f.getPath());
            call.resolve(r);
        } catch (Throwable e) { call.reject(String.valueOf(e.getMessage())); }
    }

    @PluginMethod
    public void remove(PluginCall call) {
        try {
            File f = resolve(call.getString("path")), part = new File(f.getPath() + ".part");
            long freed = (f.isFile() ? f.length() : 0) + (part.isFile() ? part.length() : 0);
            f.delete(); part.delete();
            JSObject r = new JSObject(); r.put("freed", freed); call.resolve(r);
        } catch (Throwable e) { call.reject(String.valueOf(e.getMessage())); }
    }

    /** a pack update: delete files of that pack that the new manifest no longer lists (unchanged files stay) */
    @PluginMethod
    public void prune(PluginCall call) {
        io.execute(() -> {
            try {
                File dir = resolve(call.getString("dir"));
                java.util.Set<String> keep = new java.util.HashSet<>();
                org.json.JSONArray k = call.getArray("keep");
                for (int i = 0; i < k.length(); i++) keep.add(resolve(call.getString("dir") + "/" + k.getString(i)).getPath());
                long freed = 0;
                java.util.ArrayDeque<File> todo = new java.util.ArrayDeque<>();
                if (dir.isDirectory()) todo.add(dir);
                while (!todo.isEmpty()) {
                    File[] l = todo.pop().listFiles();
                    if (l == null) continue;
                    for (File f : l) {
                        if (f.isDirectory()) { todo.add(f); continue; }
                        String p = f.getPath().endsWith(".part") ? f.getPath().substring(0, f.getPath().length() - 5) : f.getPath();
                        if (!keep.contains(p)) { freed += f.length(); f.delete(); }
                    }
                }
                JSObject r = new JSObject(); r.put("freed", freed); call.resolve(r);
            } catch (Throwable e) { call.reject(String.valueOf(e.getMessage())); }
        });
    }

    private static long size(File d) { long s = 0; File[] l = d.listFiles(); if (l != null) for (File f : l) s += f.isDirectory() ? size(f) : f.length(); return s; }

    @PluginMethod
    public void usage(PluginCall call) {
        io.execute(() -> {
            StatFs fs = new StatFs(root().getPath());
            JSObject r = new JSObject();
            r.put("packsBytes", size(root())); r.put("freeBytes", fs.getAvailableBytes()); r.put("totalBytes", fs.getTotalBytes());
            call.resolve(r);
        });
    }
}
