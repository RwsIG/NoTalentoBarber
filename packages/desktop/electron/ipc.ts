import { ipcMain, dialog, Notification, type BrowserWindow, type IpcMainInvokeEvent } from "electron";
import fs from "node:fs/promises";
import path from "node:path";

// Starter IPC handlers backing window.electronAPI (see preload.ts and
// packages/web/src/web/lib/desktop.ts). Fully editable — change, remove, or add
// handlers to fit the app; keep the preload methods and web types in sync.
// openExternal and onDeepLink come from @runablehq/managed-auth (wired in
// preload.ts), not from here.
//
// SEGURANÇA: antes, fs:read e fs:write aceitavam QUALQUER caminho vindo da página.
// Uma falha de XSS no site viraria leitura/escrita de arquivos do computador
// (chaves SSH, startup scripts...). Agora só são aceitos arquivos que o próprio usuário
// escolheu numa janela de diálogo do sistema, e só por quem é o nosso app.

const MAX_FILE_BYTES = 10 * 1024 * 1024;
/** Caminhos que o usuário escolheu nos diálogos (uso único por escolha). */
const approvedRead = new Set<string>();
const approvedWrite = new Set<string>();

function fromOurWindow(event: IpcMainInvokeEvent, getWindow: () => BrowserWindow | null) {
  const win = getWindow();
  if (!win || event.sender !== win.webContents) throw new Error("Origem não autorizada.");
  const url = event.senderFrame?.url ?? "";
  const mainUrl = win.webContents.getURL();
  let approved = false;
  try { approved = event.senderFrame === win.webContents.mainFrame &&
    (url === mainUrl || new URL(url).origin === new URL(process.env.WEBSITE_URL ?? "http://localhost:4200").origin); } catch { /* deny */ }
  if (!approved) {
    throw new Error("Origem não autorizada.");
  }
}

export function registerIpcHandlers(getWindow: () => BrowserWindow | null) {
  // Dialog — a página só escolhe título/filtros; propriedades perigosas são ignoradas
  ipcMain.handle("dialog:open", async (event, opts) => {
    fromOurWindow(event, getWindow);
    const result = await dialog.showOpenDialog({
      title: typeof opts?.title === "string" ? opts.title.slice(0, 120) : undefined,
      filters: Array.isArray(opts?.filters) ? opts.filters : undefined,
      properties: ["openFile"],
    });
    if (result.canceled) return [];
    for (const file of result.filePaths) approvedRead.add(path.resolve(file));
    return result.filePaths;
  });

  ipcMain.handle("dialog:save", async (event, opts) => {
    fromOurWindow(event, getWindow);
    const result = await dialog.showSaveDialog({
      title: typeof opts?.title === "string" ? opts.title.slice(0, 120) : undefined,
      defaultPath: typeof opts?.defaultPath === "string" ? path.basename(opts.defaultPath) : undefined,
      filters: Array.isArray(opts?.filters) ? opts.filters : undefined,
    });
    if (result.canceled || !result.filePath) return null;
    approvedWrite.add(path.resolve(result.filePath));
    return result.filePath;
  });

  // File system — só caminhos aprovados pelo usuário
  ipcMain.handle("fs:read", async (event, filePath: string) => {
    fromOurWindow(event, getWindow);
    const resolved = path.resolve(String(filePath));
    if (!approvedRead.delete(resolved)) throw new Error("Arquivo não autorizado.");
    const stat = await fs.stat(resolved);
    if (!stat.isFile() || stat.size > MAX_FILE_BYTES) throw new Error("Arquivo inválido ou grande demais.");
    return fs.readFile(resolved, "utf-8");
  });

  ipcMain.handle("fs:write", async (event, filePath: string, data: string) => {
    fromOurWindow(event, getWindow);
    const resolved = path.resolve(String(filePath));
    if (!approvedWrite.delete(resolved)) throw new Error("Arquivo não autorizado.");
    if (typeof data !== "string" || data.length > MAX_FILE_BYTES) throw new Error("Conteúdo inválido.");
    await fs.writeFile(resolved, data, "utf-8");
  });

  // Notifications
  ipcMain.handle("notification:show", (event, title: string, body: string) => {
    fromOurWindow(event, getWindow);
    new Notification({ title: String(title).slice(0, 100), body: String(body).slice(0, 300) }).show();
  });

  // Window controls
  ipcMain.handle("window:minimize", () => getWindow()?.minimize());
  ipcMain.handle("window:maximize", () => {
    const win = getWindow();
    if (win?.isMaximized()) {
      win.unmaximize();
    } else {
      win?.maximize();
    }
  });
  ipcMain.handle("window:close", () => getWindow()?.close());
}
