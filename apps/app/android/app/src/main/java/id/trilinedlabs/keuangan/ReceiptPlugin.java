package id.trilinedlabs.keuangan;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.ImageDecoder;
import android.graphics.Matrix;
import android.graphics.Rect;
import android.media.ExifInterface;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;

/**
 * Foto struk dari kamera atau galeri, lalu teksnya dibaca di HP dengan ML Kit. Fotonya tidak dikirim ke
 * mana pun. Kamera dibuka lewat aplikasi kamera HP, jadi tidak perlu izin kamera.
 */
@CapacitorPlugin(name = "Receipt")
public class ReceiptPlugin extends Plugin {

    /** Cukup tajam untuk huruf struk, cukup kecil untuk HP dengan RAM sedikit. */
    private static final int MAX_SIDE = 2000;

    @PluginMethod
    public void scan(PluginCall call) {
        File shot = shotFile();
        shot.delete();
        Uri out = FileProvider.getUriForFile(
            getContext(),
            getContext().getPackageName() + ".fileprovider",
            shot
        );
        Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
        camera.putExtra(MediaStore.EXTRA_OUTPUT, out);
        camera.setClipData(ClipData.newRawUri(null, out));
        camera.addFlags(
            Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION
        );
        Intent gallery = new Intent(Intent.ACTION_GET_CONTENT);
        gallery.addCategory(Intent.CATEGORY_OPENABLE);
        gallery.setType("image/*");
        Intent chooser = Intent.createChooser(gallery, call.getString("title", ""));
        if (camera.resolveActivity(getContext().getPackageManager()) != null) {
            chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[] { camera });
        }
        try {
            startActivityForResult(call, chooser, "onPicked");
        } catch (ActivityNotFoundException e) {
            call.reject("unavailable");
        }
    }

    /** `cancelled: true` = dibatalkan. `unreadable: true` = pembaca teks belum siap; fotonya tetap ada. */
    @ActivityCallback
    private void onPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        File shot = shotFile();
        Intent data = result.getData();
        Uri picked = data == null ? null : data.getData();
        boolean ok = result.getResultCode() == Activity.RESULT_OK;
        if (!ok || (picked == null && shot.length() == 0)) {
            call.resolve(new JSObject().put("cancelled", true));
            return;
        }
        Uri source = picked != null ? picked : Uri.fromFile(shot);
        execute(() -> {
            try {
                Bitmap photo = decode(source);
                ByteArrayOutputStream jpeg = new ByteArrayOutputStream();
                photo.compress(Bitmap.CompressFormat.JPEG, 85, jpeg);
                JSObject r = new JSObject();
                r.put("jpeg", Base64.encodeToString(jpeg.toByteArray(), Base64.NO_WRAP));
                readText(photo, r, call);
            } catch (IOException | RuntimeException e) {
                call.reject("Foto tidak bisa dibaca", e);
            } finally {
                shot.delete();
            }
        });
    }

    private void readText(Bitmap photo, JSObject r, PluginCall call) {
        TextRecognizer reader = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        reader
            .process(InputImage.fromBitmap(photo, 0))
            .addOnSuccessListener(text -> r.put("lines", lines(text)))
            .addOnFailureListener(e -> r.put("unreadable", true))
            .addOnCompleteListener(done -> {
                reader.close();
                call.resolve(r);
            });
    }

    private static JSArray lines(Text text) {
        JSArray out = new JSArray();
        for (Text.TextBlock block : text.getTextBlocks()) {
            for (Text.Line line : block.getLines()) {
                Rect box = line.getBoundingBox();
                if (box == null) continue;
                JSObject o = new JSObject();
                o.put("text", line.getText());
                o.put("left", box.left);
                o.put("right", box.right);
                o.put("top", box.top);
                o.put("bottom", box.bottom);
                o.put("angle", (double) line.getAngle());
                out.put(o);
            }
        }
        return out;
    }

    /** Diperkecil saat dibaca (foto 50 MP tidak muat di memori) dan sudah tegak sesuai EXIF. */
    private Bitmap decode(Uri uri) throws IOException {
        ContentResolver cr = getContext().getContentResolver();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            return ImageDecoder.decodeBitmap(ImageDecoder.createSource(cr, uri), (d, info, s) -> {
                d.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
                int w = info.getSize().getWidth();
                int h = info.getSize().getHeight();
                float k = scale(w, h);
                d.setTargetSize(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
            });
        }
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inJustDecodeBounds = true;
        try (InputStream in = cr.openInputStream(uri)) {
            BitmapFactory.decodeStream(in, null, o);
        }
        o.inJustDecodeBounds = false;
        // Pengecilan kelipatan dua dulu supaya hemat memori, sisanya lewat Matrix di bawah.
        o.inSampleSize = Integer.highestOneBit((int) (1 / scale(o.outWidth, o.outHeight)));
        Bitmap b;
        try (InputStream in = cr.openInputStream(uri)) {
            b = BitmapFactory.decodeStream(in, null, o);
        }
        if (b == null) throw new IOException("Bukan gambar");
        int degrees = rotation(cr, uri);
        float k = scale(b.getWidth(), b.getHeight());
        if (degrees == 0 && k == 1) return b;
        Matrix m = new Matrix();
        m.postScale(k, k);
        m.postRotate(degrees);
        return Bitmap.createBitmap(b, 0, 0, b.getWidth(), b.getHeight(), m, true);
    }

    /**
     * Skala tepat, bukan kelipatan bulat: foto 4080 piksel yang dibagi 3 tinggal 1360, dan huruf struk
     * jadi terlalu kecil untuk dibaca.
     */
    private static float scale(int w, int h) {
        return Math.min(1f, MAX_SIDE / (float) Math.max(w, h));
    }

    private static int rotation(ContentResolver cr, Uri uri) throws IOException {
        try (InputStream in = cr.openInputStream(uri)) {
            if (in == null) return 0;
            int o = new ExifInterface(in).getAttributeInt(ExifInterface.TAG_ORIENTATION, 0);
            if (o == ExifInterface.ORIENTATION_ROTATE_90) return 90;
            if (o == ExifInterface.ORIENTATION_ROTATE_180) return 180;
            return o == ExifInterface.ORIENTATION_ROTATE_270 ? 270 : 0;
        }
    }

    private File shotFile() {
        return new File(getContext().getCacheDir(), "struk.jpg");
    }
}
