package com.medifinder.app;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.media.AudioAttributes;
import android.provider.Settings;
import android.os.Bundle;
import android.os.Build;
import java.util.HashSet;
import org.json.*;

public class Alerts extends BroadcastReceiver {
    private static final String CHANNEL="medicine-alarms";
    private static SharedPreferences store(Context c) {return c.getSharedPreferences("medicine",0);}
    static boolean enabled(Context c) {
        NotificationManager nm=c.getSystemService(NotificationManager.class);
        NotificationChannel channel=new NotificationChannel(CHANNEL,"Medicine alarms",NotificationManager.IMPORTANCE_HIGH);
        channel.setSound(Settings.System.DEFAULT_ALARM_ALERT_URI, new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        channel.enableVibration(true);
        channel.setVibrationPattern(new long[]{0,500,250,500,250,500});
        nm.createNotificationChannel(channel);
        return AlarmPlayer.available(c);
    }
    static void test(Context c) throws JSONException {
        schedule(c,new JSONObject().put("key","test").put("at",System.currentTimeMillis()+10000));
    }
    private static Notification.Builder notification(Context c) {
        return new Notification.Builder(c,CHANNEL).setSmallIcon(R.drawable.pulse).setColor(0xff0066ff)
            .setAutoCancel(true).setContentTitle("Medi Finder").setCategory(Notification.CATEGORY_ALARM);
    }
    private static PendingIntent alarm(Context c,String key) {
        Intent i=new Intent(c,Alerts.class).setData(Uri.fromParts("medifinder",key,null));
        return PendingIntent.getBroadcast(c,0,i,PendingIntent.FLAG_IMMUTABLE);
    }
    static boolean exact(Context c) {
        return Build.VERSION.SDK_INT < 31 || c.getSystemService(AlarmManager.class).canScheduleExactAlarms();
    }
    private static void schedule(Context c, JSONObject e) throws JSONException {
        AlarmManager manager=c.getSystemService(AlarmManager.class);
        long at=e.getLong("at");
        PendingIntent intent=alarm(c,e.getString("key"));
        if(exact(c)) {
            try {
                PendingIntent show=PendingIntent.getActivity(c,0,new Intent(c,MainActivity.class)
                    .setAction(Intent.ACTION_MAIN),PendingIntent.FLAG_IMMUTABLE);
                manager.setAlarmClock(new AlarmManager.AlarmClockInfo(at,show),intent);
                return;
            } catch(SecurityException revoked) { /* Fall back if access changed. */ }
        }
        manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,at,intent);
    }
    private static void save(Context c,JSONObject data) {
        store(c).edit().putString("schedule",data.toString()).apply();
    }
    static synchronized boolean replace(Context c,JSONObject data) throws JSONException {
        AlarmManager am=c.getSystemService(AlarmManager.class);
        NotificationManager nm=c.getSystemService(NotificationManager.class);
        boolean allowed=enabled(c);
        JSONArray next=data.getJSONArray("alerts");
        if(next.length()>60) throw new JSONException("Invalid size");
        JSONObject old=new JSONObject(store(c).getString("schedule","{}"));
        JSONArray prev=old.optJSONArray("alerts");
        boolean sameOwner=data.getString("uid").equals(old.optString("uid"));
        HashSet<String> keep=new HashSet<>();
        for(int i=0;i<next.length();i++) keep.add(next.getJSONObject(i).getString("key"));
        JSONArray recent=data.optJSONArray("recent");
        long now=System.currentTimeMillis();
        if(prev!=null) for(int i=0;i<prev.length();i++) {
            JSONObject e=prev.getJSONObject(i);
            String key=e.getString("key");
            if(sameOwner && keep.contains(key)) continue;
            // Android may still be holding an inexact alarm when the app resumes.
            boolean delayed=false;
            if(sameOwner && recent!=null && e.getLong("at")<=now) {
                for(int j=0;j<recent.length();j++) if(key.equals(recent.getString(j))) delayed=true;
            }
            if(delayed) next.put(e);
            else am.cancel(alarm(c,key));
        }
        if(!sameOwner) {
            AlarmPlayer.stop(c);
            am.cancel(alarm(c,"test"));
            nm.cancelAll();
            store(c).edit().remove("responses").remove("response").apply();
        }
        save(c,data);
        for(int i=0;i<next.length();i++) {
            JSONObject e=next.getJSONObject(i);
            schedule(c,e);
        }
        return allowed;
    }
    static synchronized String consume(Context c,String uid) throws JSONException {
        JSONObject data=new JSONObject(store(c).getString("schedule","{}"));
        if(!data.optString("uid").equals(uid)) return "[]";
        String value=store(c).getString("responses","[]");
        store(c).edit().remove("responses").apply();
        return value;
    }
    private static synchronized void respond(Context c,JSONObject response) throws JSONException {
        JSONObject data=new JSONObject(store(c).getString("schedule","{}"));
        if(!response.getString("uid").equals(data.optString("uid"))) return;
        JSONArray queue=new JSONArray(store(c).getString("responses","[]"));
        queue.put(response);
        store(c).edit().putString("responses",queue.toString()).apply();
        if ("Snoozed".equals(response.getString("action"))) {
            JSONObject e=new JSONObject().put("key",response.getString("key"))
                .put("at",response.getLong("recorded")+600000).put("refill",false);
            data.getJSONArray("alerts").put(e);
            save(c,data);
            schedule(c,e);
        }
    }
    private PendingIntent click(Context c,String uid,String key,String action) {
        Intent i=new Intent(c,Response.class).putExtra("uid",uid).putExtra("key",key).putExtra("action",action)
            .setData(Uri.fromParts("medifinder",uid+key+action,null));
        return PendingIntent.getActivity(c,0,i,PendingIntent.FLAG_IMMUTABLE);
    }
    public static class Response extends Activity {
        @Override public void onCreate(Bundle b) {
            super.onCreate(b);
            try {
                Intent input=getIntent();
                AlarmPlayer.stop(this);
                String key=input.getStringExtra("key");
                JSONObject r=new JSONObject().put("uid",input.getStringExtra("uid")).put("key",key)
                    .put("action",input.getStringExtra("action")).put("recorded",System.currentTimeMillis());
                respond(this,r);
                getSystemService(NotificationManager.class).cancel(key,1);
                startActivity(new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP));
            } catch(JSONException ignored) {}
            finish();
        }
    }
    @Override public void onReceive(Context c, Intent input) {
        synchronized(Alerts.class) {
        try {
            if(AlarmPlayer.STOP.equals(input.getAction())) {
                AlarmPlayer.stop(c);
                return;
            }
            if(input.getData()!=null && "test".equals(input.getData().getSchemeSpecificPart())) {
                if(enabled(c)) AlarmPlayer.ring(c,"test",notification(c).setContentText("Test alarm"));
                return;
            }
            JSONObject data=new JSONObject(store(c).getString("schedule","{}"));
            if(!data.has("alerts")) return;
            if(input.getData()==null) {
                JSONArray saved=data.getJSONArray("alerts");
                for(int i=0;i<saved.length();i++) {
                    JSONObject e=saved.getJSONObject(i);
                    if(e.getLong("at")>System.currentTimeMillis()-3600000) schedule(c,e);
                }
                return;
            }
            String key=input.getData().getSchemeSpecificPart(), uid=data.getString("uid");
            JSONArray entries=data.getJSONArray("alerts");
            for(int i=0;i<entries.length();i++){
                JSONObject e=entries.getJSONObject(i);
                if(!key.equals(e.getString("key"))) continue;
                if(e.getLong("at")>System.currentTimeMillis()+1000) return;
                // Retain the pending event if permission is still being granted.
                if(!enabled(c)) return;
                boolean refill=e.optBoolean("refill");
                Notification.Builder n=notification(c).setContentIntent(click(c,uid,key,"open"))
                    .setContentText(refill?"Check your medicine supply.":"Time to take your medicine.");
                if(!refill) {
                    n.addAction(0,"Taken",click(c,uid,key,"Taken"));
                    n.addAction(0,"Snooze 10 min",click(c,uid,key,"Snoozed"));
                    n.addAction(0,"Skip",click(c,uid,key,"Skipped"));
                }
                AlarmPlayer.ring(c,key,n);
                entries.remove(i);
                save(c,data);
                return;
            }
        } catch(JSONException | SecurityException ignored) {}
        }
    }
}
