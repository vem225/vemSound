import { useCallback, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { Track } from "../lib/audio";
import { trackFromPath } from "../lib/tracks";

type ArchiveItem = { identifier: string; title: string; creator: string; downloads: number };
type ArchiveTrack = { name: string; url: string; size?: number; format: string };

type ItemStatus = "pending" | "searching" | "downloading" | "done" | "notfound" | "error";

type Item = {
  id: string;
  line: string;
  artist: string;
  title: string;
  status: ItemStatus;
  source?: string;
  archiveTitle?: string;
  message?: string;
  track?: Track;
};

function parseLines(text: string): { artist: string; title: string; line: string }[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => {
      const parts = line.split(" - ");
      const artist = (parts[0] || "").trim();
      const title = (parts.slice(1).join(" - ") || "").trim();
      return { artist, title, line };
    });
}

export function ImportView() {
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const updateItem = useCallback((id: string, patch: Partial<Item>) => {
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }, []);

  const close = useCallback(() => {
    void getCurrentWindow().close();
  }, []);

  const handleFile = useCallback(
    async (file: File) => {
      if (busy) return;
      const text = await file.text();
      const parsed = parseLines(text);
      const initial: Item[] = parsed.map((entry, index) => ({
        id: `${index}`,
        line: entry.line,
        artist: entry.artist,
        title: entry.title,
        status: entry.title ? "pending" : "error",
        message: entry.title ? undefined : "Нет названия трека",
      }));
      setItems(initial);
      setMessage(null);
      if (!isTauri()) {
        setMessage("Импорт доступен только в приложении.");
        return;
      }
      setBusy(true);
      let ok = 0;
      let miss = 0;
      for (const entry of initial) {
        if (entry.status === "error") {
          miss++;
          continue;
        }
        const { id, artist, title } = entry;
        updateItem(id, { status: "searching" });
        try {

          const items = await invoke<ArchiveItem[]>("search_archive", {
            query: `${artist} ${title}`.trim(),
          });
          const first = items && items.length > 0 ? items[0] : null;
          if (!first) {
            updateItem(id, { status: "notfound", message: "Не найдено в каталоге" });
            miss++;
            continue;
          }
          const tracks = await invoke<ArchiveTrack[]>("list_archive_tracks", { identifier: first.identifier });
          const audio = tracks && tracks.length > 0 ? tracks[0] : null;
          if (!audio) {
            updateItem(id, { status: "notfound", message: "Нет аудиофайлов" });
            miss++;
            continue;
          }
          updateItem(id, { status: "downloading", source: audio.url, archiveTitle: first.title });
          const result = await invoke<{ path: string; fileName: string }>("download_archive_track", {
            identifier: first.identifier,
            name: audio.name,
          });
          const track = trackFromPath(result.path, result.fileName, "download");
          const newTrack: Track = { ...track, title: title || track.title, artist: artist || track.artist };
          updateItem(id, { status: "done", message: "Скачано", track: newTrack });
          await emit("import:completed", { tracks: [newTrack] });
          ok++;
        } catch (error) {
          const text = typeof error === "string" ? error : "Ошибка загрузки";
          updateItem(id, { status: "error", message: text });
          miss++;
        }
      }
      setBusy(false);
      setMessage(`Импортировано: ${ok} из ${initial.length}. Не найдено/ошибок: ${miss}.`);
    },
    [busy, updateItem],
  );

  const statusText = (status: ItemStatus): string => {
    switch (status) {
      case "pending":
        return "Ожидание";
      case "searching":
        return "Поиск";
      case "downloading":
        return "Скачивание";
      case "done":
        return "Готово";
      case "notfound":
        return "Не найдено";
      case "error":
        return "Ошибка";
    }
  };

  return (
    <div className="import-window">
      <div className="import-header">
        <h1>Импорт музыки из списка</h1>
        <p className="muted">Формат строк: Исполнитель - Название. Источник: Internet Archive (открытые коллекции).</p>
        <div className="import-actions">
          <label className="btn primary file-label">
            Выбрать txt
            <input
              type="file"
              accept=".txt,text/plain"
              hidden
              disabled={busy}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void handleFile(file);
                event.target.value = "";
              }}
            />
          </label>
          <button type="button" className="btn" onClick={close} disabled={busy}>
            Закрыть
          </button>
        </div>
        {message && <p className="notice">{message}</p>}
      </div>

      <div className="import-table-wrap">
        <table className="import-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Строка</th>
              <th>Исполнитель</th>
              <th>Название</th>
              <th>Статус</th>
              <th>Источник</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={6} className="import-empty">
                  Файл не выбран
                </td>
              </tr>
            ) : (
              items.map((item, index) => (
                <tr key={item.id} className={`import-row import-${item.status}`}>
                  <td>{index + 1}</td>
                  <td className="import-line">{item.line}</td>
                  <td>{item.artist || "—"}</td>
                  <td>{item.title || "—"}</td>
                  <td>
                    <span className="import-status">{statusText(item.status)}</span>
                    {item.message && <span className="import-message">{item.message}</span>}
                  </td>
                  <td className="import-source">
                    {item.source ? (
                      <a href={item.source} target="_blank" rel="noreferrer" title={item.source}>
                        {item.archiveTitle || item.source}
                      </a>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}