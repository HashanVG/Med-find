package com.medifinder.app;

import android.app.*;
import android.content.*;
import android.media.*;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.util.Log;

/** Runs independently of the WebView, including when its task is dismissed. */
public final class AlarmPlayer extends Service {
    static final String STOP = "com.medifinder.app.STOP_ALARM";
    private static final String CHANNEL = "ringing-reminders";
    private static final int ID = 42;
    private static volatile String ringing;
    private MediaPlayer player;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private ToneGenerator fallback;
    private PowerManager.WakeLock toneLock;

    static boolean available(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Ringing reminders", NotificationManager.IMPORTANCE_HIGH);
        // The service owns the looping audio. Do not play a second notification tone.
        channel.setSound(null, null);
        channel.enableVibration(true);
        nm.createNotificationChannel(channel);
        return nm.areNotificationsEnabled() && nm.getNotificationChannel(CHANNEL).getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    static boolean active() { return ringing != null; }
    static void stop(Context c) { c.stopService(new Intent(c, AlarmPlayer.class)); }
    static void ring(Context c, String key, Notification.Builder reminder) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (active() || !available(c)) {
            nm.notify(key, 1, reminder.build());
            return;
        }
        PendingIntent stop = PendingIntent.getBroadcast(c, 0,
            new Intent(c, Alerts.class).setAction(STOP), PendingIntent.FLAG_IMMUTABLE);
        Notification original = reminder.build();
        Notification.Builder alarm = new Notification.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.pulse).setColor(0xff0066ff).setCategory(Notification.CATEGORY_ALARM)
            .setOngoing(true).setDeleteIntent(stop).setContentTitle("Medi Finder")
            .setContentText(original.extras.getCharSequence(Notification.EXTRA_TEXT))
            .setContentIntent(PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class)
                .setAction(Intent.ACTION_MAIN), PendingIntent.FLAG_IMMUTABLE))
            .addAction(0, "Stop", stop);
        Notification.Action[] actions = original.actions;
        if (actions != null) for (int i=0; i<Math.min(2,actions.length); i++) alarm.addAction(actions[i]);
        if (Build.VERSION.SDK_INT >= 31) alarm.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        try {
            c.startForegroundService(new Intent(c, AlarmPlayer.class).putExtra("key",key)
                .putExtra("alarm",alarm.build()));
        } catch (IllegalStateException | SecurityException denied) {
            Log.w("MediFinder","Background playback unavailable",denied);
            nm.notify(key,1,original);
        }
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        Notification alarm = intent.getParcelableExtra("alarm");
        startForeground(ID, alarm);
        if (!active()) {
            ringing = intent.getStringExtra("key");
            MainActivity.updateAlarmDialog();
            play(0);
        }
        return START_NOT_STICKY;
    }
    private void play(int attempt) {
        Uri[] tones = { Settings.System.DEFAULT_ALARM_ALERT_URI, Settings.System.DEFAULT_RINGTONE_URI };
        if (attempt >= tones.length) {
            toneLock = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"MediFinder:alarm");
            toneLock.acquire();
            fallback = new ToneGenerator(AudioManager.STREAM_ALARM, 90);
            handler.post(new Runnable() {
                public void run() {
                    fallback.startTone(ToneGenerator.TONE_CDMA_ALERT_CALL_GUARD, 800);
                    handler.postDelayed(this, 1200);
                }
            });
            return;
        }
        player = new MediaPlayer();
        try {
            player.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            player.setWakeMode(this,PowerManager.PARTIAL_WAKE_LOCK);
            player.setLooping(true);
            player.setOnErrorListener((mp,what,extra) -> {
                if (mp == player) { mp.release(); player = null; play(attempt+1); }
                return true;
            });
            player.setDataSource(this,tones[attempt]);
            player.setOnPreparedListener(mp -> { if (mp == player) mp.start(); });
            player.prepareAsync();
        } catch (Exception failure) {
            player.release();
            player = null;
            play(attempt+1);
        }
    }
    @Override public void onDestroy() {
        ringing = null;
        handler.removeCallbacksAndMessages(null);
        if (player != null) { player.release(); player = null; }
        if (fallback != null) fallback.release();
        if (toneLock != null && toneLock.isHeld()) toneLock.release();
        stopForeground(STOP_FOREGROUND_REMOVE);
        MainActivity.updateAlarmDialog();
        super.onDestroy();
    }
    @Override public IBinder onBind(Intent intent) { return null; }
}
