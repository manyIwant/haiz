package space.haiz.app.preview;

import android.content.Context;
import android.os.Build;
import android.os.Debug;
import android.os.PowerManager;
import android.util.Log;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Assume;
import org.junit.Test;
import org.junit.runner.RunWith;

import java.io.File;

@RunWith(AndroidJUnit4.class)
public class Rbt3OrtBenchmarkTest {
    @Test
    public void benchmarkLocalRbt3() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        File model = new File(context.getFilesDir(), "research-rbt3.onnx");
        File fixtures = new File(context.getFilesDir(), "research-rbt3-inputs.txt");
        Assume.assumeTrue("Copy the research model and benchmark fixtures first", model.isFile() && fixtures.isFile());
        int threads = Integer.parseInt(InstrumentationRegistry.getArguments().getString("ortThreads", "1"));
        PowerManager pm = context.getSystemService(PowerManager.class);
        int before = Build.VERSION.SDK_INT >= 29 ? pm.getCurrentThermalStatus() : -1;
        String results = Rbt3OrtProbe.run(model, fixtures, threads, 40, () -> Debug.getPss());
        int after = Build.VERSION.SDK_INT >= 29 ? pm.getCurrentThermalStatus() : -1;
        Log.i("HAIZ-RBT3-BENCH", Build.MODEL + " ARM/ABI=" + Build.SUPPORTED_ABIS[0] + " SDK=" +
                Build.VERSION.SDK_INT + " thermal=" + before + "/" + after + " " + results);
    }
}
