package com.medifinder.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.location.LocationManager;
import android.provider.Settings;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.webkit.*;
import android.widget.FrameLayout;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import org.json.*;

public class MainActivity extends Activity {
    static final String ORIGIN = "https://appassets.androidplatform.net";
    private WebView web;
    private View statusStrip;
    private ValueCallback<Uri[]> files;
    private boolean askingLocation;
    private boolean returningFromSettings;
    private boolean returningFromPermissionSettings;
    private static MainActivity resumed;
    private AlertDialog alarmDialog;
    private boolean pendingTest;
    private boolean awaitingAlarmSettings;
    private void checkAlarmAccess(boolean test) {
        if (isFinishing() || isDestroyed()) return;
        pendingTest=test;
        if (Build.VERSION.SDK_INT>=33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},3);
            return;
        }
        if (!Alerts.enabled(this) || !Alerts.exact(this)) {
            boolean exact=Alerts.enabled(this);
            new AlertDialog.Builder(this)
                .setTitle(exact ? "Allow Alarms & reminders" : "Allow notifications")
                .setMessage(exact ? "Allow Medi Finder to ring on time even when the app is closed."
                    : "Enable reminder notifications so you can stop the alarm from the lock screen.")
                .setNegativeButton("Cancel", (d,w) -> pendingTest=false)
                .setPositiveButton("Settings", (d,w) -> {
                    awaitingAlarmSettings=true;
                    Intent intent=exact ? new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,Uri.parse("package:"+getPackageName()))
                        : new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,getPackageName());
                    try { startActivity(intent); }
                    catch (ActivityNotFoundException e) { startActivity(new Intent(Settings.ACTION_SETTINGS)); }
                }).show();
            return;
        }
        android.media.AudioManager audio=getSystemService(android.media.AudioManager.class);
        if (audio.getStreamVolume(android.media.AudioManager.STREAM_ALARM)==0) {
            android.widget.Toast.makeText(this,"Alarm volume is muted. Turn up Alarm volume in Sound settings.",
                android.widget.Toast.LENGTH_LONG).show();
        }
        if (pendingTest) {
            pendingTest=false;
            try {
                Alerts.test(this);
                android.widget.Toast.makeText(this,"Test alarm in 10 seconds",android.widget.Toast.LENGTH_SHORT).show();
            } catch (JSONException | SecurityException e) {
                android.widget.Toast.makeText(this,"Could not schedule test alarm",android.widget.Toast.LENGTH_LONG).show();
            }
        }
    }
    static void updateAlarmDialog() {
        MainActivity activity=resumed;
        if (activity==null || activity.isFinishing() || activity.isDestroyed()) return;
        if (!AlarmPlayer.active()) {
            if (activity.alarmDialog!=null) activity.alarmDialog.dismiss();
            activity.alarmDialog=null;
        } else if (activity.alarmDialog==null) {
            activity.alarmDialog=new AlertDialog.Builder(activity)
                .setTitle("Medi Finder alarm")
                .setMessage("Stop the sound, then check Reminders for details.")
                .setCancelable(false)
                .setPositiveButton("Stop", (dialog,which) -> AlarmPlayer.stop(activity)).show();
        }
    }
    private boolean trusted(Uri uri) {
        return "https".equals(uri.getScheme()) && "appassets.androidplatform.net".equals(uri.getAuthority());
    }
    private void showSplashBar(boolean loading) {
        getWindow().setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(0xfff4f7fb));
        web.setBackgroundColor(loading ? 0xff007bff : 0xfff4f7fb);
        int color = loading ? 0xff007bff : 0xfff9fafb;
        statusStrip.setBackgroundColor(color);
        if (Build.VERSION.SDK_INT < 35) getWindow().setStatusBarColor(color);
        View decor = getWindow().getDecorView();
        int flags = decor.getSystemUiVisibility() | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        decor.setSystemUiVisibility(loading ? flags & ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
                : flags | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
    }
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xfff4f7fb);
        statusStrip = new View(this);
        root.addView(statusStrip, FrameLayout.LayoutParams.MATCH_PARENT, 0);
        showSplashBar(true);
        // Size the WebView inside the screen insets so its HTML viewport clears the camera.
        FrameLayout frame = new FrameLayout(this);
        root.addView(frame, FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT);
        frame.addView(web, FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT);
        if (Build.VERSION.SDK_INT >= 35) {
            frame.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() |
                    WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(bars.left,bars.top,bars.right,bars.bottom);
                if (statusStrip.getLayoutParams().height != bars.top) {
                    statusStrip.setLayoutParams(new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, bars.top));
                }
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(root);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setGeolocationEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (trusted(url) || !request.isForMainFrame()) return false;
                if ("https".equals(url.getScheme()) || "geo".equals(url.getScheme()) || "tel".equals(url.getScheme())) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, url)); } catch (ActivityNotFoundException ignored) {}
                }
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (!trusted(url)) return null;
                String path = url.getPath();
                try {
                    if (path == null || path.contains("..") || path.contains("\\")) return reply(404,"{}");
                    if (path.startsWith("/_device/")) {
                        String payload = null;
                        for (String header : request.getRequestHeaders().keySet()) {
                            if ("X-Medi-Finder".equalsIgnoreCase(header)) payload=request.getRequestHeaders().get(header);
                        }
                        if (!"GET".equals(request.getMethod()) || payload == null || payload.length()>20000)
                            return reply(403,"{}");
                        JSONObject data = new JSONObject(Uri.decode(payload));
                        if (path.equals("/_device/splash")) {
                            boolean loading = data.getBoolean("loading");
                            runOnUiThread(() -> showSplashBar(loading));
                            return reply(200,"{}");
                        }
                        if (path.equals("/_device/location")) {
                            boolean allowed = located(), enabled = locationEnabled();
                            if (data.optBoolean("ask") && (!allowed || !enabled))
                                runOnUiThread(MainActivity.this::requestLocationAccess);
                            return reply(200, new JSONObject().put("allowed",allowed).put("enabled",enabled).toString());
                        }
                        if (path.equals("/_device/action")) return reply(200, Alerts.consume(MainActivity.this, data.getString("uid")));
                        if (path.equals("/_device/alert-settings")) {
                            boolean exact = data.optBoolean("exact");
                            runOnUiThread(() -> {
                                Intent settings = exact && Build.VERSION.SDK_INT >= 31
                                    ? new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:"+getPackageName()))
                                    : new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,getPackageName());
                                try { startActivity(settings); }
                                catch (ActivityNotFoundException e) { startActivity(new Intent(Settings.ACTION_SETTINGS)); }
                            });
                            return reply(200,"{}");
                        }
                        boolean test=path.equals("/_device/test-alarm");
                        if (!test && !path.equals("/_device/schedule")) return reply(404,"{}");
                        boolean enabled = test ? Alerts.enabled(MainActivity.this) : Alerts.replace(MainActivity.this, data);
                        if (test || (data.optBoolean("ask") && data.getJSONArray("alerts").length()>0))
                            runOnUiThread(() -> checkAlarmAccess(test));
                        return reply(200, new JSONObject().put("enabled", enabled)
                            .put("exact",Alerts.exact(MainActivity.this)).toString());
                    }
                    String file = path.equals("/") ? "index.html" : path.substring(1);
                    if (request.isForMainFrame() && !file.contains(".")) file = "index.html";
                    String mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(file.substring(file.lastIndexOf('.')+1));
                    if (file.endsWith(".js")) mime="application/javascript";
                    if (file.endsWith(".css")) mime="text/css";
                    if (file.endsWith(".html")) mime="text/html";
                    if (file.endsWith(".ttf")) mime="font/ttf";
                    return new WebResourceResponse(mime==null?"application/octet-stream":mime, null, getAssets().open(file));
                } catch (Exception e) { return reply(404,"{}"); }
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                callback.invoke(origin, trusted(Uri.parse(origin)) && located(), false);
            }
            @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> cb,FileChooserParams params) {
                if (view.getUrl()==null || !trusted(Uri.parse(view.getUrl()))) return false;
                if (files!=null) files.onReceiveValue(null);
                files=cb;
                try { startActivityForResult(params.createIntent(),2); }
                catch (ActivityNotFoundException e) {files=null;cb.onReceiveValue(null);}
                return true;
            }
        });
        web.loadUrl(ORIGIN+"/");
    }
    private boolean located() {
        return checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED;
    }
    private boolean locationEnabled() {
        LocationManager manager = getSystemService(LocationManager.class);
        if (Build.VERSION.SDK_INT >= 28) return manager.isLocationEnabled();
        return manager.isProviderEnabled(LocationManager.GPS_PROVIDER) ||
            manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
    }
    private void requestLocationAccess() {
        if (askingLocation || isFinishing() || isDestroyed()) return;
        if (located()) {
            if (!locationEnabled()) showLocationSettings(false);
            else refreshLocation();
            return;
        }
        SharedPreferences prefs = getPreferences(MODE_PRIVATE);
        if (prefs.getBoolean("requestedLocation",false) &&
                !shouldShowRequestPermissionRationale(Manifest.permission.ACCESS_COARSE_LOCATION)) {
            showLocationSettings(true);
            return;
        }
        askingLocation=true;
        prefs.edit().putBoolean("requestedLocation",true).apply();
        requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION},1);
    }
    private void showLocationSettings(boolean permission) {
        askingLocation=true;
        new AlertDialog.Builder(this)
            .setTitle(permission ? "Allow location access" : "Turn on Location")
            .setMessage(permission ? "Open Permissions → Location and allow access while using Medi Finder to see nearby pharmacies."
                : "Turn on your phone's Location to see the closest pharmacies first. You can also choose an area manually.")
            .setNegativeButton("Not now",null)
            .setPositiveButton("Open settings",(dialog,which) -> {
                Intent intent = permission ? new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:"+getPackageName())) : new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS);
                returningFromSettings=true;
                returningFromPermissionSettings=permission;
                try { startActivity(intent); }
                catch (ActivityNotFoundException e) { startActivity(new Intent(Settings.ACTION_SETTINGS)); }
            })
            .setOnDismissListener(dialog -> askingLocation=false).show();
    }
    private void refreshLocation() {
        web.evaluateJavascript("window.dispatchEvent(new Event('medifinder-location'))",null);
    }
    @Override protected void onResume() {
        super.onResume();
        resumed=this;
        updateAlarmDialog();
        if (awaitingAlarmSettings) {
            awaitingAlarmSettings=false;
            if (Alerts.enabled(this) && Alerts.exact(this)) checkAlarmAccess(pendingTest);
        }
        web.evaluateJavascript("window.dispatchEvent(new Event('medifinder-resume'))",null);
        if (returningFromSettings) {
            returningFromSettings=false;
            refreshLocation();
            if (returningFromPermissionSettings && located() && !locationEnabled()) showLocationSettings(false);
        }
    }
    @Override protected void onPause() {
        if (resumed==this) resumed=null;
        if (alarmDialog!=null) alarmDialog.dismiss();
        alarmDialog=null;
        super.onPause();
    }
    private WebResourceResponse reply(int status,String body) {
        return new WebResourceResponse("application/json","UTF-8",status,status==200?"OK":"Rejected",
            Collections.singletonMap("Cache-Control","no-store"),new ByteArrayInputStream(body.getBytes(StandardCharsets.UTF_8)));
    }
    @Override public void onRequestPermissionsResult(int code,String[] perms,int[] grants) {
        super.onRequestPermissionsResult(code,perms,grants);
        if (code==1) {
            askingLocation=false;
            refreshLocation();
            if (located() && !locationEnabled()) showLocationSettings(false);
        }
        if (code==3) {
            web.evaluateJavascript("window.dispatchEvent(new Event('medifinder-permission'))",null);
            if (grants.length>0 && grants[0]==PackageManager.PERMISSION_GRANTED) checkAlarmAccess(pendingTest);
        }
    }
    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        web.evaluateJavascript("window.dispatchEvent(new Event('medifinder-alert'))",null);
    }
    @Override protected void onActivityResult(int code,int result,Intent data) {
        super.onActivityResult(code,result,data);
        if (code==2 && files!=null) {
            Uri[] uris=WebChromeClient.FileChooserParams.parseResult(result,data);
            if (uris!=null) for(Uri uri:uris) if (!"content".equals(uri.getScheme())) {uris=null;break;}
            files.onReceiveValue(uris); files=null;
        }
    }
    @Override public void onBackPressed() {
        if (web.canGoBack()) web.goBack(); else moveTaskToBack(true);
    }
    @Override protected void onDestroy() {
        web.destroy(); super.onDestroy();
    }
}
