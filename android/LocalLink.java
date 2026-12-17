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
    private final ClinicRadio radio=new ClinicRadio();
    @JavascriptInterface public String notesRead(String id){
        if(!id.matches("[a-f0-9]{64}"))return "ERROR";
        return prefs.getString("notes-"+id,"");
    }
    @JavascriptInterface public boolean notesWrite(String id,String data){
        if(!id.matches("[a-f0-9]{64}")||data.length()>4000000)return false;
        if(data.isEmpty())return prefs.edit().remove("notes-"+id).commit();
        return prefs.edit().putString("notes-"+id,data).commit();
    }
    @JavascriptInterface public void disconnect(){radio.disconnect();}
    @JavascriptInterface public void bluetooth(){
        view.post(()->{
            android.app.Activity a=(android.app.Activity)view.getContext();
            if(android.os.Build.VERSION.SDK_INT>=31&&a.checkSelfPermission("android.permission.BLUETOOTH_CONNECT")!=0){
                a.requestPermissions(new String[]{"android.permission.BLUETOOTH_CONNECT"},73);
            }else paired();
        });
    }
    void paired(){
        String json=ClinicRadio.paired();
        view.post(()->view.evaluateJavascript("window.pairedReply?.("+org.json.JSONObject.quote(json)+")",null));
    }
    @JavascriptInterface public String profiles(){return prefs.getString("profiles","[]");}
    @JavascriptInterface public void profilesSave(String json){if(json.length()<=32000)prefs.edit().remove("link").putString("profiles",json).apply();}
    @JavascriptInterface public void listen(){
        jobs.execute(()->{
            org.json.JSONArray found=new org.json.JSONArray();
            try(java.net.DatagramSocket socket=new java.net.DatagramSocket(null)){
                socket.setReuseAddress(true);
                socket.bind(new InetSocketAddress(47832));
                long until=android.os.SystemClock.elapsedRealtime()+3300;
                java.util.HashSet<String> seen=new java.util.HashSet<>();
                while(found.length()<24){
                    long left=until-android.os.SystemClock.elapsedRealtime();
                    if(left<=0)break;
                    socket.setSoTimeout((int)left);
                    java.net.DatagramPacket p=new java.net.DatagramPacket(new byte[351],351);
                    socket.receive(p);
                    String ip=p.getAddress().getHostAddress();
                    String msg=new String(p.getData(),0,p.getLength(),StandardCharsets.UTF_8);
                    if(p.getAddress().isSiteLocalAddress()&&msg.startsWith("DOCISIN1 ")&&seen.add(ip))
                        found.put(new org.json.JSONObject().put("name",msg.substring(9)).put("ip",ip));
                }
            }catch(Exception ignored){}
            String json=found.toString();
            view.post(()->view.evaluateJavascript("window.discoveryReply?.("+org.json.JSONObject.quote(json)+")",null));
        });
    }
    private final ExecutorService jobs=Executors.newSingleThreadExecutor();
    private final ClinicScanner scanner;
    private final android.content.SharedPreferences prefs;
    LocalLink(WebView view,ClinicScanner scanner){
        this.view=view;this.scanner=scanner;
        prefs=view.getContext().getSharedPreferences("paired-host",0);
    }
    @JavascriptInterface public void scan(){view.post(scanner::start);}
    @JavascriptInterface public String model(){return android.os.Build.MODEL.substring(0,Math.min(40,android.os.Build.MODEL.length()));}
    @JavascriptInterface public String saved(){return prefs.getString("link","");}
    private static KeyManager androidIdentity()throws Exception{
        final String alias="docisin-wifi-ec";
        KeyStore store=KeyStore.getInstance("AndroidKeyStore");store.load(null);
        if(!store.containsAlias(alias)){
            KeyPairGenerator gen=KeyPairGenerator.getInstance("EC","AndroidKeyStore");
            gen.initialize(new android.security.keystore.KeyGenParameterSpec.Builder(alias,android.security.keystore.KeyProperties.PURPOSE_SIGN)
                .setAlgorithmParameterSpec(new java.security.spec.ECGenParameterSpec("secp256r1")).setDigests("NONE","SHA-256","SHA-384","SHA-512").build());
            gen.generateKeyPair();
        }
        PrivateKey privateKey=(PrivateKey)store.getKey(alias,null);
        X509Certificate cert=(X509Certificate)store.getCertificate(alias);
        return new X509ExtendedKeyManager(){
            public String chooseClientAlias(String[] types,Principal[] principals,java.net.Socket socket){return alias;}
            public String[] getClientAliases(String type,Principal[] principals){return new String[]{alias};}
            public String chooseServerAlias(String type,Principal[] principals,java.net.Socket socket){return null;}
            public String[] getServerAliases(String type,Principal[] principals){return null;}
            public X509Certificate[] getCertificateChain(String name){return new X509Certificate[]{cert};}
            public PrivateKey getPrivateKey(String name){return privateKey;}
        };
    }
    void close(){radio.close();jobs.shutdownNow(); }
    private static class Pin implements X509TrustManager {
        final String expected;
        Pin(String expected){ this.expected=expected; }
        public X509Certificate[] getAcceptedIssuers(){ return new X509Certificate[0]; }
        public void checkClientTrusted(X509Certificate[] chain,String auth) throws CertificateException{
            throw new CertificateException();
        }
        public void checkServerTrusted(X509Certificate[] chain,String auth) throws CertificateException {
            try {
                chain[0].checkValidity();
                byte[] hash=MessageDigest.getInstance("SHA-256").digest(chain[0].getEncoded());
                StringBuilder fingerprint=new StringBuilder();
                for(int i=0;i<expected.length()/2;i++) fingerprint.append(String.format(java.util.Locale.ROOT,"%02x",hash[i]&255));
                if(!fingerprint.toString().equals(expected))throw new CertificateException();
            } catch(GeneralSecurityException e){throw new CertificateException(e);}
        }
    }
    private String call(String ip,String pin,String cert,String key,String request) throws Exception {
        boolean bt=ip.startsWith("BT:");
        if(!bt&&!ip.matches("[0-9]{1,3}([.][0-9]{1,3}){3}")||!pin.matches("[0-9a-f]{32}([0-9a-f]{32})?")||request.contains("\n"))throw new IOException();
        InetAddress host=bt?null:InetAddress.getByName(ip);
        if(!bt&&!host.isSiteLocalAddress())throw new IOException();
        KeyManager[] managers=new KeyManager[0];
        if(key.equals("AndroidKeyStore")){
            if(pin.length()!=64)throw new IOException();
            managers=new KeyManager[]{androidIdentity()};
        }else if(!key.isEmpty()){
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
        try(SSLSocket socket=(SSLSocket)(bt?tls.getSocketFactory().createSocket(radio.open(ip.substring(3)),"docisin.local",47831,true):tls.getSocketFactory().createSocket())){
            socket.setEnabledProtocols(new String[]{"TLSv1.3"});
            if(!bt)socket.connect(new InetSocketAddress(host,47831),5000);
            socket.setSoTimeout(bt?25000:9000);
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
            try{ result=call(ip,pin,cert,key,request); }catch(Exception ignored){if(ip.startsWith("BT:"))radio.disconnect();}finally{radio.finish();}
            final String reply="window.liveReply?.("+id+",'"+result+"')";
            view.post(()->{if(!jobs.isShutdown())view.evaluateJavascript(reply,null);});
        });
    }
}
