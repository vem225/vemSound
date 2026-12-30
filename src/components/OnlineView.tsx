import { useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import type { Track } from "../lib/audio";
import { trackFromPath } from "../lib/tracks";
import { useLanguage } from "../contexts/LanguageContext";

type DownloadResult = { path: string; fileName: string };

type Props = {
  onTrackAdded: (track: Track) => void;
};

function errorText(error: unknown, fallback: string): string {
  return typeof error === "string" ? error : fallback;
}

export function OnlineView({ onTrackAdded }: Props) {
  const { t } = useLanguage();
  const [url, setUrl] = useState("");
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkMessage, setLinkMessage] = useState<string | null>(null);

  const submitLink = async () => {
    const value = url.trim();
    if (!value || linkBusy) return;
    if (!isTauri()) {
      setLinkMessage(t("online.onlyApp"));
      return;
    }
    setLinkBusy(true);
    setLinkMessage(null);
    try {
      const result = await invoke<DownloadResult>("download_track", { url: value });
      onTrackAdded(trackFromPath(result.path, result.fileName, "download"));
      setLinkMessage(t("online.done", { name: result.fileName }));
      setUrl("");
    } catch (error) {
      setLinkMessage(errorText(error, t("online.fail")));
    } finally {
      setLinkBusy(false);
    }
  };

  return (
    <div className="online">
      <section className="card">
        <h2>{t("online.downloadTitle")}</h2>
        <p className="muted">{t("online.downloadText")}</p>
        <div className="url-row">
          <input
            type="url"
            placeholder={t("online.urlPlaceholder")}
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void submitLink();
            }}
          />
          <button type="button" className="btn primary" disabled={linkBusy || !url.trim()} onClick={() => void submitLink()}>
            {linkBusy ? t("online.downloading") : t("online.download")}
          </button>
        </div>
        {linkMessage && <p className="notice">{linkMessage}</p>}
      </section>

      <section className="card muted-card">
        <h2>{t("online.supported")}</h2>
        <ul className="plain-list">
          <li>{t("online.supported.direct")}</li>
          <li>{t("online.supported.limit")}</li>
          <li>{t("online.supported.noPages")}</li>
        </ul>
      </section>
    </div>
  );
}
