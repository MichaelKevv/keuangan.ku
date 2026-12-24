package id.trilinedlabs.keuangan;

import android.content.ComponentName;
import android.content.Intent;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONException;

/** Jembatan WebView <-> antrean notifikasi. Izin diberikan pengguna sendiri di pengaturan sistem. */
@CapacitorPlugin(name = "NotificationCapture")
public class NotificationCapturePlugin extends Plugin {

    @PluginMethod
    public void isEnabled(PluginCall call) {
        boolean enabled = NotificationManagerCompat
            .getEnabledListenerPackages(getContext())
            .contains(getContext().getPackageName());
        JSObject res = new JSObject();
        res.put("enabled", enabled);
        call.resolve(res);
    }

    /** Membuka layar "Akses notifikasi" sistem; pengguna mengaktifkan/mematikan sendiri. */
    @PluginMethod
    public void openSettings(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }

    /** Isi antrean, belum dihapus: bila aplikasi mati sebelum mencatat, notifikasinya tidak hilang. */
    @PluginMethod
    public void pending(PluginCall call) {
        try {
            // Jangan JSArray.from(...): untuk JSONArray hasilnya null dan kuncinya hilang diam-diam.
            JSObject res = new JSObject();
            res.put("items", NotifListenerService.pending(getContext()));
            call.resolve(res);
        } catch (JSONException e) {
            NotifListenerService.clear(getContext());
            call.reject("Antrean notifikasi rusak");
        }
    }

    /** Hapus `count` notifikasi terlama yang sudah dicatat. */
    @PluginMethod
    public void done(PluginCall call) {
        try {
            NotifListenerService.done(getContext(), call.getInt("count", 0));
            call.resolve();
        } catch (JSONException e) {
            call.reject("Antrean notifikasi rusak");
        }
    }
}
