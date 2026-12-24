package id.trilinedlabs.keuangan;

import android.app.Activity;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONException;

/**
 * Menyimpan dan membuka berkas (cadangan, ekspor, impor) lewat dialog sistem, tanpa izin penyimpanan.
 * Dibutuhkan karena WebView mengabaikan unduhan blob tanpa pesan apa pun, dan pembacaan berkas pilihan
 * lewat WebView pernah memberi isi yang rusak.
 */
@CapacitorPlugin(name = "SaveFile")
public class SaveFilePlugin extends Plugin {

    /** Sejalan dengan batas ukuran cadangan di backup.ts. */
    private static final int MAX_BYTES = 32 * 1024 * 1024;

    @PluginMethod
    public void save(PluginCall call) {
        if (call.getString("data") == null || call.getString("name") == null) {
            call.reject("Data berkas kosong");
            return;
        }
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType(call.getString("type", "application/octet-stream"));
        i.putExtra(Intent.EXTRA_TITLE, call.getString("name"));
        startActivityForResult(call, i, "onLocationChosen");
    }

    /** `saved: false` = pengguna membatalkan dialog. Gagal tulis = reject, berkas setengah jadi dihapus. */
    @ActivityCallback
    private void onLocationChosen(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        Uri uri = result.getResultCode() == Activity.RESULT_OK && data != null ? data.getData() : null;
        if (uri == null) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        execute(() -> {
            try {
                write(uri, Base64.decode(call.getString("data"), Base64.DEFAULT));
                call.resolve(new JSObject().put("saved", true));
            } catch (IOException | RuntimeException e) {
                discard(uri);
                call.reject("Berkas gagal disimpan");
            }
        });
    }

    @PluginMethod
    public void open(PluginCall call) {
        List<String> types = new ArrayList<>();
        try {
            JSArray wanted = call.getArray("types");
            if (wanted != null) types.addAll(wanted.<String>toList());
        } catch (JSONException e) {
            call.reject("Jenis berkas tidak valid");
            return;
        }
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType(types.size() == 1 ? types.get(0) : "*/*");
        if (types.size() > 1) i.putExtra(Intent.EXTRA_MIME_TYPES, types.toArray(new String[0]));
        startActivityForResult(call, i, "onFileChosen");
    }

    /** `cancelled: true` = pengguna membatalkan dialog. Gagal atau terlalu besar = reject. */
    @ActivityCallback
    private void onFileChosen(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        Uri uri = result.getResultCode() == Activity.RESULT_OK && data != null ? data.getData() : null;
        if (uri == null) {
            call.resolve(new JSObject().put("cancelled", true));
            return;
        }
        execute(() -> {
            try {
                String content = Base64.encodeToString(read(uri), Base64.NO_WRAP);
                call.resolve(new JSObject().put("name", displayName(uri)).put("data", content));
            } catch (IOException | RuntimeException e) {
                call.reject("Berkas tidak bisa dibaca");
            }
        });
    }

    private byte[] read(Uri uri) throws IOException {
        try (InputStream in = getContext().getContentResolver().openInputStream(uri)) {
            if (in == null) throw new IOException("Berkas tidak bisa dibuka");
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[64 * 1024];
            for (int n; (n = in.read(buf)) != -1; ) {
                if (out.size() + n > MAX_BYTES) throw new IOException("Berkas terlalu besar");
                out.write(buf, 0, n);
            }
            return out.toByteArray();
        }
    }

    /** Nama asli dipakai untuk mengenali .xlsx/.csv; kosong bila penyedia berkas tidak memberikannya. */
    private String displayName(Uri uri) {
        String[] cols = { OpenableColumns.DISPLAY_NAME };
        try (Cursor c = getContext().getContentResolver().query(uri, cols, null, null, null)) {
            String name = c != null && c.moveToFirst() ? c.getString(0) : null;
            return name == null ? "" : name;
        }
    }

    private void write(Uri uri, byte[] bytes) throws IOException {
        try (OutputStream out = getContext().getContentResolver().openOutputStream(uri, "wt")) {
            if (out == null) throw new IOException("Lokasi tidak bisa ditulis");
            out.write(bytes);
        }
    }

    private void discard(Uri uri) {
        try {
            DocumentsContract.deleteDocument(getContext().getContentResolver(), uri);
        } catch (IOException | RuntimeException ignored) {
            // Penyedia berkas tidak mendukung hapus: pengguna tetap diberi tahu bahwa simpan gagal.
        }
    }
}
