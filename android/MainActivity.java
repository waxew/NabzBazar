package io.github.mahdikgz.cryptomarket;

import android.app.Activity;
import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.WindowInsets;
import android.webkit.WebResourceRequest;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.IOException;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final String APP_HOST = "appassets.androidplatform.net";
    private static final String START_URL = "https://" + APP_HOST + "/index.html";
    private static final ExecutorService MARKET_NETWORK = Executors.newFixedThreadPool(2);
    private static final ExecutorService DOCUMENT_IO = Executors.newSingleThreadExecutor();
    private static final int EXPORT_BACKUP = 81;
    private static final int IMPORT_BACKUP = 82;
    private static final int MAX_BACKUP_BYTES = 750000;
    private boolean choosingBackup;
    private volatile String backupResult = "";
    private WebView webView;

    @Override
    protected void onCreate(Bundle savedState) {
        super.onCreate(savedState);

        FrameLayout root = new FrameLayout(this);
        int background = Color.rgb(16, 20, 19);
        root.setBackgroundColor(background);
        if (Build.VERSION.SDK_INT >= 35) {
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets safeArea = insets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(safeArea.left, safeArea.top, safeArea.right, safeArea.bottom);
                return insets;
            });
        } else {
            getWindow().setStatusBarColor(background);
            getWindow().setNavigationBarColor(background);
        }

        webView = new WebView(this);
        webView.setBackgroundColor(background);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        webView.addJavascriptInterface(new AppBridge(), "NabzAndroid");
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (!isLocal(url)) return null;
                String path = url.getPath();
                try {
                    if ("/index.html".equals(path) || (path != null && path.matches("/assets/[A-Za-z0-9_.-]+"))) {
                        return new WebResourceResponse(mimeType(path), path.endsWith(".woff2") ? null : "UTF-8",
                            getAssets().open("web" + path));
                    }
                } catch (IOException ignored) {
                    // Missing packaged asset.
                }
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                    Collections.emptyMap(), null);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !isLocal(request.getUrl());
            }
        });
        root.addView(webView, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        if (savedState == null || webView.restoreState(savedState) == null) {
            webView.loadUrl(START_URL + (getIntent().getBooleanExtra("showAlerts", false) ? "?alerts=1" : ""));
        }
        PriceAlerts.schedule(this, false);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent.getBooleanExtra("showAlerts", false)) {
            webView.evaluateJavascript("window.openPriceAlerts && window.openPriceAlerts()", null);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.evaluateJavascript("window.updateNativeAlerts && window.updateNativeAlerts()", null);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode == 71) {
            PriceAlerts.schedule(this, true);
            webView.evaluateJavascript("window.updateNativeAlerts && window.updateNativeAlerts()", null);
        }
    }

    private File backupDraft() { return new File(getCacheDir(), "nabz-backup-draft.json"); }

    private void chooseBackup(boolean export, String data) {
        runOnUiThread(() -> {
            if (choosingBackup) return;
            choosingBackup = true;
            try {
                Intent picker = new Intent(export ? Intent.ACTION_CREATE_DOCUMENT : Intent.ACTION_OPEN_DOCUMENT);
                picker.addCategory(Intent.CATEGORY_OPENABLE);
                picker.setType(export ? "application/json" : "*/*");
                if (export) {
                    byte[] bytes = data.getBytes(StandardCharsets.UTF_8);
                    if (bytes.length > MAX_BACKUP_BYTES) throw new IOException("Size");
                    try (OutputStream out = new FileOutputStream(backupDraft())) { out.write(bytes); }
                    picker.putExtra(Intent.EXTRA_TITLE, "nabz-bazaar-" + LocalDate.now() + ".json");
                }
                startActivityForResult(picker, export ? EXPORT_BACKUP : IMPORT_BACKUP);
            } catch (Exception failure) {
                choosingBackup = false;
                if (export) backupDraft().delete();
                publishBackupResult("error", "");
            }
        });
    }

    private void publishBackupResult(String kind, String data) {
        backupResult = "{\"kind\":" + JSONObject.quote(kind) + ",\"data\":" + JSONObject.quote(data) + "}";
        runOnUiThread(() -> { if (!isDestroyed()) webView.evaluateJavascript("window.readNativeBackupResult && window.readNativeBackupResult()", null); });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent result) {
        super.onActivityResult(requestCode, resultCode, result);
        if (requestCode != IMPORT_BACKUP && requestCode != EXPORT_BACKUP) return;
        Uri uri = result == null ? null : result.getData();
        boolean export = requestCode == EXPORT_BACKUP;
        if (resultCode != RESULT_OK || uri == null) {
            choosingBackup = false;
            if (export) backupDraft().delete();
            publishBackupResult("cancel", "");
            return;
        }
        DOCUMENT_IO.submit(() -> {
            try {
                if (export) {
                    try (InputStream in = new FileInputStream(backupDraft()); OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                        copyBackup(in, out);
                    }
                    publishBackupResult("saved", "");
                } else {
                    try (InputStream in = getContentResolver().openInputStream(uri); ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
                        copyBackup(in, bytes);
                        publishBackupResult("import", new String(bytes.toByteArray(), StandardCharsets.UTF_8));
                    }
                }
            } catch (Exception failure) {
                publishBackupResult("error", "");
            } finally {
                if (export) backupDraft().delete();
                runOnUiThread(() -> choosingBackup = false);
            }
        });
    }

    private static void copyBackup(InputStream in, OutputStream out) throws IOException {
        if (in == null || out == null) throw new IOException("Missing document stream");
        byte[] buffer = new byte[8192];
        int total = 0;
        for (int count; (count = in.read(buffer)) != -1;) {
            total += count;
            if (total > MAX_BACKUP_BYTES) throw new IOException("Backup too large");
            out.write(buffer, 0, count);
        }
    }

    public final class AppBridge {
        @JavascriptInterface public void requestMarket(int id, String provider, String type, String symbol, int days) {
            MARKET_NETWORK.submit(() -> {
                String callback;
                try {
                    String url = PriceFeeds.exchangeUrl(provider, type, symbol, days, System.currentTimeMillis() / 1000);
                    String body = PriceFeeds.get(url);
                    callback = "window.completeMarketRequest(" + id + ",true," + JSONObject.quote(body) + ")";
                } catch (Exception failure) {
                    String message = "ارتباط با صرافی برقرار نشد. دوباره امتحان کنید.";
                    callback = "window.completeMarketRequest(" + id + ",false," + JSONObject.quote(message) + ")";
                }
                final String result = callback;
                runOnUiThread(() -> { if (!isDestroyed()) webView.evaluateJavascript(result, null); });
            });
        }

        @JavascriptInterface public String alertState() { return PriceAlerts.rules(MainActivity.this).toString(); }
        @JavascriptInterface public boolean notificationsEnabled() { return PriceAlerts.enabled(MainActivity.this); }
        @JavascriptInterface public boolean addAlert(String rule) { return PriceAlerts.save(MainActivity.this, rule); }
        @JavascriptInterface public void removeAlert(String id) { PriceAlerts.remove(MainActivity.this, id); }
        @JavascriptInterface public boolean checkAlerts() { return PriceAlerts.schedule(MainActivity.this, true); }
        @JavascriptInterface public boolean mergeBackupAlerts(String rules) { return PriceAlerts.mergeBackup(MainActivity.this, rules); }
        @JavascriptInterface public void exportBackup(String data) { chooseBackup(true, data == null ? "" : data); }
        @JavascriptInterface public void importBackup() { chooseBackup(false, ""); }
        @JavascriptInterface public String takeBackupResult() {
            String result = backupResult;
            backupResult = "";
            return result;
        }

        @JavascriptInterface public void enableNotifications() {
            runOnUiThread(() -> {
                if (PriceAlerts.enabled(MainActivity.this)) return;
                android.content.SharedPreferences settings = getPreferences(MODE_PRIVATE);
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
                    && (!settings.getBoolean("askedNotifications", false) || shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS))) {
                    settings.edit().putBoolean("askedNotifications", true).apply();
                    requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, 71);
                } else {
                    startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
                }
            });
        }
    }

    private static boolean isLocal(Uri url) {
        return "https".equals(url.getScheme()) && APP_HOST.equals(url.getHost()) && url.getPort() == -1;
    }

    private static String mimeType(String path) {
        if (path.endsWith(".js")) return "text/javascript";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".woff2")) return "font/woff2";
        return "text/html";
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        webView.saveState(state);
    }

    @Override
    public void onBackPressed() {
        webView.evaluateJavascript("window.closeCryptoPanel ? window.closeCryptoPanel() : false", result -> {
            if (!"true".equals(result)) super.onBackPressed();
        });
    }
}
