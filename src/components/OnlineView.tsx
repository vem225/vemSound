import { useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import type { Track } from "../lib/audio";
import { formatSize, trackFromPath } from "../lib/tracks";

type DownloadResult = { path: string; fileName: string };

type ArchiveItem = {
  identifier: string;
  title: string;
  creator: string;
  downloads: number;
};

type ArchiveTrack = {
  name: string;
  url: string;
  size?: number;
  format: string;
};

type Props = {
  onTrackAdded: (track: Track) => void;
};

type Tab = "link" | "catalog";

function errorText(error: unknown, fallback: string): string {
  return typeof error === "string" ? error : fallback;
}

export function OnlineView({ onTrackAdded }: Props) {
  const [tab, setTab] = useState<Tab>("link");

  // Direct link tab
  const [url, setUrl] = useState("");
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkMessage, setLinkMessage] = useState<string | null>(null);

  // Catalog tab
  const [query, setQuery] = useState("");
  const [searchBusy, setSearchBusy] = useState(false);
  const [items, setItems] = useState<ArchiveItem[] | null>(null);
  const [activeItem, setActiveItem] = useState<ArchiveItem | null>(null);
  const [files, setFiles] = useState<ArchiveTrack[] | null>(null);
  const [filesBusy, setFilesBusy] = useState(false);
  const [catalogMessage, setCatalogMessage] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);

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

  const search = async () => {
    const value = query.trim();
    if (!value || searchBusy) return;
    if (!isTauri()) {
      setCatalogMessage("Каталог работает в приложении vemSound.");
      return;
    }
    setSearchBusy(true);
    setCatalogMessage(null);
    setActiveItem(null);
    setFiles(null);
    try {
      const found = await invoke<ArchiveItem[]>("search_archive", { query: value });
      setItems(found);
      if (found.length === 0) setCatalogMessage("Ничего не нашлось. Попробуй другой запрос на английском.");
    } catch (error) {
      setCatalogMessage(errorText(error, "Каталог сейчас недоступен."));
    } finally {
      setSearchBusy(false);
    }
  };

  const openItem = async (item: ArchiveItem) => {
    setActiveItem(item);
    setFiles(null);
    setFilesBusy(true);
    setCatalogMessage(null);
    try {
      const tracks = await invoke<ArchiveTrack[]>("list_archive_tracks", { identifier: item.identifier });
      setFiles(tracks);
      if (tracks.length === 0) setCatalogMessage("В этом альбоме нет аудиофайлов.");
    } catch (error) {
      setCatalogMessage(errorText(error, "Не удалось открыть альбом."));
    } finally {
      setFilesBusy(false);
    }
  };

  const downloadArchive = async (item: ArchiveItem, file: ArchiveTrack) => {
    if (downloading) return;
    setDownloading(file.name);
    setCatalogMessage(null);
    try {
      const result = await invoke<DownloadResult>("download_archive_track", {
        identifier: item.identifier,
        name: file.name,
      });
      onTrackAdded(trackFromPath(result.path, result.fileName, "archive"));
      setCatalogMessage(`Готово: ${result.fileName} добавлен в «Мою музыку».`);
    } catch (error) {
      setCatalogMessage(errorText(error, "Не удалось скачать файл."));
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div className="online">
      <div className="tabs">
        <button type="button" className={tab === "link" ? "tab active" : "tab"} onClick={() => setTab("link")}>
          По ссылке
        </button>
        <button type="button" className={tab === "catalog" ? "tab active" : "tab"} onClick={() => setTab("catalog")}>
          Каталог свободной музыки
        </button>
      </div>

      {tab === "link" && (
        <>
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
        </>
      )}

      {tab === "catalog" && (
        <>
          <section className="card">
            <h2>Internet Archive: свободная музыка</h2>
            <p className="muted">
              Поиск по аудиозаписям с открытыми лицензиями (Creative Commons и общественное достояние). Найди исполнителя
              или альбом, открой запись и скачай трек.
            </p>
            <div className="url-row">
              <input
                type="search"
                placeholder="Например: jazz, blues, piano"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void search();
                }}
              />
              <button type="button" className="btn primary" disabled={searchBusy || !query.trim()} onClick={() => void search()}>
                {searchBusy ? "Ищу..." : "Найти"}
              </button>
            </div>
            {catalogMessage && <p className="notice">{catalogMessage}</p>}
          </section>

          {items && items.length > 0 && (
            <section className="card">
              <h2>Результаты</h2>
              <ul className="archive-list">
                {items.map((item) => (
                  <li key={item.identifier}>
                    <button
                      type="button"
                      className={activeItem?.identifier === item.identifier ? "archive-item active" : "archive-item"}
                      onClick={() => void openItem(item)}
                    >
                      <span className="archive-meta">
                        <span className="archive-title">{item.title}</span>
                        <span className="archive-creator">
                          {item.creator || "Без автора"} · скачиваний: {item.downloads}
                        </span>
                      </span>
                      <span className="archive-open">Треки</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {activeItem && (
            <section className="card">
              <h2>{activeItem.title}</h2>
              <p className="muted">{activeItem.creator || "Без автора"}</p>
              {filesBusy && <p className="hint">Загружаю список файлов...</p>}
              {files && files.length > 0 && (
                <ul className="archive-files">
                  {files.map((file) => (
                    <li key={file.name}>
                      <span className="archive-file-meta">
                        <span className="archive-title">{file.name}</span>
                        <span className="archive-creator">
                          {file.format}
                          {file.size ? ` · ${formatSize(file.size)}` : ""}
                        </span>
                      </span>
                      <button
                        type="button"
                        className="btn"
                        disabled={downloading !== null}
                        onClick={() => void downloadArchive(activeItem, file)}
                      >
                        {downloading === file.name ? "Качаю..." : "Скачать"}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
