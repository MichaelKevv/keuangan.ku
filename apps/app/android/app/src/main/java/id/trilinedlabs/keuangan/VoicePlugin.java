package id.trilinedlabs.keuangan;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.speech.RecognizerIntent;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;

/** Suara ke teks lewat dialog bawaan HP (biasanya Google); aplikasi ini tidak meminta izin mikrofon. */
@CapacitorPlugin(name = "Voice")
public class VoicePlugin extends Plugin {

    @PluginMethod
    public void listen(PluginCall call) {
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(
            RecognizerIntent.EXTRA_LANGUAGE_MODEL,
            RecognizerIntent.LANGUAGE_MODEL_FREE_FORM
        );
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, call.getString("language", "id-ID"));
        i.putExtra(RecognizerIntent.EXTRA_PROMPT, call.getString("prompt", ""));
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        try {
            startActivityForResult(call, i, "onSpoken");
        } catch (ActivityNotFoundException e) {
            call.reject("unavailable");
        }
    }

    /** `text: null` = dibatalkan atau tidak terdengar apa pun. */
    @ActivityCallback
    private void onSpoken(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        ArrayList<String> texts = result.getResultCode() == Activity.RESULT_OK && data != null
            ? data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
            : null;
        boolean none = texts == null || texts.isEmpty();
        call.resolve(new JSObject().put("text", none ? JSObject.NULL : texts.get(0)));
    }
}
