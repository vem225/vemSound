import { useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import type { Track } from "../lib/audio";
import { trackFromPath } from "../lib/tracks";

type DownloadResult = { path: string; fileName: string };

type Props = {
  onTrackAdded: (track: Track) => void;
};

function errorText(error: unknown, fallback: string): string {
  return typeof error === "string" ? error : fallback;
}

export function OnlineView({ onTrackAdded }: Props) {
  const [url, setUrl] = useState("");
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkMessage, setLinkMessage] = useState<string | null>(null);

  const submitLink = async () => {
    const value = url.trim();
    if (!value || linkBusy) return;
    if (!isTauri()) {
      setLinkMessage("Загрузка работает в приложении vemSound, а не в браузере.");
      return;
    }
    setLinkBusy(true);
    setLinkMessage(null);
    try {
      const result = await invoke<DownloadResult>("download_track", { url: value });
      onTrackAdded(trackFromPath(result.path, result.fileName, "download"));
      setLinkMessage(`Готово: ${result.fileName} добавлен в «Мою музыку».`);
      setUrl("");
    } catch (error) {
      setLinkMessage(errorText(error, "Не удалось скачать файл."));
    } finally {
      setLinkBusy(false);
    }
  };

  return (
    <div className="online">
      <section className="card">
        <h2>Скачать по прямой ссылке</h2>
        <p className="muted">
          Вставь прямую ссылку на аудиофайл (MP3, FLAC, OGG, OPUS, WAV, M4A). Файл сохранится в папку «Музыка /
          vemSound» и появится в библиотеке. Скачивай только то, что разрешено законом или правообладателем.
        </p>
        <div className="url-row">
          <input
            type="url"
            placeholder="https://example.com/track.mp3"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void submitLink();
            }}
          />
          <button type="button" className="btn primary" disabled={linkBusy || !url.trim()} onClick={() => void submitLink()}>
            {linkBusy ? "Качаю..." : "Скачать"}
          </button>
        </div>
        {linkMessage && <p className="notice">{linkMessage}</p>}
      </section>

      <section className="card muted-card">
        <h2>Что поддерживается</h2>
        <ul className="plain-list">
          <li>Прямые ссылки http и https на аудиофайлы.</li>
          <li>Ограничение размера — 150 МБ на файл.</li>
          <li>Ссылки на страницы и пиратские сайты не поддерживаются.</li>
        </ul>
      </section>
    </div>
  );
}
