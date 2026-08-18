package dev.japozo.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Intent;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import com.getcapacitor.BridgeActivity;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestBatteryOptimizationExemption();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            createAlarmChannel();
        }
        handleShareIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleShareIntent(intent);
    }

    // Texto compartido desde otra app (Google Maps → Compartir → PozApp).
    // Se entrega al JS via window.pozoReceiveShare(texto).
    private void handleShareIntent(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return;
        if (intent.getType() == null || !intent.getType().startsWith("text/")) return;
        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        StringBuilder full = new StringBuilder();
        if (subject != null && !subject.trim().isEmpty()) full.append(subject.trim()).append("\n");
        if (text != null) full.append(text.trim());
        String payload = full.toString().trim();
        if (payload.isEmpty()) return;
        // Evitar reentrega si Android recrea la Activity con el mismo intent
        intent.removeExtra(Intent.EXTRA_TEXT);
        intent.removeExtra(Intent.EXTRA_SUBJECT);
        deliverShareToWeb(payload, 0);
    }

    // En arranque en frío el WebView tarda en cargar app.js: reintenta hasta que
    // window.pozoReceiveShare exista y devuelva 'ok' (máx ~16s).
    private void deliverShareToWeb(final String text, final int attempt) {
        if (attempt > 40) return;
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            try {
                String js = "window.pozoReceiveShare ? window.pozoReceiveShare(" + JSONObject.quote(text) + ") : null";
                bridge.getWebView().evaluateJavascript(js, result -> {
                    if (result == null || "null".equals(result)) deliverShareToWeb(text, attempt + 1);
                });
            } catch (Exception e) {
                deliverShareToWeb(text, attempt + 1);
            }
        }, attempt == 0 ? 600 : 400);
    }

    private void requestBatteryOptimizationExemption() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
            if (pm != null && !pm.isIgnoringBatteryOptimizations(getPackageName())) {
                Intent intent = new Intent(android.provider.Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                intent.setData(Uri.parse("package:" + getPackageName()));
                try { startActivity(intent); } catch (Exception e) {}
            }
        }
    }

    // Canal con USAGE_ALARM para sonar aunque el móvil esté en silencio/vibración
    private void createAlarmChannel() {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm == null) return;

        // Borrar canal antiguo (creado sin USAGE_ALARM) para forzar recreación correcta
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
            nm.deleteNotificationChannel("timer_alarm_v2");
        }

        NotificationChannel channel = new NotificationChannel(
            "timer_alarm_v3",
            "Alarma Timer",
            NotificationManager.IMPORTANCE_HIGH
        );
        channel.setDescription("Alarmas de temporizadores");
        channel.setBypassDnd(true);
        channel.enableVibration(false);

        AudioAttributes audioAttributes = new AudioAttributes.Builder()
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .setUsage(AudioAttributes.USAGE_ALARM)
            .build();

        Uri soundUri = Uri.parse("android.resource://" + getPackageName() + "/raw/alarm");
        channel.setSound(soundUri, audioAttributes);

        nm.createNotificationChannel(channel);
    }
}
