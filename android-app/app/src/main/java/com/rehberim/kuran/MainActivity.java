package com.rehberim.kuran;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.OutputStream;
import java.util.Locale;

public class MainActivity extends Activity implements TextToSpeech.OnInitListener {

    private WebView webView;
    private TextToSpeech tts;
    private boolean ttsReady = false;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        tts = new TextToSpeech(this, this);

        webView = new WebView(this);
        setContentView(webView);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setAllowFileAccessFromFileURLs(true);
        settings.setAllowUniversalAccessFromFileURLs(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setTextZoom(100);

        webView.setBackgroundColor(Color.parseColor("#FAF6EE"));
        webView.addJavascriptInterface(new AndroidBridge(), "AndroidNative");
        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase(Locale.ROOT) : "";
                if ("file".equals(scheme)) {
                    return false;
                }
                try {
                    Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                    startActivity(intent);
                } catch (Exception ignored) {
                }
                return true;
            }
        });

        webView.loadUrl("file:///android_asset/index.html");
    }

    @Override
    public void onInit(int status) {
        if (status == TextToSpeech.SUCCESS && tts != null) {
            int res = tts.setLanguage(new Locale("tr", "TR"));
            ttsReady = (res != TextToSpeech.LANG_MISSING_DATA && res != TextToSpeech.LANG_NOT_SUPPORTED);
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override
                public void onStart(String utteranceId) {
                }

                @Override
                public void onDone(final String utteranceId) {
                    if (utteranceId != null && utteranceId.contains(":")) {
                        final String[] parts = utteranceId.split(":");
                        runOnUiThread(() -> {
                            if (webView != null && parts.length >= 2) {
                                webView.evaluateJavascript(
                                    "if(window.__onAndroidTtsDone)window.__onAndroidTtsDone('" + parts[0] + "','" + parts[1] + "');",
                                    null
                                );
                            }
                        });
                    }
                }

                @Override
                public void onError(String utteranceId) {
                }
            });
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null) {
            webView.evaluateJavascript(
                "(function(){ return window.__handleAndroidBack ? window.__handleAndroidBack() : false; })()",
                value -> {
                    if (!"true".equals(value)) {
                        MainActivity.super.onBackPressed();
                    }
                }
            );
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (tts != null) {
            try {
                tts.stop();
                tts.shutdown();
            } catch (Exception ignored) {
            }
        }
        if (webView != null) {
            webView.destroy();
        }
        super.onDestroy();
    }

    public class AndroidBridge {

        @JavascriptInterface
        public void speak(String text, String rateStr, String sessionStr, String idxStr) {
            if (!ttsReady || tts == null || text == null) return;
            try {
                float rate = Float.parseFloat(rateStr);
                tts.setSpeechRate(Math.max(0.5f, Math.min(2.0f, rate)));
            } catch (Exception ignored) {
                tts.setSpeechRate(1.0f);
            }
            Bundle params = new Bundle();
            String utteranceId = sessionStr + ":" + idxStr;
            tts.speak(text, TextToSpeech.QUEUE_FLUSH, params, utteranceId);
        }

        @JavascriptInterface
        public void stopSpeak() {
            if (tts != null) {
                try {
                    tts.stop();
                } catch (Exception ignored) {
                }
            }
        }

        @JavascriptInterface
        public void setStatusBarTheme(final boolean isDark) {
            runOnUiThread(() -> {
                try {
                    Window window = getWindow();
                    int color = Color.parseColor(isDark ? "#0B1512" : "#FAF6EE");
                    window.setStatusBarColor(color);
                    window.setNavigationBarColor(color);
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        View decor = window.getDecorView();
                        int flags = decor.getSystemUiVisibility();
                        if (isDark) {
                            flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                        } else {
                            flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                        }
                        decor.setSystemUiVisibility(flags);
                    }
                } catch (Exception ignored) {
                }
            });
        }

        @JavascriptInterface
        public void shareCardImage(final String dataUrl, final String shareText) {
            runOnUiThread(() -> {
                try {
                    if (dataUrl == null || !dataUrl.contains(",")) return;
                    String base64Part = dataUrl.substring(dataUrl.indexOf(",") + 1);
                    byte[] pngBytes = Base64.decode(base64Part, Base64.DEFAULT);

                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Images.Media.DISPLAY_NAME, "rehberim-kuran-ayet-" + System.currentTimeMillis() + ".png");
                    values.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
                    Uri imageUri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);

                    if (imageUri != null) {
                        try (OutputStream out = getContentResolver().openOutputStream(imageUri)) {
                            if (out != null) {
                                out.write(pngBytes);
                                out.flush();
                            }
                        }
                        Intent shareIntent = new Intent(Intent.ACTION_SEND);
                        shareIntent.setType("image/png");
                        shareIntent.putExtra(Intent.EXTRA_STREAM, imageUri);
                        if (shareText != null) {
                            shareIntent.putExtra(Intent.EXTRA_TEXT, shareText);
                        }
                        shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        startActivity(Intent.createChooser(shareIntent, "Ayet Kartını Paylaş"));
                    }
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "Paylaşım sırasında hata oluştu", Toast.LENGTH_SHORT).show();
                }
            });
        }
    }
}

