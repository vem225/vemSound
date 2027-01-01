import { invoke, isTauri } from "@tauri-apps/api/core";

export function isMobileDevice(): boolean {
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

/** Saves text to a file. Returns the name/path shown to the user, or null if cancelled. */
export async function saveTextFile(defaultName: string, content: string, mime = "application/json"): Promise<string | null> {
  if (isTauri() && !isMobileDevice()) {
    return await invoke<string | null>("save_text_file", { defaultName, content });
  }
  // On Android and in the browser: regular download through a blob link.
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = defaultName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return defaultName;
}
