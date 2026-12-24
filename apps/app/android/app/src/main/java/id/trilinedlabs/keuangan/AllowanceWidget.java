package id.trilinedlabs.keuangan;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;
import java.time.LocalDate;
import java.time.ZoneId;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Widget jatah harian. Angkanya dihitung aplikasi (lib/glance.ts) untuk beberapa hari ke depan dan
 * disimpan di sini sebagai teks per tanggal, jadi widget tetap benar saat hari berganti tanpa
 * membuka aplikasi. Tidak ada hitungan uang di kelas ini.
 */
public class AllowanceWidget extends AppWidgetProvider {

    private static final String PREFS = "glance";
    private static final String KEY = "data";
    private static final ZoneId ZONE = ZoneId.of("Asia/Jakarta");

    static void save(Context ctx, String data) {
        SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        p.edit().putString(KEY, data).apply();
        AppWidgetManager m = AppWidgetManager.getInstance(ctx);
        int[] ids = m.getAppWidgetIds(new ComponentName(ctx, AllowanceWidget.class));
        if (ids.length > 0) render(ctx, m, ids);
    }

    @Override
    public void onUpdate(Context ctx, AppWidgetManager m, int[] ids) {
        render(ctx, m, ids);
    }

    private static void render(Context ctx, AppWidgetManager m, int[] ids) {
        JSONObject data;
        try {
            String raw = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "{}");
            data = new JSONObject(raw);
        } catch (JSONException e) {
            data = new JSONObject();
        }
        JSONObject days = data.optJSONObject("days");
        JSONObject today = days == null ? null : days.optJSONObject(LocalDate.now(ZONE).toString());

        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_allowance);
        String name = ctx.getString(R.string.app_name);
        v.setTextViewText(R.id.widget_label, today == null ? name : today.optString("label"));
        v.setTextViewText(
            R.id.widget_value,
            today == null
                ? data.optString("empty", ctx.getString(R.string.widget_empty))
                : today.optString("value")
        );
        v.setTextViewText(R.id.widget_add, data.optString("add", ctx.getString(R.string.widget_add)));
        v.setOnClickPendingIntent(R.id.widget_root, open(ctx, 0, null));
        v.setOnClickPendingIntent(R.id.widget_add, open(ctx, 1, "entry"));
        m.updateAppWidget(ids, v);
        wakeAtMidnight(ctx, ids);
    }

    private static PendingIntent open(Context ctx, int code, String action) {
        Intent i = new Intent(ctx, MainActivity.class);
        i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (action != null) i.putExtra(GlancePlugin.EXTRA_ACTION, action);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getActivity(ctx, code, i, flags);
    }

    /** Hari baru, angka baru. Alarm biasa tanpa izin khusus dan tanpa membangunkan HP. */
    private static void wakeAtMidnight(Context ctx, int[] ids) {
        Intent i = new Intent(ctx, AllowanceWidget.class);
        i.setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE);
        i.putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent p = PendingIntent.getBroadcast(ctx, 0, i, flags);
        long at = LocalDate.now(ZONE).plusDays(1).atStartOfDay(ZONE).toInstant().toEpochMilli();
        AlarmManager alarms = ctx.getSystemService(AlarmManager.class);
        if (alarms != null) alarms.set(AlarmManager.RTC, at + 1000, p);
    }
}
