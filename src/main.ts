import { LiveClinic } from "./live";
import {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  session,
  powerMonitor,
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
      clinic = new LiveClinic(
        local,
        join(app.getPath("userData"), "docisin.db"),
      );
      session.defaultSession.setPermissionCheckHandler(() => false);
      session.defaultSession.setPermissionRequestHandler((_, __, respond) =>
        respond(false),
      );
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
