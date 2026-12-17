import * as ZXing from "@zxing/library";

export async function openCamera() {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      facingMode: { ideal: "environment" },
      width: { ideal: 1920 },
      height: { ideal: 1080 },
      frameRate: { ideal: 30 },
    },
  });
  const track = stream.getVideoTracks()[0];
  const caps = track?.getCapabilities?.() || {};
  for (const mode of ["focusMode", "exposureMode", "whiteBalanceMode"]) {
    if (caps[mode]?.includes("continuous")) {
      try { await track.applyConstraints({ advanced: [{ [mode]: "continuous" }] }); }
      catch { /* Some drivers advertise unsupported modes. */ }
    }
  }
  return stream;
}

export function cameraTools(container, stream) {
  const track = stream.getVideoTracks()[0];
  const caps = track?.getCapabilities?.() || {};
  container.replaceChildren();
  function control(key, label, on, off) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.setAttribute("aria-pressed", "false");
    b.onclick = async () => {
      const enable = b.getAttribute("aria-pressed") !== "true";
      b.disabled = true;
      try {
        await track.applyConstraints({ advanced: [{ [key]: enable ? on : off }] });
        b.setAttribute("aria-pressed", String(enable));
        b.textContent = enable ? "Turn off " + label.toLowerCase() : label;
      } catch { b.remove(); }
      finally { b.disabled = false; }
    };
    container.append(b);
  }
  if (caps.torch) control("torch", "Light", true, false);
  if (caps.zoom?.max > 1 && caps.zoom.min <= 1) control("zoom", "Zoom", Math.min(2, caps.zoom.max), 1);
}

const formats = ["QR_CODE","EAN_13","EAN_8","UPC_A","UPC_E","CODE_128","CODE_39","CODE_93","ITF","DATA_MATRIX"];
function reader(qrOnly) {
  const r = new ZXing.MultiFormatReader();
  r.setHints(new Map([[ZXing.DecodeHintType.POSSIBLE_FORMATS,
    (qrOnly ? ["QR_CODE"] : formats).map(f => ZXing.BarcodeFormat[f])]]));
  return r;
}

// Alternate full view, detailed center and turned frames. Only one decode runs at once.
export function createReader(qrOnly = false) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const zxing = reader(qrOnly);
  let gray, detector;
  if (globalThis.BarcodeDetector) {
    try {
      BarcodeDetector.getSupportedFormats().then(supported => {
        const wanted = qrOnly ? ["qr_code"] : formats.map(f => f.toLowerCase());
        const available = supported.filter(f => wanted.includes(f));
        if (available.length) detector = new BarcodeDetector({formats: available});
      }).catch(() => {});
    } catch {}
  }
  return async function scan(source, pass = 0, still = false) {
    const w = source.videoWidth || source.naturalWidth || source.width;
    const h = source.videoHeight || source.naturalHeight || source.height;
    if (!w || !h) return "";
    if (!still && detector && pass % 2 === 0) {
      try {
        const found = await detector.detect(source);
        if (found.length === 1 && found[0].rawValue) return found[0].rawValue;
        if (found.length > 1) return "";
      } catch { detector = null; }
    }
    const mode = pass % 6;
    const crop = mode === 1 || mode === 4;
    const rotate = mode === 2 || mode === 4;
    const sw = crop ? Math.round(w * .68) : w;
    const sh = crop ? Math.round(h * .68) : h;
    const scale = Math.min(1, (still ? 1920 : mode === 3 || mode === 5 ? 1440 : 920) / Math.max(sw, sh));
    const a = Math.max(1, Math.round(sw * scale)), b = Math.max(1, Math.round(sh * scale));
    const width = rotate ? b : a, height = rotate ? a : b;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ctx.setTransform(1,0,0,1,0,0);
    ctx.fillStyle = "white";
    ctx.fillRect(0,0,width,height);
    if (rotate) ctx.setTransform(0,1,-1,0,b,0);
    ctx.drawImage(source,(w-sw)/2,(h-sh)/2,sw,sh,0,0,a,b);
    const pixels = ctx.getImageData(0,0,width,height).data;
    if (gray?.length !== width * height) gray = new Uint8ClampedArray(width * height);
    let lo = 255, hi = 0;
    for (let i = 0, j = 0; i < gray.length; i++, j+=4) {
      const y = (pixels[j] + 2*pixels[j+1] + pixels[j+2]) >> 2;
      gray[i] = y;
      if (y < lo) lo = y;
      if (y > hi) hi = y;
    }
    if (hi - lo < 10) return "";
    // On the detail pass measure contrast inside the label, away from its margins.
    if (crop) {
      const histogram = new Uint32Array(256);
      let samples = 0;
      for (let y=Math.floor(height*.4); y<height*.6; y+=2)
        for (let x=Math.floor(width*.35); x<width*.65; x+=2) {
          histogram[gray[y*width+x]]++;
          samples++;
        }
      let low=0, high=255, left=0, right=0;
      while (low<255 && (left+=histogram[low]) < samples*.08) low++;
      while (high>0 && (right+=histogram[high]) < samples*.08) high--;
      if (high-low>8) { lo=low; hi=high; }
    }
    if (hi - lo < 140 || mode === 5) {
      const factor = 255 / (hi - lo);
      for (let i=0; i<gray.length; i++) {
        const y = (gray[i] - lo) * factor;
        gray[i] = mode === 5 ? 255-y : y;
      }
    }
    const src = new ZXing.RGBLuminanceSource(gray, width, height);
    const bits = new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(src));
    try { return zxing.decodeWithState(bits).getText(); }
    catch {
      if (still && mode === 0) {
        try { return new ZXing.QRCodeReader().decode(bits, new Map([[ZXing.DecodeHintType.PURE_BARCODE,true]])).getText(); }
        catch {}
      }
      return "";
    } finally { zxing.reset(); }
  };
}

export async function decode(source, qrOnly = false) {
  const scan = createReader(qrOnly);
  for (const pass of [0,2,1,4,5]) {
    const value = await scan(source, pass, true);
    if (value) return value;
  }
  return "";
}

export function watchCodes(video, receive, fail, qrOnly = false) {
  const scan = createReader(qrOnly);
  let active = true, timer, pass = 0;
  async function tick() {
    if (!active) return;
    try {
      if (video.readyState >= 2) {
        const code = await scan(video, pass++);
        if (active && code) { receive(code); return; }
      }
    } catch (err) { if (active) fail(err); return; }
    if (active) timer = setTimeout(tick, 65);
  }
  tick();
  return () => { active = false; clearTimeout(timer); };
}


// Batch labels are separate from device credentials. Never follow a scanned URL
// or submit a stock movement automatically.
export function scanBatch(input) {
  if (!input || !input.isConnected || document.querySelector("dialog.codeReader")) return;
  const dialog = document.createElement("dialog");
  dialog.className = "codeReader";
  dialog.setAttribute("aria-label", "Scan batch code");
  dialog.innerHTML = `
    <div class="scanHead"><strong>Scan batch code</strong><button type="button">Close</button></div>
    <video muted playsinline></video>
    <div class="scanTools"></div>
    <p role="status">Center one batch QR code or barcode. Avoid reflections.</p>
    <output dir="auto"></output>
    <button type="button" class="applyCode" hidden>Use as batch code</button>
    <button type="button" class="retryCode" hidden>Scan again</button>`;
  const video = dialog.querySelector("video");
  const output = dialog.querySelector("output");
  const status = dialog.querySelector("p");
  const tools = dialog.querySelector(".scanTools");
  const apply = dialog.querySelector(".applyCode");
  const retry = dialog.querySelector(".retryCode");
  let stream, stopScan, disposed = false;
  function stop() {
    stopScan?.();
    stream?.getTracks().forEach(t=>t.stop());
    video.srcObject = null;
    video.hidden = true;
    tools.replaceChildren();
  }
  function close() {
    if (disposed) return;
    disposed = true;
    stop();
    observer.disconnect();
    document.removeEventListener("visibilitychange", hidden);
    dialog.close();
    dialog.remove();
  }
  function hidden() { if (document.hidden) close(); }
  const parent = input.closest('dialog,[role="dialog"]');
  const observer = new MutationObserver(() => {
    if (!input.isConnected || (parent?.tagName==="DIALOG" && !parent.open)) close();
  });
  function fail() {
    stop();
    status.textContent = "Camera unavailable. Check camera permission or close and enter the batch manually.";
    retry.hidden = false;
  }
  async function start() {
    apply.hidden = retry.hidden = true;
    output.textContent = "";
    video.hidden = false;
    status.textContent = "Center one batch QR code or barcode. Avoid reflections.";
    try {
      stream = await openCamera();
      if (disposed) return stop();
      video.srcObject = stream;
      await video.play();
      if (disposed) return stop();
      cameraTools(tools, stream);
      stopScan = watchCodes(video, value => {
        stop();
        retry.hidden = false;
        const code = value.trim();
        if (!code || code.length > input.maxLength || /[\u0000-\u001f]|^([a-z]+:\/\/|DOC1\||DENT1\||\{)/i.test(code)) {
          status.textContent = "Use a short, single-line lot or batch code.";
          return;
        }
        output.textContent = code;
        status.textContent = "Check that this is the lot number, not the product number.";
        apply.hidden = false;
        apply.focus();
      }, fail);
    } catch { if (!disposed) fail(); }
  }
  dialog.querySelector(".scanHead button").onclick = close;
  dialog.onclose = close;
  retry.onclick = start;
  apply.onclick = () => {
    if (!input.isConnected || !output.textContent) return close();
    input.value = output.textContent;
    input.dispatchEvent(new Event("input",{bubbles:true}));
    input.dispatchEvent(new Event("change",{bubbles:true}));
    close();
    input.focus();
  };
  document.body.append(dialog);
  dialog.showModal();
  observer.observe(document.body, {subtree:true,childList:true,attributes:true,attributeFilter:["open"]});
  document.addEventListener("visibilitychange", hidden);
  start();
}
