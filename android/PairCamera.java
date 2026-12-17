package com.docisin.tablet.preview;

import android.graphics.ImageFormat;
import android.hardware.Camera;
import com.google.zxing.BinaryBitmap;
import com.google.zxing.LuminanceSource;
import com.google.zxing.PlanarYUVLuminanceSource;
import com.google.zxing.ReaderException;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;
import java.util.List;

@SuppressWarnings("deprecation")
final class PairCamera {
  static void configure(Camera camera) {
    Camera.Parameters p = camera.getParameters();
    List<String> focus = p.getSupportedFocusModes();
    if (focus != null) {
      for (String mode : new String[]{Camera.Parameters.FOCUS_MODE_CONTINUOUS_PICTURE,
          Camera.Parameters.FOCUS_MODE_CONTINUOUS_VIDEO, Camera.Parameters.FOCUS_MODE_AUTO}) {
        if (focus.contains(mode)) { p.setFocusMode(mode); break; }
      }
    }
    p.setPreviewFormat(ImageFormat.NV21);
    // Choose a supported preview close to 720p, avoiding multi-megapixel frame copies.
    Camera.Size best = p.getPreviewSize();
    List<Camera.Size> sizes = p.getSupportedPreviewSizes();
    if (sizes != null) for (Camera.Size s : sizes) {
      if (score(s) < score(best)) best = s;
    }
    p.setPreviewSize(best.width, best.height);
    try { camera.setParameters(p); }
    catch (RuntimeException unsupported) {
      p = camera.getParameters();
      p.setPreviewFormat(ImageFormat.NV21);
      camera.setParameters(p);
    }
  }
  private static int score(Camera.Size s) {
    return Math.abs(s.width - 1280) + 2 * Math.abs(s.height - 720);
  }
  static void focus(Camera c) {
    if (c == null) return;
    try {
      if (Camera.Parameters.FOCUS_MODE_AUTO.equals(c.getParameters().getFocusMode()))
        c.autoFocus((ok, source) -> {});
    } catch (RuntimeException ignored) {}
  }
  static String read(byte[] data, Camera.Size s) throws ReaderException {
    LuminanceSource image = new PlanarYUVLuminanceSource(
        data, s.width, s.height, 0, 0, s.width, s.height, false);
    QRCodeReader qr = new QRCodeReader();
    // Try the center first, then include off-center and close-up codes.
    int side = Math.min(s.width,s.height);
    if (side < Math.max(s.width,s.height) * .85) {
      try {
        LuminanceSource center = image.crop((s.width-side)/2,(s.height-side)/2,side,side);
        return qr.decode(new BinaryBitmap(new HybridBinarizer(center))).getText();
      } catch (ReaderException ignored) {}
    }
    return qr.decode(new BinaryBitmap(new HybridBinarizer(image))).getText();
  }
}
