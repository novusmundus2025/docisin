import { contextBridge, ipcRenderer } from "electron";
contextBridge.exposeInMainWorld("clinic", (request: unknown) =>
  ipcRenderer.invoke("clinic", request),
);
