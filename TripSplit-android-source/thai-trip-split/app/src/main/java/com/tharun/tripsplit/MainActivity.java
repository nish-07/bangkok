package com.tharun.tripsplit;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

public class MainActivity extends Activity {
    private static final int REQ_PICK_FILE = 41;
    private static final int REQ_SMS = 42;

    private WebView web;
    private boolean pageReady = false;
    private String pendingSync = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(Color.parseColor("#0E5E6F"));

        web = new WebView(this);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        web.addJavascriptInterface(new Bridge(), "AndroidBridge");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                pageReady = true;
                if (pendingSync != null) {
                    deliverSync(pendingSync);
                    pendingSync = null;
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if ("file".equals(u.getScheme())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
                return true;
            }
        });
        web.loadUrl("file:///android_asset/index.html");
        handleIncoming(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncoming(intent);
    }

    /** A sync file opened from WhatsApp / Files ("Open with" or "Share to"). */
    private void handleIncoming(Intent intent) {
        if (intent == null) return;
        Uri uri = null;
        String action = intent.getAction();
        if (Intent.ACTION_VIEW.equals(action)) {
            uri = intent.getData();
        } else if (Intent.ACTION_SEND.equals(action)) {
            Object extra = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (extra instanceof Uri) uri = (Uri) extra;
            else {
                String text = intent.getStringExtra(Intent.EXTRA_TEXT);
                if (text != null && text.contains("\"tripsplit\"")) { deliverSync(text); return; }
            }
        }
        if (uri == null) return;
        String text = readUri(uri);
        if (text == null) { toast("Could not open that file"); return; }
        deliverSync(text);
    }

    private void deliverSync(String text) {
        if (!pageReady) { pendingSync = text; return; }
        callJs("window.onSyncFile && window.onSyncFile(" + JSONObject.quote(text) + ")");
    }

    private String readUri(Uri uri) {
        try (InputStream in = getContentResolver().openInputStream(uri)) {
            if (in == null) return null;
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        } catch (Exception e) {
            return null;
        }
    }

    private void callJs(final String js) {
        runOnUiThread(() -> web.evaluateJavascript(js, null));
    }

    private void toast(final String msg) {
        runOnUiThread(() -> Toast.makeText(this, msg, Toast.LENGTH_SHORT).show());
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_PICK_FILE && resultCode == RESULT_OK && data != null && data.getData() != null) {
            String text = readUri(data.getData());
            if (text == null) toast("Could not read that file");
            else deliverSync(text);
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_SMS) {
            boolean ok = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            callJs("window.onSmsPermission && window.onSmsPermission(" + ok + ")");
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        web.evaluateJavascript("(window.onBack && window.onBack()) ? 'y' : 'n'", value -> {
            if (value == null || !value.contains("y")) super.onBackPressed();
        });
    }

    private boolean hasSmsPermission() {
        return Build.VERSION.SDK_INT < 23 || checkSelfPermission(Manifest.permission.READ_SMS) == PackageManager.PERMISSION_GRANTED;
    }

    /** Methods callable from app.js as window.AndroidBridge.*  */
    private class Bridge {
        private File dataFile() { return new File(getFilesDir(), "tripsplit.json"); }

        @JavascriptInterface
        public String load() {
            File f = dataFile();
            if (!f.exists()) return "";
            try (FileInputStream in = new FileInputStream(f)) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                return new String(out.toByteArray(), StandardCharsets.UTF_8);
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public void save(String json) {
            File tmp = new File(getFilesDir(), "tripsplit.json.tmp");
            try (FileOutputStream out = new FileOutputStream(tmp)) {
                out.write(json.getBytes(StandardCharsets.UTF_8));
                out.getFD().sync();
            } catch (Exception e) {
                toast("Save failed: " + e.getMessage());
                return;
            }
            if (!tmp.renameTo(dataFile())) toast("Save failed");
        }

        @JavascriptInterface
        public void shareFile(String fileName, String json) {
            try {
                File dir = new File(getCacheDir(), "sync");
                if (!dir.exists()) dir.mkdirs();
                File f = new File(dir, fileName.replaceAll("[^A-Za-z0-9._-]", "_"));
                try (FileOutputStream out = new FileOutputStream(f)) {
                    out.write(json.getBytes(StandardCharsets.UTF_8));
                }
                final Uri uri = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".files", f);
                final Intent send = new Intent(Intent.ACTION_SEND);
                send.setType("application/json");
                send.putExtra(Intent.EXTRA_STREAM, uri);
                send.putExtra(Intent.EXTRA_SUBJECT, "Trip Split sync file");
                send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                runOnUiThread(() -> startActivity(Intent.createChooser(send, "Send sync file")));
            } catch (Exception e) {
                toast("Could not share: " + e.getMessage());
            }
        }

        @JavascriptInterface
        public void shareText(String text) {
            final Intent send = new Intent(Intent.ACTION_SEND);
            send.setType("text/plain");
            send.putExtra(Intent.EXTRA_TEXT, text);
            runOnUiThread(() -> startActivity(Intent.createChooser(send, "Share summary")));
        }

        @JavascriptInterface
        public void pickFile() {
            final Intent pick = new Intent(Intent.ACTION_GET_CONTENT);
            pick.addCategory(Intent.CATEGORY_OPENABLE);
            pick.setType("*/*");
            runOnUiThread(() -> {
                try {
                    startActivityForResult(Intent.createChooser(pick, "Choose sync file"), REQ_PICK_FILE);
                } catch (Exception e) {
                    toast("No file picker available");
                }
            });
        }

        @JavascriptInterface
        public boolean hasSms() { return hasSmsPermission(); }

        @JavascriptInterface
        public void requestSms() {
            if (Build.VERSION.SDK_INT >= 23) {
                runOnUiThread(() -> requestPermissions(new String[]{Manifest.permission.READ_SMS}, REQ_SMS));
            } else {
                callJs("window.onSmsPermission && window.onSmsPermission(true)");
            }
        }

        /** Inbox messages newer than sinceMs, newest first, as a JSON array string. */
        @JavascriptInterface
        public String readSms(double sinceMs) {
            JSONArray arr = new JSONArray();
            if (!hasSmsPermission()) return arr.toString();
            Uri inbox = Uri.parse("content://sms/inbox");
            String[] cols = {"_id", "address", "body", "date"};
            try (Cursor c = getContentResolver().query(inbox, cols, "date >= ?",
                    new String[]{String.valueOf((long) sinceMs)}, "date DESC")) {
                if (c != null) {
                    int count = 0;
                    while (c.moveToNext() && count < 2000) {
                        JSONObject o = new JSONObject();
                        o.put("id", c.getLong(0));
                        o.put("address", c.getString(1));
                        o.put("body", c.getString(2));
                        o.put("date", c.getLong(3));
                        arr.put(o);
                        count++;
                    }
                }
            } catch (Exception e) {
                toast("Could not read SMS: " + e.getMessage());
            }
            return arr.toString();
        }
    }
}
