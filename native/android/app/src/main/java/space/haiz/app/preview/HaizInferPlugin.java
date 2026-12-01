package space.haiz.app.preview;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OnnxValue;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtSession;
import android.app.ActivityManager;
import android.content.Context;
import android.os.Build;
import android.os.Debug;
import android.os.PowerManager;
import android.os.Process;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.nio.LongBuffer;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * HAIZ Native 004 · on-device inference with ONNX Runtime (CPU).
 *
 * Runs on one background thread at background priority with at most two intra-op threads, so the
 * WebView's RenderThread and the 90 Hz compositor keep their big cores. Sessions load only from
 * files inside the app's own packs directory (verified by HaizAssets), or from a model shipped inside
 * the APK under public/models/ ("asset:models/…", read-only, round 4), and are released after a
 * minute without use or when the system reports memory pressure. Nothing leaves the phone.
 *
 * Tensors cross the bridge as base64. `reduce: "argmax-last"` returns only the arg-max and max of
 * the last axis (an OCR line is ~120 × 6625 scores: 3 MB, against 1 KB once reduced).
 */
@CapacitorPlugin(name = "HaizInfer")
public class HaizInferPlugin extends Plugin {
    private static final long IDLE_MS = 60_000;
    private final ExecutorService worker = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(() -> { Process.setThreadPriority(Process.THREAD_PRIORITY_BACKGROUND); r.run(); }, "haiz-infer");
        t.setDaemon(true);
        return t;
    });
    private final Map<String, OrtSession> sessions = new HashMap<>();
    private final Map<String, Long> lastUse = new HashMap<>();
    private OrtEnvironment env;
    private int threads = 2;

    private File packsDir() { return new File(getContext().getFilesDir(), "packs"); }

    private double pssMB() {
        Debug.MemoryInfo mi = new Debug.MemoryInfo();
        Debug.getMemoryInfo(mi);
        return mi.getTotalPss() / 1024.0;
    }

    private void sweep() {
        long now = System.currentTimeMillis();
        for (String k : sessions.keySet().toArray(new String[0])) {
            Long t = lastUse.get(k);
            if (t != null && now - t > IDLE_MS) closeSession(k);
        }
    }
    private void closeSession(String key) {
        OrtSession s = sessions.remove(key);
        lastUse.remove(key);
        if (s != null) try { s.close(); } catch (Exception ignored) { }
    }

    private byte[] readAsset(String name) throws java.io.IOException {
        try (java.io.InputStream in = getContext().getAssets().open(name); java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream(1 << 20)) {
            byte[] buf = new byte[1 << 16];
            for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
            return out.toByteArray();
        }
    }

    @PluginMethod
    public void load(PluginCall call) {
        String key = call.getString("key"), path = call.getString("path");
        int th = Math.max(1, Math.min(2, call.getInt("threads", 2)));
        worker.execute(() -> {
            try {
                byte[] bundled = null;
                File f = null;
                if (path != null && path.startsWith("asset:")) {
                    // a model shipped in the APK: only under public/models/, no parent references
                    String rel = path.substring(6);
                    if (!rel.startsWith("models/") || rel.contains("..") || rel.contains("//")) throw new SecurityException("only bundled models under models/ can be loaded");
                    if (!sessions.containsKey(key)) bundled = readAsset("public/" + rel);
                } else {
                    f = new File(path).getCanonicalFile();
                    if (!f.getPath().startsWith(packsDir().getCanonicalPath() + File.separator)) throw new SecurityException("only files inside the packs directory can be loaded");
                    if (!f.isFile()) throw new IllegalStateException("model file missing");
                }
                sweep();
                double before = pssMB();
                long t0 = System.nanoTime();
                OrtSession s = sessions.get(key);
                if (s == null) {
                    if (env == null) env = OrtEnvironment.getEnvironment();
                    OrtSession.SessionOptions o = new OrtSession.SessionOptions();
                    o.setIntraOpNumThreads(th);
                    o.setInterOpNumThreads(1);
                    o.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT);
                    s = bundled != null ? env.createSession(bundled, o) : env.createSession(f.getPath(), o);
                    sessions.put(key, s);
                    threads = th;
                }
                lastUse.put(key, System.currentTimeMillis());
                JSObject r = new JSObject();
                r.put("inputs", new JSArray(s.getInputNames().toArray()));
                r.put("outputs", new JSArray(s.getOutputNames().toArray()));
                r.put("loadMs", (System.nanoTime() - t0) / 1e6);
                r.put("pssBeforeMB", before);
                r.put("pssAfterMB", pssMB());
                call.resolve(r);
            } catch (Throwable e) { call.reject(String.valueOf(e.getMessage())); }
        });
    }

    @PluginMethod
    public void run(PluginCall call) {
        String key = call.getString("key");
        JSONArray ins = call.getArray("inputs");
        String reduce = call.getString("reduce", "");
        worker.execute(() -> {
            Map<String, OnnxTensor> feeds = new HashMap<>();
            try {
                OrtSession s = sessions.get(key);
                if (s == null) throw new IllegalStateException("session not loaded: " + key);
                lastUse.put(key, System.currentTimeMillis());
                long t0 = System.nanoTime();
                for (int i = 0; i < ins.length(); i++) {
                    JSONObject t = ins.getJSONObject(i);
                    JSONArray d = t.getJSONArray("dims");
                    long[] shape = new long[d.length()];
                    for (int k = 0; k < shape.length; k++) shape[k] = d.getLong(k);
                    ByteBuffer bb = ByteBuffer.wrap(Base64.decode(t.getString("b64"), Base64.NO_WRAP)).order(ByteOrder.LITTLE_ENDIAN);
                    OnnxTensor x = "int64".equals(t.getString("type"))
                        ? OnnxTensor.createTensor(env, bb.asLongBuffer(), shape)
                        : OnnxTensor.createTensor(env, bb.asFloatBuffer(), shape);
                    feeds.put(t.getString("name"), x);
                }
                JSArray outs = new JSArray();
                try (OrtSession.Result res = s.run(feeds)) {
                    for (Map.Entry<String, OnnxValue> e : res) {
                        if (!(e.getValue() instanceof OnnxTensor)) continue;
                        OnnxTensor ot = (OnnxTensor) e.getValue();
                        long[] shape = ot.getInfo().getShape();
                        FloatBuffer fb = ot.getFloatBuffer();
                        JSObject o = new JSObject();
                        o.put("name", e.getKey());
                        if ("argmax-last".equals(reduce) && shape.length >= 2) {
                            int C = (int) shape[shape.length - 1], n = fb.remaining() / C;
                            ByteBuffer idx = ByteBuffer.allocate(n * 4).order(ByteOrder.LITTLE_ENDIAN), val = ByteBuffer.allocate(n * 4).order(ByteOrder.LITTLE_ENDIAN);
                            for (int r = 0; r < n; r++) {
                                int best = 0; float bv = -Float.MAX_VALUE;
                                for (int c = 0; c < C; c++) { float v = fb.get(r * C + c); if (v > bv) { bv = v; best = c; } }
                                idx.putInt(best); val.putFloat(bv);
                            }
                            JSArray dims = new JSArray();
                            for (int k = 0; k < shape.length - 1; k++) dims.put(shape[k]);
                            o.put("dims", dims);
                            o.put("argmax", Base64.encodeToString(idx.array(), Base64.NO_WRAP));
                            o.put("b64", Base64.encodeToString(val.array(), Base64.NO_WRAP));
                        } else {
                            ByteBuffer out = ByteBuffer.allocate(fb.remaining() * 4).order(ByteOrder.LITTLE_ENDIAN);
                            out.asFloatBuffer().put(fb);
                            JSArray dims = new JSArray();
                            for (long v : shape) dims.put(v);
                            o.put("dims", dims);
                            o.put("b64", Base64.encodeToString(out.array(), Base64.NO_WRAP));
                        }
                        outs.put(o);
                    }
                }
                JSObject r = new JSObject();
                r.put("outputs", outs);
                r.put("ms", (System.nanoTime() - t0) / 1e6);
                call.resolve(r);
            } catch (Throwable e) {
                call.reject(String.valueOf(e.getMessage()));
            } finally {
                for (OnnxTensor x : feeds.values()) x.close();
            }
        });
    }

    @PluginMethod
    public void release(PluginCall call) {
        String key = call.getString("key");
        worker.execute(() -> { closeSession(key); call.resolve(); });
    }

    @PluginMethod
    public void info(PluginCall call) {
        worker.execute(() -> { try {
            sweep();
            ActivityManager am = (ActivityManager) getContext().getSystemService(Context.ACTIVITY_SERVICE);
            ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
            am.getMemoryInfo(mi);
            JSObject r = new JSObject();
            r.put("ortVersion", "1.24.3");
            r.put("sessions", new JSArray(sessions.keySet().toArray()));
            r.put("threads", threads);
            r.put("pssMB", pssMB());
            r.put("availMB", mi.availMem / 1048576.0);
            r.put("lowMemory", mi.lowMemory);
            int thermal = -1;
            if (Build.VERSION.SDK_INT >= 29) thermal = ((PowerManager) getContext().getSystemService(Context.POWER_SERVICE)).getCurrentThermalStatus();
            r.put("thermal", thermal);
            call.resolve(r);
        } catch (Throwable e) { call.reject(String.valueOf(e.getMessage())); } });
    }

    /** the system is short of memory: drop every model, they reload on next use */
    public void trim() { worker.execute(() -> { for (String k : sessions.keySet().toArray(new String[0])) closeSession(k); }); }

    @Override protected void handleOnDestroy() { trim(); worker.shutdown(); }
}
