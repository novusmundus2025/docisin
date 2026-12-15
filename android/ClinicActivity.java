package com.docisin.tablet.preview;

import android.app.Activity;
import android.os.Bundle;
import android.util.AtomicFile;
import android.util.Base64;
import android.webkit.*;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.view.*;
import android.graphics.Insets;
import android.widget.FrameLayout;
import java.io.*;
import java.security.KeyStore;
import java.util.*;
import javax.crypto.*;
import javax.crypto.spec.*;

public final class ClinicActivity extends Activity {
    private WebView view;
    private static final String ORIGIN = "https://appassets.androidplatform.net/";

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        view = new WebView(this);
        FrameLayout container=new FrameLayout(this);
        container.addView(view);
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            container.setOnApplyWindowInsetsListener((v, insets) -> {
                Insets b = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(b.left, b.top, b.right, b.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(container);
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        view.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        view.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {return true;}
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                String url = r.getUrl().toString();
                if (url.startsWith(ORIGIN)) {
                    String path = url.substring(ORIGIN.length());
                    if (path.matches("(index[.]html|clinic[.]svg|assets/[A-Za-z0-9_-]+[.](js|css|wasm))")) {
                        String type = path.endsWith(".js") ? "application/javascript" :
                            path.endsWith(".css") ? "text/css" : path.endsWith(".wasm") ?
                            "application/wasm" : path.endsWith(".svg") ? "image/svg+xml" : "text/html";
                        try {return new WebResourceResponse(type, path.endsWith(".wasm") ? null : "UTF-8", getAssets().open(path));}
                        catch (IOException ignored) {}
                    }
                }
                return new WebResourceResponse("text/plain","UTF-8",404,"Not found",null,new ByteArrayInputStream(new byte[0]));
            }
        });
        view.addJavascriptInterface(new Vault(new File(getNoBackupFilesDir(),"clinic.bin")), "Vault");
        view.loadUrl(ORIGIN+"index.html");
    }
    @Override protected void onDestroy() {
        view.removeJavascriptInterface("Vault");
        view.destroy();
        super.onDestroy();
    }
    public static final class Vault {
        private final AtomicFile storage;
        private static final String ALIAS="docisin-tablet-v1";
        Vault(File file){storage=new AtomicFile(file);}
        private SecretKey key(boolean create) throws Exception {
            KeyStore store=KeyStore.getInstance("AndroidKeyStore");
            store.load(null);
            if(store.containsAlias(ALIAS))return (SecretKey)store.getKey(ALIAS,null);
            if(!create)throw new IOException("Missing tablet key");
            KeyGenerator generator=KeyGenerator.getInstance("AES","AndroidKeyStore");
            generator.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
            return generator.generateKey();
        }
        @JavascriptInterface public synchronized String read(){
            try {
                if(!storage.getBaseFile().exists() && !new File(storage.getBaseFile()+".bak").exists())return "";
                byte[] data=storage.readFully();
                Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.DECRYPT_MODE,key(false),new GCMParameterSpec(128,data,0,12));
                return Base64.encodeToString(cipher.doFinal(data,12,data.length-12),Base64.NO_WRAP);
            } catch(Exception e){return "ERROR";}
        }
        @JavascriptInterface public synchronized boolean write(String bytes){
            FileOutputStream out=null;
            try{
                Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.ENCRYPT_MODE,key(true));
                byte[] encrypted=cipher.doFinal(Base64.decode(bytes,Base64.NO_WRAP));
                out=storage.startWrite();
                out.write(cipher.getIV());
                out.write(encrypted);
                storage.finishWrite(out);
                return true;
            }catch(Exception e){if(out!=null)storage.failWrite(out);return false;}
        }
        @JavascriptInterface public String derive(String pass,String salt){
            try {
                PBEKeySpec spec=new PBEKeySpec(pass.toCharArray(),salt.getBytes("UTF-8"),600000,256);
                byte[] bytes=SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
                spec.clearPassword();
                StringBuilder hex=new StringBuilder();
                for(byte b:bytes)hex.append(String.format(Locale.ROOT,"%02x",b & 255));
                return hex.toString();
            }catch(Exception e){return "";}
        }
    }
}
