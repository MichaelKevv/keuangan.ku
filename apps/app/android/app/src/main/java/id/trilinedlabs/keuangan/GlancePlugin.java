package id.trilinedlabs.keuangan;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Intent;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Penghubung widget layar utama: menerima isi dari aplikasi dan meneruskan tombol yang diketuk. */
@CapacitorPlugin(name = "Glance")
public class GlancePlugin extends Plugin {

    /** Diisi widget pada Intent pembuka, mis. "entry" untuk tombol Catat. */
    static final String EXTRA_ACTION = "glance_action";

    private String pending;

    @Override
    public void load() {
        read(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (read(intent)) notifyListeners("action", new JSObject());
    }

    private synchronized boolean read(Intent intent) {
        if (intent == null) return false;
        // Dibuka lagi dari daftar aplikasi terakhir: Intent lama ikut terbawa, jangan diulang.
        boolean old = (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        String action = intent.getStringExtra(EXTRA_ACTION);
        intent.removeExtra(EXTRA_ACTION);
        if (old || action == null) return false;
        pending = action;
        return true;
    }

    @PluginMethod
    public synchronized void takeAction(PluginCall call) {
        JSObject r = new JSObject();
        r.put("action", pending == null ? JSObject.NULL : pending);
        pending = null;
        call.resolve(r);
    }

    @PluginMethod
    public void update(PluginCall call) {
        String data = call.getString("data");
        if (data == null) {
            call.reject("Data widget kosong");
            return;
        }
        AllowanceWidget.save(getContext(), data);
        call.resolve();
    }

    @PluginMethod
    public void pin(PluginCall call) {
        AppWidgetManager m = AppWidgetManager.getInstance(getContext());
        boolean supported = m.isRequestPinAppWidgetSupported();
        if (supported) {
            m.requestPinAppWidget(new ComponentName(getContext(), AllowanceWidget.class), null, null);
        }
        call.resolve(new JSObject().put("supported", supported));
    }
}
