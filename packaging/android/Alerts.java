package com.medifinder.app;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.Bundle;
import org.json.*;

public class Alerts extends BroadcastReceiver {
    private static final String CHANNEL="medicine";
    private static SharedPreferences store(Context c) {return c.getSharedPreferences(CHANNEL,0);}
    private static PendingIntent alarm(Context c,String key) {
        Intent i=new Intent(c,Alerts.class).setData(Uri.fromParts("medifinder",key,null));
        return PendingIntent.getBroadcast(c,0,i,PendingIntent.FLAG_IMMUTABLE);
    }
    static synchronized boolean replace(Context c,JSONObject data) throws JSONException {
        AlarmManager am=c.getSystemService(AlarmManager.class);
        NotificationManager nm=c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL,"Medicine reminders",NotificationManager.IMPORTANCE_HIGH));
        JSONArray next=data.getJSONArray("alerts");
        if(next.length()>60) throw new JSONException("Invalid size");
        JSONObject old=new JSONObject(store(c).getString("schedule","{}"));
        JSONArray prev=old.optJSONArray("alerts");
        if(prev!=null) for(int i=0;i<prev.length();i++) am.cancel(alarm(c,prev.getJSONObject(i).getString("key")));
        if(!data.getString("uid").equals(old.optString("uid"))) {
            nm.cancelAll();
            store(c).edit().remove("response").apply();
        }
        store(c).edit().putString("schedule",data.toString()).apply();
        for(int i=0;i<next.length();i++) {
            JSONObject e=next.getJSONObject(i);
            long at=e.getLong("at");
            if(at>System.currentTimeMillis()) am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,at,alarm(c,e.getString("key")));
        }
        return nm.areNotificationsEnabled() && nm.getNotificationChannel(CHANNEL).getImportance()!=NotificationManager.IMPORTANCE_NONE;
    }
    static synchronized String consume(Context c,String uid) throws JSONException {
        String value=store(c).getString("response","{}");
        if(!new JSONObject(value).optString("uid").equals(uid)) return "{}";
        store(c).edit().remove("response").apply();
        return value;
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
                String key=input.getStringExtra("key");
                JSONObject r=new JSONObject().put("uid",input.getStringExtra("uid")).put("key",key)
                    .put("action",input.getStringExtra("action"));
                store(this).edit().putString("response",r.toString()).apply();
                getSystemService(NotificationManager.class).cancel(key,1);
                startActivity(new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP));
            } catch(JSONException ignored) {}
            finish();
        }
    }
    @Override public void onReceive(Context c, Intent input) {
        try {
            JSONObject data=new JSONObject(store(c).getString("schedule","{}"));
            if(!data.has("alerts")) return;
            if(Intent.ACTION_BOOT_COMPLETED.equals(input.getAction())) {replace(c,data);return;}
            if(input.getData()==null) return;
            String key=input.getData().getSchemeSpecificPart(), uid=data.getString("uid");
            JSONArray entries=data.getJSONArray("alerts");
            for(int i=0;i<entries.length();i++){
                JSONObject e=entries.getJSONObject(i);
                if(!key.equals(e.getString("key"))) continue;
                boolean refill=e.optBoolean("refill");
                Notification.Builder n=new Notification.Builder(c,CHANNEL)
                    .setSmallIcon(R.drawable.pulse).setColor(0xff0066ff).setAutoCancel(true)
                    .setContentTitle("Medi Finder").setContentIntent(click(c,uid,key,"open"))
                    .setContentText(refill?"Check your medicine supply.":"Time to take your medicine.");
                if(!refill) {
                    n.addAction(0,"Taken",click(c,uid,key,"Taken"));
                    n.addAction(0,"Snooze 10 min",click(c,uid,key,"Snoozed"));
                    n.addAction(0,"Skip",click(c,uid,key,"Skipped"));
                }
                c.getSystemService(NotificationManager.class).notify(key,1,n.build());
                return;
            }
        } catch(JSONException ignored) {}
    }
}
