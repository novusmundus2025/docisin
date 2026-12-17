package com.docisin.tablet.preview;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.print.PrintManager;
import android.print.PrintAttributes;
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
    private LocalLink network;
    private ClinicScanner scanner;
    private PermissionRequest batchCamera;
    @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] grants){
        super.onRequestPermissionsResult(request,permissions,grants);
        if(request==74 && batchCamera!=null){
            PermissionRequest r=batchCamera;batchCamera=null;
            if(grants.length>0 && grants[0]==0 && (ORIGIN+"index.html").equals(view.getUrl()))
                r.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            else r.deny();
        }
        if(request==73)network.paired();
        if(request==72)scanner.permission(grants.length>0&&grants[0]==0);
    }
    private WebView printView;
    private volatile ValueCallback<Uri[]> picker;
    private static final int PICK_ART = 41;

    public final class ClinicPrinter {
        @JavascriptInterface public boolean choosingImage() { return picker != null; }
        @JavascriptInterface public void print(String html, String size) {
            if (html == null || html.length() > 6000000) return;
            runOnUiThread(() -> {
                if (isFinishing() || isDestroyed()) return;
                if (printView != null) printView.destroy();
                WebView page = new WebView(ClinicActivity.this);
                printView = page;
                WebSettings options = page.getSettings();
                options.setAllowFileAccess(false);
                options.setAllowContentAccess(false);
                options.setBlockNetworkLoads(true);
                options.setJavaScriptEnabled(false);
                options.setCacheMode(WebSettings.LOAD_NO_CACHE);
                page.setWebViewClient(new WebViewClient(){
                    @Override public void onPageFinished(WebView loaded,String url){
                        if (loaded != printView || isFinishing() || isDestroyed()) return;
                        loaded.setWebViewClient(new WebViewClient());
                        PrintManager printer=(PrintManager)getSystemService(PRINT_SERVICE);
                        PrintAttributes.Builder settings=new PrintAttributes.Builder();
                        if ("A4".equals(size)) settings.setMediaSize(PrintAttributes.MediaSize.ISO_A4);
                        if ("A5".equals(size)) settings.setMediaSize(PrintAttributes.MediaSize.ISO_A5);
                        if(printer!=null) printer.print("Clinic document",loaded.createPrintDocumentAdapter("Clinic document"),settings.build());
                    }
                });
                page.loadDataWithBaseURL(null,html,"text/html","UTF-8",null);
            });
        }
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request!=PICK_ART || picker==null)return;
        Uri uri=result==RESULT_OK && data!=null ? data.getData():null;
        ValueCallback<Uri[]> pending=picker;
        picker=null;
        boolean valid=uri!=null && "content".equals(uri.getScheme()) && checkUriPermission(uri,android.os.Process.myPid(),android.os.Process.myUid(),Intent.FLAG_GRANT_READ_URI_PERMISSION)==android.content.pm.PackageManager.PERMISSION_GRANTED;
        pending.onReceiveValue(valid?new Uri[]{uri}:null);
    }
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
        settings.setDomStorageEnabled(true);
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
        view.setWebChromeClient(new WebChromeClient(){
            @Override public void onPermissionRequest(PermissionRequest r){
                String[] resources=r.getResources();
                if(!(ORIGIN+"index.html").equals(view.getUrl()) ||
                    !ORIGIN.equals(r.getOrigin().toString().replaceFirst("/$","")+"/") ||
                    batchCamera!=null || scanner.active() || resources.length!=1 ||
                    !PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resources[0])){r.deny();return;}
                if(checkSelfPermission(android.Manifest.permission.CAMERA)==0)r.grant(resources);
                else{batchCamera=r;requestPermissions(new String[]{android.Manifest.permission.CAMERA},74);}
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest r){
                if(batchCamera==r)batchCamera=null;
            }
            @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> callback,FileChooserParams params){
                if(picker!=null || !Arrays.asList(params.getAcceptTypes()).contains("image/png") ||
                   !Arrays.asList(params.getAcceptTypes()).contains("image/jpeg") || params.getAcceptTypes().length!=2) return false;
                Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("image/*").putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"image/png","image/jpeg"})
                    .putExtra(Intent.EXTRA_LOCAL_ONLY,true);
                picker=callback;
                try { startActivityForResult(intent,PICK_ART); }
                catch(android.content.ActivityNotFoundException e){picker=null;callback.onReceiveValue(null);}
                return true;
            }
        });
        scanner=new ClinicScanner(this,view);network=new LocalLink(view,scanner);
        view.addJavascriptInterface(network,"LocalLink");
        view.addJavascriptInterface(new ClinicPrinter(),"ClinicPrinter");
        view.addJavascriptInterface(new Vault(new File(getNoBackupFilesDir(),"clinic.bin")), "Vault");
        view.loadUrl(ORIGIN+"index.html");
    }
    @Override protected void onDestroy() {
        if(picker!=null){picker.onReceiveValue(null);picker=null;}
        if(printView!=null)printView.destroy();
        scanner.close();network.close();
        view.removeJavascriptInterface("LocalLink");
        view.removeJavascriptInterface("ClinicPrinter");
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
