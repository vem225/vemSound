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

type Phase = "idle" | "checking" | "latest" | "found" | "downloading" | "installing" | "error";

const APP_VERSION = "0.2.0";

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
      setMessage("Проверка обновлений работает в приложении vemSound.");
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
      setMessage(errorText(error, "Не удалось проверить обновления."));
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
      `vemSound ${info.latestVersion}: начинаю загрузку`,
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
      setMessage(errorText(error, "Не удалось скачать обновление."));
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
      <h2>Обновления</h2>
      <p className="muted">
        Текущая версия: <span className="mono">{APP_VERSION}</span>. Проверка идёт по GitHub Releases проекта.
      </p>

      <div className="update-row">
        <button type="button" className="btn primary" disabled={busy} onClick={() => void check()}>
          {phase === "checking" ? "Проверяю..." : "Проверить обновления"}
        </button>
        {info?.releaseUrl && (
          <button type="button" className="btn" disabled={busy} onClick={() => void openRelease()}>
            Открыть на GitHub
          </button>
        )}
      </div>

      {phase === "latest" && info && (
        <p className="notice good">У тебя последняя версия: {info.latestVersion}.</p>
      )}

      {phase === "found" && info && (
        <>
          <p className="notice">
            Доступна версия {info.latestVersion}
            {info.assetSize ? ` · ${formatMb(info.assetSize)}` : ""}.
          </p>
          {info.notes && <pre className="update-notes">{info.notes}</pre>}
          {isAndroid() ? (
            <p className="hint">
              На Android обновление скачивается в браузере с GitHub: нажми «Открыть на GitHub», скачай APK и установи его
              поверх старой версии.
            </p>
          ) : (
            <button
              type="button"
              className="btn primary"
              disabled={busy || !info.assetUrl}
              onClick={() => void downloadAndInstall()}
            >
              {info.assetUrl ? `Скачать и установить ${info.latestVersion}` : "Нет установщика для твоей системы"}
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
            <p className="muted">Бесплатный лёгкий плеер для Windows и Android. Открытый код, лицензия MIT.</p>
          </div>
        </div>
        <div className="about-grid">
          <div>
            <span className="about-key">Интерфейс</span>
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

      <UpdateSection />

      <section className="card">
        <h2>Тексты и обложки</h2>
        <p className="muted">
          Тексты песен берутся из открытой базы LRCLIB (lrclib.net), синхронизированные строки подсвечиваются по ходу
          песни. Обложки, если их нет в файле, ищутся через публичный поиск iTunes, запасной вариант — Deezer. Всё это
          бесплатно и без ключей API.
        </p>
      </section>

      <section className="card">
        <h2>Правовая информация</h2>
        <p className="muted">
          Краткая версия уведомления. Полный текст — в файле DISCLAIMER.md в репозитории проекта.
        </p>
        <ul className="plain-list">
          <li>vemSound не хранит и не распространяет чужую музыку.</li>
          <li>Приложение не даёт доступа к каталогам и библиотекам произведений.</li>
          <li>Пользователь сам загружает файлы и указывает ссылки на источники.</li>
          <li>Онлайн-загрузка работает только по прямым ссылкам на аудиофайлы и из каталога Internet Archive с открытыми лицензиями.</li>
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
        <h2>Ссылки</h2>
        <p>
          <a href="https://github.com/vem225/vemSound" target="_blank" rel="noreferrer">
            github.com/vem225/vemSound
          </a>
        </p>
      </section>
    </div>
  );
}
