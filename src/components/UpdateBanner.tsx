import { useEffect, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

type UpdateInfo = {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  notes: string;
  releaseUrl: string;
  assetUrl: string | null;
  assetName: string | null;
  assetSize: number | null;
};

type UpdateProgress = {
  downloaded: number;
  total: number | null;
  done: boolean;
};

const SKIP_KEY = "vemsound.skipUpdate";

function isAndroid(): boolean {
  return /Android/i.test(navigator.userAgent);
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

function errorText(error: unknown, fallback: string): string {
  return typeof error === "string" ? error : fallback;
}

/** Checks GitHub Releases at startup and offers a one-click update. */
export function UpdateBanner({ onOpenSettings }: { onOpenSettings: () => void }) {
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [hidden, setHidden] = useState(false);
  const [phase, setPhase] = useState<"idle" | "downloading" | "installing" | "opened" | "error">("idle");
  const [progress, setProgress] = useState<UpdateProgress | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const unlistenRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!isTauri()) return;
    let cancelled = false;
    invoke<UpdateInfo>("check_update")
      .then((result) => {
        if (cancelled || !result.hasUpdate) return;
        let skipped = "";
        try {
          skipped = localStorage.getItem(SKIP_KEY) ?? "";
        } catch {
          // storage may be unavailable; still show the banner
        }
        if (skipped === result.latestVersion) return;
        setInfo(result);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      unlistenRef.current?.();
    };
  }, []);

  if (!info || hidden) return null;

  const busy = phase === "downloading" || phase === "installing";
  const percent =
    progress && progress.total && progress.total > 0
      ? Math.min(100, Math.round((progress.downloaded / progress.total) * 100))
      : null;

  const dismiss = () => {
    try {
      localStorage.setItem(SKIP_KEY, info.latestVersion);
    } catch {
      // ignore storage errors
    }
    setHidden(true);
  };

  const startUpdate = async () => {
    if (busy) return;
    setMessage(null);
    setProgress(null);
    if (isAndroid()) {
      try {
        await invoke("open_url", { url: info.releaseUrl });
        setPhase("opened");
      } catch (error) {
        setPhase("error");
        setMessage(errorText(error, "Не удалось открыть браузер."));
      }
      return;
    }
    if (!info.assetUrl) {
      setPhase("error");
      setMessage("В релизе нет установщика для твоей системы.");
      return;
    }
    setPhase("downloading");
    try {
      if (!unlistenRef.current) {
        unlistenRef.current = await listen<UpdateProgress>("update-progress", (event) => {
          setProgress(event.payload);
        });
      }
      const path = await invoke<string>("download_update", {
        url: info.assetUrl,
        fileName: info.assetName,
      });
      setPhase("installing");
      await invoke("install_update", { path });
    } catch (error) {
      setPhase("error");
      setMessage(errorText(error, "Не удалось установить обновление."));
    }
  };

  return (
    <div className="update-banner" role="status">
      <div className="update-banner-main">
        <span className="update-banner-dot" aria-hidden="true" />
        <span className="update-banner-text">
          Доступна версия <strong>{info.latestVersion}</strong>. Музыка и плейлисты сохранятся.
        </span>
        <div className="update-banner-actions">
          <button type="button" className="btn primary small" disabled={busy} onClick={() => void startUpdate()}>
            {phase === "downloading"
              ? percent !== null
                ? `Загрузка ${percent}%`
                : "Загрузка…"
              : phase === "installing"
                ? "Установка…"
                : isAndroid()
                  ? "Скачать APK"
                  : "Обновить"}
          </button>
          <button type="button" className="btn small" disabled={busy} onClick={onOpenSettings}>
            Подробнее
          </button>
          {!busy && (
            <button type="button" className="icon-btn" title="Скрыть" aria-label="Скрыть уведомление" onClick={dismiss}>
              ×
            </button>
          )}
        </div>
      </div>
      {phase === "downloading" && progress && (
        <span className="update-banner-progress">
          {formatMb(progress.downloaded)}
          {progress.total ? ` из ${formatMb(progress.total)}` : ""}
        </span>
      )}
      {phase === "installing" && <span className="update-banner-progress">Запускаю установщик и закрываю плеер…</span>}
      {phase === "opened" && <span className="update-banner-progress">Ссылка открыта в браузере.</span>}
      {message && <span className="update-banner-progress error">{message}</span>}
    </div>
  );
}
