// Run on macOS with Chrome and iconutil to refresh the native app icons.
const { chromium } = require("playwright-core");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const svg = fs.readFileSync("icons/docisin.svg", "utf8");
const set = "build/DocIsIn.iconset";
async function render() {
  fs.mkdirSync(set, { recursive: true });
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage();
    async function png(size, padding = 0) {
      const data = await page.evaluate(
        async ({ svg, size, padding }) => {
          const image = new Image();
          image.src =
            "data:image/svg+xml;charset=utf-8," +
            encodeURIComponent(
              svg.replace("<svg ", '<svg width="1024" height="1024" '),
            );
          await image.decode();
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = size;
          const ctx = canvas.getContext("2d");
          const edge = Math.round(size * padding);
          if (padding) {
            ctx.shadowColor = "#06273242";
            ctx.shadowOffsetY = size * 0.018;
            ctx.shadowBlur = size * 0.035;
          }
          ctx.drawImage(image, edge, edge, size - edge * 2, size - edge * 2);
          return canvas.toDataURL().split(",")[1];
        },
        { svg, size, padding },
      );
      return Buffer.from(data, "base64");
    }
    for (const n of [16, 32, 128, 256, 512]) {
      for (const scale of [1, 2])
        fs.writeFileSync(
          set + "/icon_" + n + "x" + n + (scale === 2 ? "@2x" : "") + ".png",
          await png(n * scale, 0.09765),
        );
    }
    execFileSync("iconutil", ["-c", "icns", set, "-o", "icons/docisin.icns"]);
    const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];
    const dir = Buffer.alloc(6 + 16 * sizes.length);
    dir.writeUInt16LE(1, 2);
    dir.writeUInt16LE(sizes.length, 4);
    let offset = dir.length;
    const images = [];
    for (const [i, n] of sizes.entries()) {
      const data = await png(n);
      const pos = 6 + i * 16;
      dir[pos] = dir[pos + 1] = n % 256;
      dir.writeUInt16LE(1, pos + 4);
      dir.writeUInt16LE(32, pos + 6);
      dir.writeUInt32LE(data.length, pos + 8);
      dir.writeUInt32LE(offset, pos + 12);
      offset += data.length;
      images.push(data);
    }
    fs.writeFileSync("icons/docisin.ico", Buffer.concat([dir, ...images]));
    fs.writeFileSync("public/docisin.png", images.at(-1));
  } finally {
    await browser.close();
  }
}
render();
