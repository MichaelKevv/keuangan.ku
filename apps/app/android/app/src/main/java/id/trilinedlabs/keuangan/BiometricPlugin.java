package id.trilinedlabs.keuangan;

import android.content.Context;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.CancellationSignal;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.concurrent.Executor;

/**
 * Sidik jari/wajah sebagai pengganti mengetik PIN aplikasi, lewat dialog sistem (Android 10+). Ini
 * perlindungan layar seperti PIN-nya, bukan enkripsi data.
 */
@CapacitorPlugin(name = "Biometric")
public class BiometricPlugin extends Plugin {

    @PluginMethod
    public void available(PluginCall call) {
        call.resolve(new JSObject().put("available", canUse()));
    }

    private boolean canUse() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false;
        BiometricManager m = getContext().getSystemService(BiometricManager.class);
        if (m == null) return false;
        int r = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
            ? m.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK)
            : m.canAuthenticate();
        return r == BiometricManager.BIOMETRIC_SUCCESS;
    }

    /** `ok: false` = dibatalkan atau ditolak sistem; pengguna memakai PIN. */
    @PluginMethod
    public void verify(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || !canUse()) {
            call.reject("unavailable");
            return;
        }
        getActivity().runOnUiThread(() -> {
            Context ctx = getActivity();
            Executor main = ctx.getMainExecutor();
            BiometricPrompt.Builder b = new BiometricPrompt.Builder(ctx)
                .setTitle(call.getString("title", ""))
                .setNegativeButton(call.getString("cancel", "PIN"), main, (d, w) -> answer(call, false));
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                b.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_WEAK);
            }
            b.build().authenticate(
                new CancellationSignal(),
                main,
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult r) {
                        answer(call, true);
                    }

                    @Override
                    public void onAuthenticationError(int code, CharSequence message) {
                        answer(call, false);
                    }
                }
            );
        });
    }

    private static void answer(PluginCall call, boolean ok) {
        call.resolve(new JSObject().put("ok", ok));
    }
}
