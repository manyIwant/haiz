package space.haiz.app.preview;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtSession;

import java.io.File;
import java.io.IOException;
import java.nio.LongBuffer;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Scanner;

/** Shared runner for the Android CPU Execution Provider and JVM comparison. */
public final class Rbt3OrtProbe {
    private static final String[] INPUTS = {"input_ids", "attention_mask", "token_type_ids"};

    private Rbt3OrtProbe() {}

    interface Memory {
        long measureKiB();
    }

    static String run(File model, File fixtures, int threads, int repeats, Memory memory) throws Exception {
        try (Scanner scanner = new Scanner(fixtures);
             OrtSession.SessionOptions options = new OrtSession.SessionOptions()) {
            OrtEnvironment env = OrtEnvironment.getEnvironment();
            options.setIntraOpNumThreads(threads);
            options.setInterOpNumThreads(1);
            options.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT);
            long baseline = memory.measureKiB();
            long start = System.nanoTime();
            try (OrtSession session = env.createSession(model.getAbsolutePath(), options)) {
                double sessionMs = (System.nanoTime() - start) / 1e6;
                long loaded = memory.measureKiB();
                StringBuilder json = new StringBuilder();
                while (scanner.hasNextInt()) {
                    int batch = scanner.nextInt();
                    int width = scanner.nextInt();
                    LinkedHashMap<String, OnnxTensor> feeds = new LinkedHashMap<>();
                    try {
                        for (String name : INPUTS) {
                            long[] values = new long[batch * width];
                            for (int j = 0; j < values.length; j++) values[j] = scanner.nextLong();
                            feeds.put(name, OnnxTensor.createTensor(env, LongBuffer.wrap(values),
                                    new long[]{batch, width}));
                        }
                        double cold = infer(session, feeds);
                        for (int i = 0; i < 5; i++) infer(session, feeds);
                        double[] times = new double[repeats];
                        for (int i = 0; i < repeats; i++) times[i] = infer(session, feeds);
                        Arrays.sort(times);
                        if (json.length() > 0) json.append(',');
                        json.append(String.format(Locale.ROOT,
                                "{\"batch\":%d,\"tokens\":%d,\"firstMs\":%.3f,\"p50Ms\":%.3f,"
                                + "\"p95Ms\":%.3f,\"memoryKiB\":%d}",
                                batch, width, cold, times[times.length / 2],
                                times[(int) Math.ceil(times.length * .95) - 1], memory.measureKiB()));
                    } finally {
                        for (OnnxTensor tensor : feeds.values()) tensor.close();
                    }
                }
                if (json.length() == 0) throw new IOException("No fixture rows");
                return String.format(Locale.ROOT,
                        "{\"threads\":%d,\"runs\":%d,\"sessionMs\":%.3f,\"beforeKiB\":%d,"
                        + "\"afterOpenKiB\":%d,\"windows\":[%s]}",
                        threads, repeats, sessionMs, baseline, loaded, json);
            }
        }
    }

    private static double infer(OrtSession session, LinkedHashMap<String, OnnxTensor> feeds) throws Exception {
        long begin = System.nanoTime();
        try (OrtSession.Result result = session.run(feeds)) {
            double ms = (System.nanoTime() - begin) / 1e6;
            float[][][] fields = (float[][][]) result.get("field_logits")
                    .orElseThrow(() -> new IOException("Missing field logits")).getValue();
            if (!Float.isFinite(fields[0][0][0])) throw new IOException("Non-finite structure output");
            return ms;
        }
    }

    public static void main(String[] args) throws Exception {
        System.out.println(run(new File(args[0]), new File(args[1]),
                Integer.parseInt(args[2]), Integer.parseInt(args[3]), () -> -1));
    }
}
