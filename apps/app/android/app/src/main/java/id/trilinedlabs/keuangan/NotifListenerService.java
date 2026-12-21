package id.trilinedlabs.keuangan;

import android.app.Notification;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Menangkap notifikasi bank/e-wallet DI PERANGKAT. Hanya paket pada daftar putih yang disimpan;
 * notifikasi aplikasi lain (WhatsApp, SMS, dll.) langsung dibuang tanpa dibaca. Teks disimpan di
 * SharedPreferences privat aplikasi sampai diambil WebView (drain), lalu dihapus. Tidak ada
 * akses jaringan di kelas ini.
 *
 * Daftar paket HARUS sama dengan KNOWN_SOURCES di packages/core/src/notifparse.ts
 * (dijaga oleh tes paritas notifications.test.ts).
 */
public class NotifListenerService extends NotificationListenerService {

    static final String PREFS = "notif_queue";
    static final String KEY = "items";
    static final int MAX_ITEMS = 200;
    private static final Object LOCK = new Object();

    static final Set<String> ALLOWED = new HashSet<>(Arrays.asList(
        "com.bca",
        "id.co.bca.mybca",
        "id.bmri.livin",
        "com.bankmandiri.mandirionline",
        "id.co.bri.brimo",
        "com.gojek.app",
        "com.gojek.gopay",
        "ovo.id",
        "id.dana",
        "com.shopee.id"
    ));

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null || !ALLOWED.contains(sbn.getPackageName())) return;
        Notification n = sbn.getNotification();
        if (n == null || (n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
        Bundle extras = n.extras;
        if (extras == null) return;
        CharSequence title = extras.getCharSequence(Notification.EXTRA_TITLE);
        CharSequence text = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);
        if (text == null) text = extras.getCharSequence(Notification.EXTRA_TEXT);
        if (text == null) return;
        try {
            JSONObject item = new JSONObject();
            item.put("packageName", sbn.getPackageName());
            item.put("title", title == null ? "" : title.toString());
            item.put("text", text.toString());
            item.put("postedAt", sbn.getPostTime());
            enqueue(this, item);
        } catch (JSONException ignored) {
            // item rusak dibuang
        }
    }

    static void enqueue(Context ctx, JSONObject item) throws JSONException {
        synchronized (LOCK) {
            SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            JSONArray all = new JSONArray(p.getString(KEY, "[]"));
            all.put(item);
            // Batasi antrean: buang yang terlama bila WebView lama tidak mengambil.
            JSONArray kept = new JSONArray();
            for (int i = Math.max(0, all.length() - MAX_ITEMS); i < all.length(); i++) {
                kept.put(all.get(i));
            }
            p.edit().putString(KEY, kept.toString()).apply();
        }
    }

    /** Mengambil seluruh antrean lalu mengosongkannya (atomik terhadap enqueue). */
    static JSONArray drain(Context ctx) throws JSONException {
        synchronized (LOCK) {
            SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            JSONArray all = new JSONArray(p.getString(KEY, "[]"));
            p.edit().remove(KEY).apply();
            return all;
        }
    }
}
