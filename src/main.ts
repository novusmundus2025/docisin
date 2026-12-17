import { readFile, writeFile, rename, rm } from "node:fs/promises";
import { LiveClinic } from "./live";
import {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  session,
  powerMonitor,
  safeStorage,
} from "electron";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Clinic } from "./clinic";
let clinic: LiveClinic;
if (!app.requestSingleInstanceLock()) app.quit();
else
  app
    .whenReady()
    .then(() => {
      const file = join(__dirname, "../dist/index.html");
      const local = new Clinic(
        join(app.getPath("userData"), "docisin.db"),
        (restore) => {
          const filters = [{ name: "DocIsIn backup", extensions: ["docisin"] }];
          return restore
            ? dialog.showOpenDialogSync({
                filters,
                properties: ["openFile"],
              })?.[0]
            : dialog.showSaveDialogSync({
                filters,
                defaultPath: "Clinic-" + Date.now() + ".docisin",
              });
        },
      );
      const pairedFile = join(app.getPath("userData"), "paired-clinics.bin");
      clinic = new LiveClinic(
        local,
        join(app.getPath("userData"), "docisin.db"),
        {
          async load() {
            const bytes = await readFile(pairedFile);
            return (await safeStorage.decryptStringAsync(bytes)).result;
          },
          async save(data) {
            if (data === "[]") {
              await rm(pairedFile, { force: true });
              return;
            }
            if (!(await safeStorage.isAsyncEncryptionAvailable()))
              throw Error("Device storage unavailable");
            const bytes = await safeStorage.encryptStringAsync(data);
            await writeFile(pairedFile + ".new", bytes, { mode: 0o600 });
            await rename(pairedFile + ".new", pairedFile);
          },
        },
      );
      const localPage = pathToFileURL(file).href;
      session.defaultSession.setPermissionCheckHandler((contents, permission, _, details) =>
        permission === "media" && contents === win.webContents &&
        contents.getURL() === localPage && details.mediaType === "video"
      );
      session.defaultSession.setPermissionRequestHandler((contents, permission, respond, details) => {
        const video = permission === "media" && contents === win.webContents &&
          contents.getURL() === localPage && details.isMainFrame &&
          details.requestingUrl === localPage && "mediaTypes" in details &&
          details.mediaTypes?.length === 1 && details.mediaTypes[0] === "video";
        respond(!!video);
      });
      session.defaultSession.webRequest.onBeforeRequest(
        { urls: ["http://*/*", "https://*/*", "ws://*/*", "wss://*/*"] },
        (_, cb) => cb({ cancel: true }),
      );
      const icon = join(__dirname, "../dist/docisin.png");
      if (!app.isPackaged) app.dock?.setIcon(icon);
      const win = new BrowserWindow({
        icon,
        width: 1160,
        height: 800,
        minWidth: 880,
        minHeight: 680,
        autoHideMenuBar: true,
        backgroundColor: "#f7fafb",
        webPreferences: {
          preload: join(__dirname, "preload.js"),
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
        },
      });
      const lock = () => {
        clinic.lock();
        if (!win.isDestroyed()) win.webContents.reloadIgnoringCache();
      };
      powerMonitor.on("lock-screen", lock);
      powerMonitor.on("suspend", lock);
      win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      win.webContents.on("will-navigate", (e) => e.preventDefault());
      win.webContents.on("did-start-loading", () => clinic.lock());
      ipcMain.handle("clinic", (event, request) => {
        if (
          event.senderFrame !== win.webContents.mainFrame ||
          event.senderFrame.url !== pathToFileURL(file).href
        )
          throw Error("Invalid request");

        return clinic.run(request);
      });
      return win.loadFile(file);
    })
    .catch(() => {
      dialog.showErrorBox(
        "DocIsIn",
        "Could not open your clinic. Preserve the data folder and check the database before continuing.",
      );
      app.quit();
    });
app.on("window-all-closed", () => app.quit());
app.on("will-quit", () => clinic?.close());
