import { useEffect, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useLanguage } from "../contexts/LanguageContext";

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

type Phase = "idle" | "checking" | "latest" | "found" | "downloading" | "installing" | "error";

const APP_VERSION = "0.3.0";

function isAndroid(): boolean {
  return /Android/i.test(navigator.userAgent);
}

function errorText(error: unknown, fallback: string): string {
  return typeof error === "string" ? error : fallback;
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

function UpdateSection() {
  const { t } = useLanguage();
  const [phase, setPhase] = useState<Phase>("idle");
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [progress, setProgress] = useState<UpdateProgress | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const logRef = useRef<HTMLDivElement>(null);

  const addLog = (line: string) => {
    setLog((prev) => [...prev, line].slice(-40));
  };

  useEffect(() => {
    if (!logRef.current) return;
    logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [log]);

  useEffect(() => {
    if (!isTauri()) return;
    let unlisten: (() => void) | null = null;
    void listen<UpdateProgress>("update-progress", (event) => {
      setProgress(event.payload);
    }).then((stop) => {
      unlisten = stop;
    });
    return () => {
      unlisten?.();
    };
  }, []);

  const check = async () => {
    if (phase === "checking" || phase === "downloading" || phase === "installing") return;
    if (!isTauri()) {
      setPhase("error");
      setMessage(t("online.onlyApp"));
      return;
    }
    setPhase("checking");
    setInfo(null);
    setMessage(null);
    setLog([]);
    setProgress(null);
    try {
      const result = await invoke<UpdateInfo>("check_update");
      setInfo(result);
      setPhase(result.hasUpdate ? "found" : "latest");
    } catch (error) {
      setPhase("error");
      setMessage(errorText(error, t("online.fail")));
    }
  };

  const openRelease = async () => {
    const url = info?.releaseUrl ?? "https://github.com/vem225/vemSound/releases";
    try {
      await invoke("open_url", { url });
    } catch (error) {
      setMessage(errorText(error, "Не удалось открыть браузер."));
    }
  };

  const downloadAndInstall = async () => {
    if (!info?.assetUrl) return;
    setPhase("downloading");
    setMessage(null);
    setProgress(null);
    setLog([
      `vemSound ${info.latestVersion}: ${t("online.downloading")}`,
      `Файл: ${info.assetName ?? "установщик"}`,
      `Источник: ${info.assetUrl}`,
    ]);
    try {
      const path = await invoke<string>("download_update", {
        url: info.assetUrl,
        fileName: info.assetName,
      });
      addLog(`Загрузка завершена: ${path}`);
      setPhase("installing");
      addLog("Запускаю установщик и закрываю плеер…");
      await invoke("install_update", { path });
    } catch (error) {
      setPhase("error");
      setMessage(errorText(error, t("online.fail")));
      addLog(`Ошибка: ${errorText(error, "неизвестная ошибка")}`);
    }
  };

  const busy = phase === "checking" || phase === "downloading" || phase === "installing";
  const percent =
    progress && progress.total && progress.total > 0
      ? Math.min(100, Math.round((progress.downloaded / progress.total) * 100))
      : null;

  return (
    <section className="card">
      <h2>{t("settings.checkUpdates")}</h2>
      <p className="muted">
        {t("settings.version")}: <span className="mono">{APP_VERSION}</span>.
      </p>

      <div className="update-row">
        <button type="button" className="btn primary" disabled={busy} onClick={() => void check()}>
          {phase === "checking" ? t("settings.checking") : t("settings.checkUpdates")}
        </button>
        {info?.releaseUrl && (
          <button type="button" className="btn" disabled={busy} onClick={() => void openRelease()}>
            {t("settings.openGithub")}
          </button>
        )}
      </div>

      {phase === "latest" && info && (
        <p className="notice good">{t("settings.latest", { v: info.latestVersion })}</p>
      )}

      {phase === "found" && info && (
        <>
          <p className="notice">
            {t("settings.available", { v: info.latestVersion })}
            {info.assetSize ? ` · ${formatMb(info.assetSize)}` : ""}.
          </p>
          {info.notes && <pre className="update-notes">{info.notes}</pre>}
          {isAndroid() ? (
            <p className="hint">
              {t("settings.androidHint")}
            </p>
          ) : (
            <button
              type="button"
              className="btn primary"
              disabled={busy || !info.assetUrl}
              onClick={() => void downloadAndInstall()}
            >
              {info.assetUrl ? t("settings.downloadInstall", { v: info.latestVersion }) : t("settings.noInstaller")}
            </button>
          )}
        </>
      )}

      {(phase === "downloading" || phase === "installing") && (
        <div className="update-progress">
          <div className="update-bar">
            <span style={{ width: `${percent ?? 8}%` }} className={percent === null ? "indeterminate" : ""} />
          </div>
          <span className="hint">
            {phase === "installing"
              ? "Установщик запущен…"
              : percent !== null
                ? `Загружено ${percent}%${progress?.total ? ` · ${formatMb(progress.downloaded)} из ${formatMb(progress.total)}` : ""}`
                : `Загружено ${progress ? formatMb(progress.downloaded) : "0 МБ"}`}
          </span>
        </div>
      )}

      {message && <p className="notice">{message}</p>}

      {log.length > 0 && (
        <div className="update-console" ref={logRef} aria-live="polite">
          {log.map((line, index) => (
            <div key={index} className="update-log-line">
              <span className="update-log-prefix">›</span> {line}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function SettingsView() {
  const { t, lang, setLang } = useLanguage();
  return (
    <div className="settings">
      <section className="card">
        <div className="about-head">
          <span className="brand-mark big" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          <div>
            <h2>vemSound {APP_VERSION}</h2>
            <p className="muted">{t("settings.about")}.</p>
          </div>
        </div>
        <div className="about-grid">
          <div>
            <span className="about-key">UI</span>
            <span>React 19, TypeScript 5, Vite 7</span>
          </div>
          <div>
            <span className="about-key">Приложение</span>
            <span>Tauri 2, Rust</span>
          </div>
          <div>
            <span className="about-key">Шрифт</span>
            <span>Geist, локально, без сети</span>
          </div>
          <div>
            <span className="about-key">Лицензия</span>
            <span>MIT</span>
          </div>
        </div>
      </section>

      <section className="card">
        <h2>{t("settings.language")}</h2>
        <div className="update-row">
          <button type="button" className={lang === "ru" ? "btn primary" : "btn"} onClick={() => setLang("ru")}>
            {t("settings.language.ru")}
          </button>
          <button type="button" className={lang === "en" ? "btn primary" : "btn"} onClick={() => setLang("en")}>
            {t("settings.language.en")}
          </button>
        </div>
      </section>

      <UpdateSection />

      <section className="card">
        <h2>{t("settings.textsCovers")}</h2>
        <p className="muted">
          Тексты песен берутся из открытой базы LRCLIB (lrclib.net), синхронизированные строки подсвечиваются по ходу
          песни. Обложки, если их нет в файле, ищутся через публичный поиск iTunes, запасной вариант — Deezer. Всё это
          бесплатно и без ключей API.
        </p>
      </section>

      <section className="card">
        <h2>{t("settings.legal")}</h2>
        <p className="muted">
          Краткая версия уведомления. Полный текст — в файле DISCLAIMER.md в репозитории проекта.
        </p>
        <ul className="plain-list">
          <li>vemSound не хранит и не распространяет чужую музыку.</li>
          <li>Приложение не даёт доступа к каталогам и библиотекам произведений.</li>
          <li>Пользователь сам загружает файлы и указывает ссылки на источники.</li>
          <li>Онлайн-загрузка работает только по прямым ссылкам на аудиофайлы.</li>
          <li>Пользователь отвечает за соблюдение авторских прав и законов своей страны.</li>
          <li>Скачивай только то, что разрешено правообладателем или законом.</li>
          <li>Приложение предоставляется «как есть», без гарантий.</li>
          <li>Обращения правообладателей принимаются в Issues репозитория.</li>
        </ul>
        <p className="legal-note">
          Это не юридическая консультация. Если проект начнёт расти, покажи документы юристу.
        </p>
      </section>

      <section className="card muted-card">
        <h2>{t("settings.links")}</h2>
        <p>
          <a href="https://github.com/vem225/vemSound" target="_blank" rel="noreferrer">
            github.com/vem225/vemSound
          </a>
        </p>
      </section>
    </div>
  );
}
