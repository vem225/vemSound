import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { isTauri } from "@tauri-apps/api/core";

export async function openImportWindow(): Promise<void> {
  if (!isTauri()) return;
  const existing = await WebviewWindow.getByLabel("import");
  if (existing) {
    await existing.setFocus();
    return;
  }
  new WebviewWindow("import", {
    title: "Импорт музыки",
    url: "/?import=1",
    width: 960,
    height: 640,
    minWidth: 720,
    minHeight: 480,
    center: true,
  });
}