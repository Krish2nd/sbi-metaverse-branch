package in.krish2nd.sbimetaverse;

import android.app.Activity;
import android.content.Intent;
import android.content.res.AssetFileDescriptor;
import android.content.res.AssetManager;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Native shell for the SBI Metaverse Branch web app (see ANDROID_APK.md §6:
 * wrap first, don't rewrite — src/ stays untouched).
 *
 * The built web app is copied into assets/www and served to the WebView from a
 * virtual https origin (https://appassets.androidplatform.net/assets/www/…)
 * by intercepting requests in the client below. Serving a real https origin
 * (instead of file://) keeps fetch(), WebGL2 texture/model loads, module
 * workers and the draco .wasm decoder working exactly as they do in a browser.
 */
public class MainActivity extends Activity {

    private static final String ASSET_HOST = "appassets.androidplatform.net";
    private static final String ASSET_PREFIX = "/assets/www/";
    private static final String START_URL = "https://" + ASSET_HOST + ASSET_PREFIX + "index.html";

    private WebView webView;
    private PowerManager.WakeLock wakeLock;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        webView = new WebView(this);
        webView.setLayoutParams(new android.widget.FrameLayout.LayoutParams(
                android.widget.FrameLayout.LayoutParams.MATCH_PARENT,
                android.widget.FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(webView);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);      // persists the graphics choice etc.
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);       // everything comes via the asset host
        settings.setAllowContentAccess(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        // WebView runs hardware-accelerated by default on modern Android when
        // the manifest asks for it (android:hardwareAccelerated="true").

        webView.setWebViewClient(new AssetWebViewClient());
        webView.loadUrl(START_URL);

        PowerManager power = (PowerManager) getSystemService(POWER_SERVICE);
        if (power != null) {
            wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "SBIMetaverseBranch:visit");
            wakeLock.setReferenceCounted(false);
        }
        hideSystemBars();
    }

    @Override
    protected void onResume() {
        super.onResume();
        webView.onResume();
        if (wakeLock != null && !wakeLock.isHeld()) {
            wakeLock.acquire();
        }
        hideSystemBars();
    }

    @Override
    protected void onPause() {
        if (wakeLock != null && wakeLock.isHeld()) {
            wakeLock.release();
        }
        webView.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (wakeLock != null && wakeLock.isHeld()) {
            wakeLock.release();
        }
        webView.destroy();
        super.onDestroy();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            hideSystemBars();
        }
    }

    @SuppressWarnings("deprecation")
    private void hideSystemBars() {
        // Native immersive mode (ANDROID_APK.md §1: a different mechanism from
        // the removed browser fullscreen, swipe reveals the bars transiently).
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                controller.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                controller.setSystemBarsBehavior(
                        WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            getWindow().setDecorFitsSystemWindows(false);
            View decor = getWindow().getDecorView();
            decor.setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                            | View.SYSTEM_UI_FLAG_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    // ------------------------------------------------------------------ client

    private final class AssetWebViewClient extends WebViewClient {

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (ASSET_HOST.equals(url.getHost())) {
                return false; // our own bundled app: let the WebView load it
            }
            // Anything else (help links etc.) leaves the app for the browser.
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, url));
            } catch (Exception ignored) {
                // No handler on this device; swallow.
            }
            return true;
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (!ASSET_HOST.equals(url.getHost())) {
                return null; // network request: pass through untouched
            }
            String path = url.getPath();
            if (path == null || !path.startsWith(ASSET_PREFIX)) {
                return notFound();
            }
            String assetPath = "www/" + Uri.decode(path.substring(ASSET_PREFIX.length()));
            if (assetPath.contains("..")) {
                return notFound();
            }
            if (assetPath.equals("www/sw.js")) {
                // The app is already fully bundled/offline inside the APK. Serve
                // an empty worker so the web app's (catch-guarded) registration
                // succeeds as a no-op instead of a service worker intercepting
                // fetches around this asset server.
                WebResourceResponse resp = new WebResourceResponse("text/javascript", "utf-8",
                        new ByteArrayInputStream(new byte[0]));
                Map<String, String> headers = new HashMap<>();
                headers.put("Cache-Control", "no-cache");
                resp.setResponseHeaders(headers);
                return resp;
            }
            if (assetPath.endsWith("/")) {
                assetPath += "index.html";
            }
            return serveAsset(assetPath, request);
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request,
                                    WebResourceError error) {
            super.onReceivedError(view, request, error);
            if (request.isForMainFrame() && ASSET_HOST.equals(request.getUrl().getHost())) {
                String html = "<html><body style=\"background:#0a0e1a;color:#e8eef7;"
                        + "font-family:sans-serif;display:flex;align-items:center;"
                        + "justify-content:center;height:100vh;margin:0;text-align:center\">"
                        + "<div><h2>SBI Metaverse Branch</h2>"
                        + "<p>The branch could not be loaded.</p>"
                        + "<button onclick=\"location.reload()\" style=\"padding:10px 22px;"
                        + "font-size:16px;border-radius:8px;border:0;background:#5b8def;color:#fff\">Retry</button>"
                        + "</div></body></html>";
                view.loadDataWithBaseURL(START_URL, html, "text/html", "utf-8", START_URL);
            }
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            super.onPageStarted(view, url, favicon);
        }
    }

    // ------------------------------------------------------------------ assets

    private WebResourceResponse serveAsset(String assetPath, WebResourceRequest request) {
        AssetManager assets = getAssets();
        String mime = mimeTypeFor(assetPath);

        // Range support (audio elements ask for it): serve a slice when the
        // asset is stored uncompressed enough for openFd, else fall back to 200.
        String range = header(request, "Range");
        if (range != null && range.startsWith("bytes=")) {
            try {
                long[] bounds = parseRange(range.substring("bytes=".length()));
                if (bounds != null) {
                    AssetFileDescriptor fd = assets.openFd(assetPath);
                    try {
                        long length = fd.getLength();
                        long start = bounds[0];
                        long end = bounds[1];
                        if (start < 0 && end >= 0) {          // suffix range: last N bytes
                            start = Math.max(0, length - end);
                            end = length - 1;
                        } else {
                            start = Math.max(0, start);
                            end = end < 0 ? length - 1 : Math.min(end, length - 1);
                        }
                        if (length <= 0 || start >= length || end < start) {
                            return emptyRangeNotSatisfiable(length);
                        }
                        // Read the slice fully before closing the descriptor:
                        // a stream tied to a closed fd would be unreadable.
                        byte[] slice;
                        try (InputStream in = fd.createInputStream()) {
                            slice = readSlice(in, start, end - start + 1);
                        }
                        WebResourceResponse resp = new WebResourceResponse(mime, "utf-8",
                                new ByteArrayInputStream(slice));
                        resp.setStatusCodeAndReasonPhrase(206, "Partial Content");
                        Map<String, String> headers = new HashMap<>();
                        headers.put("Content-Range", "bytes " + start + "-" + end + "/" + length);
                        headers.put("Accept-Ranges", "bytes");
                        headers.put("Content-Length", String.valueOf(slice.length));
                        headers.put("Cache-Control", "no-cache");
                        resp.setResponseHeaders(headers);
                        return resp;
                    } finally {
                        try {
                            fd.close();
                        } catch (IOException ignored) {
                            // already closed / broken fd: nothing to do
                        }
                    }
                }
            } catch (IOException ignored) {
                // Compressed asset (openFd unsupported): fall through to a full 200.
            }
        }

        try {
            InputStream in = assets.open(assetPath);
            WebResourceResponse resp = new WebResourceResponse(mime, "utf-8", in);
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-cache");
            headers.put("Accept-Ranges", "bytes");
            resp.setResponseHeaders(headers);
            return resp;
        } catch (IOException e) {
            // Extension-less paths (none expected in this single-page app) get index.html;
            // a missing asset with an extension is a plain 404.
            if (extensionOf(assetPath).isEmpty()) {
                return serveIndex();
            }
            return notFound();
        }
    }

    private WebResourceResponse serveIndex() {
        try {
            InputStream in = getAssets().open("www/index.html");
            WebResourceResponse resp = new WebResourceResponse("text/html", "utf-8", in);
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-cache");
            resp.setResponseHeaders(headers);
            return resp;
        } catch (IOException e) {
            return notFound();
        }
    }

    private WebResourceResponse empty(int code, String reason) {
        WebResourceResponse resp = new WebResourceResponse("text/plain", "utf-8",
                new ByteArrayInputStream(new byte[0]));
        resp.setStatusCodeAndReasonPhrase(code, reason);
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-cache");
        resp.setResponseHeaders(headers);
        return resp;
    }

    private WebResourceResponse notFound() {
        return empty(404, "Not Found");
    }

    private WebResourceResponse emptyRangeNotSatisfiable(long length) {
        WebResourceResponse resp = empty(416, "Requested Range Not Satisfiable");
        resp.getResponseHeaders().put("Content-Range", "bytes */" + length);
        return resp;
    }

    /** Skip {@code start} bytes, then read up to {@code count} bytes. */
    private byte[] readSlice(InputStream in, long start, long count) throws IOException {
        long skipped = 0;
        while (skipped < start) {
            long n = in.skip(start - skipped);
            if (n <= 0) {
                if (in.read() == -1) {
                    break;
                }
                n = 1;
            }
            skipped += n;
        }
        java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        long remaining = count;
        int read;
        while (remaining > 0
                && (read = in.read(buffer, 0, (int) Math.min(buffer.length, remaining))) != -1) {
            out.write(buffer, 0, read);
            remaining -= read;
        }
        return out.toByteArray();
    }

    private String header(WebResourceRequest request, String name) {
        Map<String, String> headers = request.getRequestHeaders();
        if (headers == null) {
            return null;
        }
        String value = headers.get(name);
        if (value == null) {
            value = headers.get(name.toLowerCase(Locale.US));
        }
        return value;
    }

    /** Returns {start, end} with -1 for open ends, or null when unparsable/multi-range. */
    private long[] parseRange(String spec) {
        if (spec.contains(",")) {
            return null;
        }
        int dash = spec.indexOf('-');
        if (dash < 0) {
            return null;
        }
        try {
            String left = spec.substring(0, dash).trim();
            String right = spec.substring(dash + 1).trim();
            long start = left.isEmpty() ? -1 : Long.parseLong(left);
            long end = right.isEmpty() ? -1 : Long.parseLong(right);
            return new long[]{start, end};
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private String extensionOf(String path) {
        int slash = path.lastIndexOf('/');
        int dot = path.lastIndexOf('.');
        if (dot < 0 || dot < slash || dot == path.length() - 1) {
            return "";
        }
        return path.substring(dot + 1).toLowerCase(Locale.US);
    }

    private String mimeTypeFor(String assetPath) {
        switch (extensionOf(assetPath)) {
            case "html": return "text/html";
            case "js": case "mjs": return "text/javascript";
            case "css": return "text/css";
            case "json": return "application/json";
            case "wasm": return "application/wasm";
            case "glb": return "model/gltf-binary";
            case "png": return "image/png";
            case "jpg": case "jpeg": return "image/jpeg";
            case "webp": return "image/webp";
            case "gif": return "image/gif";
            case "svg": return "image/svg+xml";
            case "ico": return "image/x-icon";
            case "woff": return "font/woff";
            case "woff2": return "font/woff2";
            case "webmanifest": return "application/manifest+json";
            case "ogg": return "audio/ogg";
            case "mp3": return "audio/mpeg";
            case "wav": return "audio/wav";
            case "mp4": return "video/mp4";
            case "txt": return "text/plain";
            default: return "application/octet-stream";
        }
    }
}
