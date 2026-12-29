package com.medifinder.app;

import android.Manifest;
import android.app.Activity;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.webkit.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import org.json.*;

public class MainActivity extends Activity {
    static final String ORIGIN = "https://appassets.androidplatform.net";
    private WebView web;
    private ValueCallback<Uri[]> files;
    private GeolocationPermissions.Callback location;
    private String locationOrigin;
    private boolean trusted(Uri uri) {
        return "https".equals(uri.getScheme()) && "appassets.androidplatform.net".equals(uri.getAuthority());
    }
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        setContentView(web);
        if (Build.VERSION.SDK_INT >= 35) {
            web.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() |
                    WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(bars.left,bars.top,bars.right,bars.bottom);
                return WindowInsets.CONSUMED;
            });
        }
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
                        String payload = request.getRequestHeaders().get("X-Medi-Finder");
                        if (payload == null) payload = request.getRequestHeaders().get("x-medi-finder");
                        if (!"GET".equals(request.getMethod()) || payload == null || payload.length()>20000)
                            return reply(403,"{}");
                        JSONObject data = new JSONObject(Uri.decode(payload));
                        if (path.equals("/_device/action")) return reply(200, Alerts.consume(MainActivity.this, data.getString("uid")));
                        if (!path.equals("/_device/schedule")) return reply(404,"{}");
                        boolean enabled = Alerts.replace(MainActivity.this, data);
                        if (!enabled && Build.VERSION.SDK_INT >= 33 && data.optBoolean("ask") && data.getJSONArray("alerts").length()>0)
                            runOnUiThread(() -> requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},3));
                        return reply(200, new JSONObject().put("enabled", enabled).toString());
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
                if (!trusted(Uri.parse(origin))) { callback.invoke(origin,false,false); return; }
                if (located()) {callback.invoke(origin,true,false); return;}
                location=callback; locationOrigin=origin;
                requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION},1);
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
    private WebResourceResponse reply(int status,String body) {
        return new WebResourceResponse("application/json","UTF-8",status,status==200?"OK":"Rejected",
            Collections.singletonMap("Cache-Control","no-store"),new ByteArrayInputStream(body.getBytes(StandardCharsets.UTF_8)));
    }
    @Override public void onRequestPermissionsResult(int code,String[] perms,int[] grants) {
        super.onRequestPermissionsResult(code,perms,grants);
        if (code==1 && location!=null) {location.invoke(locationOrigin,located(),false);location=null;}
        if (code==3) web.evaluateJavascript("window.dispatchEvent(new Event('medifinder-permission'))",null);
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
