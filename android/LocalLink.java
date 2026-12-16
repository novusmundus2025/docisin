package com.docisin.tablet.preview;

import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.io.*;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.cert.CertificateException;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.security.spec.PKCS8EncodedKeySpec;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.net.ssl.*;

final class LocalLink {
    private final WebView view;
    private final ExecutorService jobs=Executors.newSingleThreadExecutor();
    LocalLink(WebView view){ this.view=view; }
    void close(){ jobs.shutdownNow(); }
    private static class Pin implements X509TrustManager {
        final String expected;
        Pin(String expected){ this.expected=expected; }
        public X509Certificate[] getAcceptedIssuers(){ return new X509Certificate[0]; }
        public void checkClientTrusted(X509Certificate[] chain,String auth) throws CertificateException{
            throw new CertificateException();
        }
        public void checkServerTrusted(X509Certificate[] chain,String auth) throws CertificateException {
            try {
                byte[] hash=MessageDigest.getInstance("SHA-256").digest(chain[0].getEncoded());
                StringBuilder fingerprint=new StringBuilder();
                for(int i=0;i<16;i++) fingerprint.append(String.format(java.util.Locale.ROOT,"%02x",hash[i]&255));
                if(!fingerprint.toString().equals(expected))throw new CertificateException();
            } catch(GeneralSecurityException e){throw new CertificateException(e);}
        }
    }
    private static String call(String ip,String pin,String cert,String key,String request) throws Exception {
        if(!ip.matches("[0-9]{1,3}([.][0-9]{1,3}){3}")||!pin.matches("[0-9a-f]{32}")||request.contains("\n"))throw new IOException();
        InetAddress host=InetAddress.getByName(ip);
        if(!host.isSiteLocalAddress())throw new IOException();
        KeyManager[] managers=new KeyManager[0];
        if(!key.isEmpty()){
            String raw=key.replace("-----BEGIN PRIVATE KEY-----","").replace("-----END PRIVATE KEY-----","");
            PrivateKey client=KeyFactory.getInstance("RSA").generatePrivate(new PKCS8EncodedKeySpec(Base64.decode(raw,Base64.DEFAULT)));
            java.security.cert.Certificate identity=CertificateFactory.getInstance("X.509").generateCertificate(new ByteArrayInputStream(cert.getBytes(StandardCharsets.US_ASCII)));
            KeyStore store=KeyStore.getInstance(KeyStore.getDefaultType());
            store.load(null,null);
            char[] pass=new char[0];
            store.setKeyEntry("device",client,pass,new java.security.cert.Certificate[]{identity});
            KeyManagerFactory factory=KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
            factory.init(store,pass);
            managers=factory.getKeyManagers();
        }
        SSLContext tls=SSLContext.getInstance("TLS");
        tls.init(managers,new TrustManager[]{new Pin(pin)},null);
        try(SSLSocket socket=(SSLSocket)tls.getSocketFactory().createSocket()){
            socket.setEnabledProtocols(new String[]{"TLSv1.3"});
            socket.connect(new InetSocketAddress(host,47831),5000);
            socket.setSoTimeout(9000);
            socket.startHandshake();
            OutputStream out=socket.getOutputStream();
            out.write((request+"\n").getBytes(StandardCharsets.UTF_8));
            out.flush();
            InputStream in=socket.getInputStream();
            ByteArrayOutputStream bytes=new ByteArrayOutputStream();
            byte[] part=new byte[16384];
            int count;
            while((count=in.read(part))!=-1){
                bytes.write(part,0,count);
                if(bytes.size()>48*1024*1024)throw new IOException();
                if(count>0&&part[count-1]=='\n')break;
            }
            return Base64.encodeToString(bytes.toByteArray(),Base64.NO_WRAP);
        }
    }
    @JavascriptInterface public void exchange(int id,String ip,String pin,String cert,String key,String request){
        jobs.execute(()->{
            String result="";
            try{ result=call(ip,pin,cert,key,request); }catch(Exception ignored){}
            final String reply="window.liveReply?.("+id+",'"+result+"')";
            view.post(()->{if(!jobs.isShutdown())view.evaluateJavascript(reply,null);});
        });
    }
}
