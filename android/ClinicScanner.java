package com.docisin.tablet.preview;
import android.Manifest;
import android.app.Dialog;
import android.content.pm.PackageManager;
import android.graphics.ImageFormat;
import android.hardware.Camera;
import android.os.*;
import android.view.*;
import android.widget.*;
import android.webkit.WebView;
import java.util.concurrent.*;

@SuppressWarnings("deprecation")
final class ClinicScanner {
 private final ClinicActivity activity;
 private final WebView view;
 private final Handler main=new Handler(Looper.getMainLooper());
 private final ExecutorService decoder=Executors.newSingleThreadExecutor();
 private Camera camera;
 private Dialog dialog;
 private boolean waiting;
 ClinicScanner(ClinicActivity a, WebView v){activity=a;view=v;}
 boolean active(){return waiting||dialog!=null;}
 void start(){
  if(active())return;
  if(activity.checkSelfPermission(Manifest.permission.CAMERA)!=PackageManager.PERMISSION_GRANTED){
   waiting=true;
   activity.requestPermissions(new String[]{Manifest.permission.CAMERA},72);
  }else open();
 }
 void permission(boolean granted){
  waiting=false;
  if(granted)open();else finish("");
 }
 private void open(){
  Dialog d=new Dialog(activity,android.R.style.Theme_Material_Light_NoActionBar);
  dialog=d;
  d.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
  LinearLayout root=new LinearLayout(activity);
  root.setOrientation(LinearLayout.VERTICAL);
  root.setFitsSystemWindows(true);
  TextView label=new TextView(activity);
  label.setText("Scan the DocIsIn QR from Live sharing");
  label.setPadding(38,60,38,30);label.setTextSize(19);root.addView(label);
  SurfaceView surface=new SurfaceView(activity);
  root.addView(surface,new LinearLayout.LayoutParams(-1,0,1));
  Button cancel=new Button(activity);cancel.setText("Cancel");cancel.setOnClickListener(v->finish(""));root.addView(cancel);
  d.setOnCancelListener(v->finish(""));
  surface.setOnClickListener(view -> PairCamera.focus(camera));
  surface.getHolder().addCallback(new SurfaceHolder.Callback(){
   public void surfaceChanged(SurfaceHolder h,int f,int w,int height){}
   public void surfaceDestroyed(SurfaceHolder h){if(dialog==d)release();}
   public void surfaceCreated(SurfaceHolder h){
    if(dialog!=d)return;
    try{
     camera=Camera.open();
     PairCamera.configure(camera);
     Camera.CameraInfo info=new Camera.CameraInfo();Camera.getCameraInfo(0,info);
     int rotation=activity.getWindowManager().getDefaultDisplay().getRotation()*90;
     camera.setDisplayOrientation((info.orientation+360-rotation)%360);
     camera.setPreviewDisplay(h);camera.startPreview();PairCamera.focus(camera);next(d);
    }catch(Exception e){finish("");}
   }
  });
  d.setContentView(root);d.show();
 }
 private void next(Dialog current){
  if(dialog!=current||camera==null)return;
  camera.setOneShotPreviewCallback((data,c)->{
   if(dialog!=current||camera!=c)return;
   Camera.Size size=c.getParameters().getPreviewSize();
   decoder.execute(()->{
    try{
     String value=PairCamera.read(data,size);
     if(!value.matches("DOC1[|](BT|[0-9.]{7,15})[|][0-9a-f]{64}[|][0-9a-f]{64}"))throw new IllegalArgumentException();
     main.post(()->{if(current==dialog)finish(value);});
    }catch(Exception e){main.postDelayed(()->next(current),65);}
   });
  });
 }
 private void release(){
  if(camera!=null){camera.stopPreview();camera.release();camera=null;}
 }
 private void finish(String qr){
  release();Dialog previous=dialog;dialog=null;
  if(previous!=null)previous.dismiss();
  view.evaluateJavascript("window.scanReply?.("+org.json.JSONObject.quote(qr)+")",null);
 }
 void close(){release();if(dialog!=null)dialog.dismiss();dialog=null;decoder.shutdownNow();}
}
