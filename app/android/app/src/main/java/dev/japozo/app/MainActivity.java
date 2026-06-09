package dev.japozo.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Intent;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestBatteryOptimizationExemption();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            createAlarmChannel();
        }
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
