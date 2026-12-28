package com.ictbtc.practica;

import android.app.Activity;
import android.content.*;
import android.net.Uri;
import android.os.*;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import org.json.JSONObject;

/** Muestra la app web incluida en el APK, o la versión más nueva descargada desde GitHub. */
public class MainActivity extends Activity {
    static final int SHELL = 1, MAX = 20_000_000;
    static final String ORIGIN = "https://app.ictpractica.invalid/", FEED = "https://raw.githubusercontent.com/shotsqueretaro-dev/practica-ict/main/www/";
    private WebView web; private SharedPreferences pref; private int running, bundled; private volatile boolean checking;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        pref = getSharedPreferences("update", MODE_PRIVATE);
        try (InputStream in = getAssets().open("version.json")) { bundled = new JSONObject(new String(read(in), StandardCharsets.UTF_8)).getInt("version"); } catch (Exception e) { bundled = 1; }
        web = new WebView(this); web.setBackgroundColor(0xFF161C23); web.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setTextZoom(100);
        web.addJavascriptInterface(new Bridge(), "Native");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                if (!r.getUrl().toString().startsWith(ORIGIN)) return null;
                String p = r.getUrl().getPath();
                if (!"/".equals(p)) return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", new HashMap<>(), new ByteArrayInputStream(new byte[0]));
                try { return new WebResourceResponse("text/html", "utf-8", page()); } catch (IOException e) { return null; }
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !r.getUrl().toString().startsWith(ORIGIN); }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { recreate(); return true; }
        });
        setContentView(web); boot();
    }

    private File file(int v) { return new File(getFilesDir(), "app-" + v + ".html"); }
    private synchronized InputStream page() throws IOException {
        return running > bundled ? new FileInputStream(file(running)) : getAssets().open("index.html");
    }

    /** Elige versión. Si una descargada no logra arrancar dos veces, regresa a la del APK. */
    private void boot() {
        int v = pref.getInt("ver", 0), tries = pref.getInt("tries", 0); running = bundled;
        if (v > bundled && file(v).exists()) {
            if (tries >= 2) { pref.edit().putInt("bad", v).putInt("ver", 0).putInt("tries", 0).commit(); file(v).delete(); }
            else { pref.edit().putInt("tries", tries + 1).commit(); running = v; }
        }
        File[] old = getFilesDir().listFiles((d, n) -> n.startsWith("app-") && !n.equals("app-" + pref.getInt("ver", 0) + ".html"));
        if (old != null) for (File f : old) f.delete();
        web.loadUrl(ORIGIN);
    }

    private void tell(String st, String msg) {
        runOnUiThread(() -> { if (!isDestroyed()) web.evaluateJavascript("window.onUpdate&&onUpdate(" + JSONObject.quote(st) + "," + JSONObject.quote(msg) + ")", null); });
    }

    private void check() {
        if (checking) return; checking = true;
        new Thread(() -> {
            try {
                JSONObject j = new JSONObject(new String(get(FEED + "version.json?t=" + System.currentTimeMillis()), StandardCharsets.UTF_8));
                int v = j.getInt("version"); String notes = j.optString("notes", "");
                if (v <= running || v == pref.getInt("bad", 0)) { tell("none", ""); return; }
                if (j.optInt("minShell", 1) > SHELL) { tell("apk", ""); return; }
                if (!(v == pref.getInt("ver", 0) && file(v).exists())) {
                    byte[] d = get(FEED + "index.html?v=" + v);
                    StringBuilder h = new StringBuilder(); for (byte x : MessageDigest.getInstance("SHA-256").digest(d)) h.append(String.format("%02x", x));
                    if (!h.toString().equals(j.getString("sha256"))) { tell("bad", ""); return; }
                    File tmp = new File(getFilesDir(), "tmp"); try (FileOutputStream o = new FileOutputStream(tmp)) { o.write(d); o.getFD().sync(); }
                    if (!tmp.renameTo(file(v))) throw new IOException("rename");
                    pref.edit().putInt("ver", v).putInt("tries", 0).commit();
                }
                tell("ready", notes);
            } catch (FileNotFoundException e) { tell("missing", ""); } catch (Exception e) { tell("offline", ""); } finally { checking = false; }
        }).start();
    }

    private static byte[] get(String u) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(u).openConnection(); c.setConnectTimeout(10000); c.setReadTimeout(20000); c.setUseCaches(false);
        try { int code = c.getResponseCode(); if (code == 404) throw new FileNotFoundException(); if (code != 200) throw new IOException("HTTP " + code); try (InputStream in = c.getInputStream()) { return read(in); } } finally { c.disconnect(); }
    }
    private static byte[] read(InputStream in) throws IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[16384]; int n;
        while ((n = in.read(b)) > 0) { o.write(b, 0, n); if (o.size() > MAX) throw new IOException("too big"); } return o.toByteArray();
    }

    class Bridge {
        @JavascriptInterface public void ready() { pref.edit().putInt("tries", 0).apply(); MainActivity.this.check(); }
        @JavascriptInterface public void check() { MainActivity.this.check(); }
        @JavascriptInterface public void restart() { runOnUiThread(() -> { web.clearCache(true); boot(); }); }
        @JavascriptInterface public boolean saveImage(String b64, String name) {
            if (Build.VERSION.SDK_INT < 29 || !name.matches("[\\w-]{1,60}\\.png")) return false;
            ContentValues v = new ContentValues(); v.put(MediaStore.Images.Media.DISPLAY_NAME, name); v.put(MediaStore.Images.Media.MIME_TYPE, "image/png"); v.put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/Practica ICT");
            Uri u = null;
            try { u = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v); try (OutputStream o = getContentResolver().openOutputStream(u)) { o.write(Base64.decode(b64, Base64.DEFAULT)); } return true; }
            catch (Exception e) { if (u != null) getContentResolver().delete(u, null, null); return false; }
        }
    }

    @Override public void onBackPressed() { web.evaluateJavascript("window.appBack?appBack():false", r -> { if (!"true".equals(r)) finish(); }); }
    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }
}
