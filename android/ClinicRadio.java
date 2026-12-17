package com.docisin.tablet.preview;

import android.bluetooth.*;
import android.util.Base64;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;

// Serial Port Profile on an OS-paired device. Only TLS records travel over RFCOMM.
final class ClinicRadio {
    private static final UUID SPP=UUID.fromString("00001101-0000-1000-8000-00805f9b34fb");
    private final ScheduledExecutorService timer=Executors.newSingleThreadScheduledExecutor();
    private volatile BluetoothSocket radio;
    private volatile Socket pipe;
    private BufferedReader reader;
    static String paired(){
        JSONArray list=new JSONArray();
        try{
            for(BluetoothDevice d:BluetoothAdapter.getDefaultAdapter().getBondedDevices()){
                list.put(new JSONObject().put("name",d.getName()).put("ip","BT:"+d.getAddress()));
            }
        }catch(Exception ignored){}
        return list.toString();
    }
    void disconnect(){
        BluetoothSocket current=radio;
        radio=null;
        try{if(current!=null)current.close();}catch(IOException ignored){}
        finish();
    }
    void finish(){
        Socket current=pipe;
        pipe=null;
        try{if(current!=null)current.close();}catch(IOException ignored){}
    }
    void close(){disconnect();timer.shutdownNow();}
    Socket open(String address)throws Exception{
        if(!BluetoothAdapter.checkBluetoothAddress(address))throw new IOException();
        BluetoothDevice device=BluetoothAdapter.getDefaultAdapter().getRemoteDevice(address);
        if(device.getBondState()!=BluetoothDevice.BOND_BONDED)throw new IOException();
        if(radio==null||!radio.getRemoteDevice().equals(device)||!radio.isConnected()){
            disconnect();
            BluetoothSocket next=device.createRfcommSocketToServiceRecord(SPP);
            radio=next;
            ScheduledFuture<?> timeout=timer.schedule(()->{try{next.close();}catch(IOException ignored){}},12000,TimeUnit.MILLISECONDS);
            try{
                next.connect();
                reader=new BufferedReader(new InputStreamReader(next.getInputStream(),StandardCharsets.US_ASCII));
            }finally{timeout.cancel(false);}
        }
        // Android SSLSocket needs a file descriptor. Make a private connected pair
        // and close its ephemeral listener before forwarding any bytes.
        InetAddress local=InetAddress.getLoopbackAddress();
        Socket app=new Socket();
        try(ServerSocket listener=new ServerSocket(0,1,local)){
            app.connect(new InetSocketAddress(local,listener.getLocalPort()),1500);
            listener.setSoTimeout(1500);
            pipe=listener.accept();
            if(pipe.getPort()!=app.getLocalPort())throw new IOException();
            String id=UUID.randomUUID().toString().replace("-","").substring(0,16)+":";
            Socket side=pipe;
            BluetoothSocket link=radio;
            BufferedReader input=reader;
            new Thread(()->write(side,link,id),"clinic-bt-out").start();
            new Thread(()->read(side,link,input,id),"clinic-bt-in").start();
            return app;
        }catch(Exception e){app.close();disconnect();throw e;}
    }
    private void write(Socket side,BluetoothSocket link,String id){
        try{
            InputStream from=side.getInputStream();
            OutputStream to=link.getOutputStream();
            byte[] buf=new byte[4096];
            int n;
            while((n=from.read(buf))>0){
                String line=id+Base64.encodeToString(buf,0,n,Base64.NO_WRAP)+"\n";
                synchronized(link){to.write(line.getBytes(StandardCharsets.US_ASCII));to.flush();}
            }
        }catch(Exception ignored){}
    }
    private void read(Socket side,BluetoothSocket link,BufferedReader from,String id){
        try{
            OutputStream out=side.getOutputStream();
            synchronized(from){
                StringBuilder b=new StringBuilder();
                while(true){
                    int c=from.read();
                    if(c<0||b.length()>8209)throw new IOException();
                    if(c!='\n'){b.append((char)c);continue;}
                    String line=b.toString();b.setLength(0);
                    if(!line.startsWith(id))continue;
                    if(line.length()==id.length())break;
                    if(!side.isClosed())out.write(Base64.decode(line.substring(id.length()),Base64.NO_WRAP));
                }
            }
        }catch(Exception e){try{link.close();}catch(IOException ignored){}}
        finally{try{side.close();}catch(IOException ignored){}}
    }
}
