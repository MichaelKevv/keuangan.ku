package id.trilinedlabs.keuangan;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Plugin lokal harus didaftarkan sebelum super.onCreate (bridge dibuat di sana).
        registerPlugin(SecureTokenPlugin.class);
        registerPlugin(NotificationCapturePlugin.class);
        registerPlugin(SaveFilePlugin.class);
        registerPlugin(GlancePlugin.class);
        registerPlugin(VoicePlugin.class);
        registerPlugin(ReceiptPlugin.class);
        registerPlugin(BiometricPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
