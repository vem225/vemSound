import { useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { check } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { useLanguage } from "../contexts/LanguageContext";
import {
  COVER_SOURCES,
  DEFAULT_COVER_SOURCES,
  DEFAULT_LYRICS_SOURCES,
  LYRICS_SOURCES,
  type SourceOption,
} from "../lib/sources";

type Phase = "idle" | "checking" | "latest" | "found" | "downloading" | "installing" | "error";

const APP_VERSION = "0.3.7";

type NativeUpdate = {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  notes: string;
  releaseUrl: string;
  assetUrl: string | null;
  assetName: string | null;
  assetSize: number | null;
};

function isAndroid(): boolean {
  return /Android/i.test(navigator.userAgent);
}

function errorText(error: unknown, fallback: string): string {
  return typeof error === "string" ? error : fallback;
}

function UpdateSection() {
  const { t } = useLanguage();
  const [phase, setPhase] = useState<Phase>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [latestVersion, setLatestVersion] = useState<string | null>(null);
  const [apkUrl, setApkUrl] = useState<string | null>(null);

  const checkUpdate = async () => {
    if (phase === "checking" || phase === "downloading" || phase === "installing") return;
    if (!isTauri()) {
      setPhase("error");
      setMessage(t("online.onlyApp"));
      return;
    }
    setPhase("checking");
    setMessage(null);
    setProgress(null);
    try {
      if (isAndroid()) {
        // Android has no in-app installer: check GitHub directly and open the APK link.
        const update = await invoke<NativeUpdate>("check_update");
        if (update.hasUpdate) {
          setLatestVersion(update.latestVersion);
          setApkUrl(update.assetUrl);
          setPhase("found");
        } else {
          setLatestVersion(update.latestVersion);
          setPhase("latest");
        }
        return;
      }
      const update = await check();
      if (update?.available) {
        setLatestVersion(update.version);
        setPhase("found");
      } else {
        setPhase("latest");
      }
    } catch (error) {
      setPhase("error");
      setMessage(errorText(error, t("online.fail")));
    }
  };

  const downloadAndInstall = async () => {
    if (phase !== "found") return;
    if (isAndroid()) {
      if (!apkUrl) {
        setMessage("В релизе нет APK-файла.");
        return;
      }
      try {
        await invoke("open_url", { url: apkUrl });
        setMessage("Загрузка APK открыта в браузере. После скачивания установи файл поверх старой версии.");
      } catch (error) {
        setMessage(errorText(error, t("online.fail")));
      }
      return;
    }
    setPhase("downloading");
    setMessage(null);
    setProgress(0);
    try {
      const update = await check();
      if (!update?.available) {
        setPhase("latest");
        return;
      }
      await update.downloadAndInstall((event) => {
        if (event.event === "Started") {
          setProgress(0);
        } else if (event.event === "Progress") {
          const chunk = event.data.chunkLength ?? 0;
          setProgress((prev) => (prev === null ? chunk : prev + chunk));
        } else if (event.event === "Finished") {
          setProgress(100);
        }
      });
      setPhase("installing");
      await relaunch();
    } catch (error) {
      setPhase("error");
      setMessage(errorText(error, t("online.fail")));
    }
  };

  const busy = phase === "checking" || phase === "downloading" || phase === "installing";
  const android = isAndroid();

  return (
    <section className="card">
      <h2>{t("settings.checkUpdates")}</h2>
      <p className="muted">
        {t("settings.version")}: <span className="mono">{APP_VERSION}</span>.
      </p>

      <div className="update-row">
        <button type="button" className="btn primary" disabled={busy} onClick={() => void checkUpdate()}>
          {phase === "checking" ? t("settings.checking") : t("settings.checkUpdates")}
        </button>
      </div>

      {phase === "latest" && (
        <p className="notice good">{t("settings.latest", { v: latestVersion || APP_VERSION })}</p>
      )}

      {phase === "found" && latestVersion && (
        <>
          <p className="notice">{t("settings.available", { v: latestVersion })}</p>
          {android ? (
            <>
              <p className="hint">{t("settings.androidHint")}</p>
              <div className="update-row">
                <button type="button" className="btn primary" onClick={() => void downloadAndInstall()}>
                  {apkUrl ? `Скачать APK ${latestVersion}` : "Открыть релиз на GitHub"}
                </button>
              </div>
            </>
          ) : (
            <button type="button" className="btn primary" disabled={busy} onClick={() => void downloadAndInstall()}>
              {t("settings.downloadInstall", { v: latestVersion })}
            </button>
          )}
        </>
      )}

      {(phase === "downloading" || phase === "installing") && (
        <div className="update-progress">
          <div className="update-bar">
            <span style={{ width: `${progress ?? 8}%` }} className={progress === null ? "indeterminate" : ""} />
          </div>
          <span className="hint">
            {phase === "installing" ? "Перезапуск…" : `Загружено ${progress ?? 0}%`}
          </span>
        </div>
      )}

      {message && <p className="notice">{message}</p>}
    </section>
  );
}

type SourcesProps = {
  lyricsSources: string[];
  coverSources: string[];
  onLyricsSources: (ids: string[]) => void;
  onCoverSources: (ids: string[]) => void;
};

function SourcePicker({
  options,
  selected,
  defaults,
  onChange,
}: {
  options: SourceOption[];
  selected: string[];
  defaults: string[];
  onChange: (ids: string[]) => void;
}) {
  const toggle = (id: string) => {
    onChange(selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]);
  };
  return (
    <>
      <ul className="source-list">
        {options.map((option) => {
          const active = selected.includes(option.id);
          return (
            <li key={option.id}>
              <button
                type="button"
                className={active ? "source-item active" : "source-item"}
                aria-pressed={active}
                onClick={() => toggle(option.id)}
              >
                <span className="source-check" aria-hidden="true">
                  {active ? "✓" : ""}
                </span>
                <span className="source-meta">
                  <span className="source-name">{option.name}</span>
                  <span className="source-note">{option.note}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="update-row">
        <button type="button" className="btn small" onClick={() => onChange([...defaults])}>
          Вернуть по умолчанию
        </button>
        {selected.length === 0 && <span className="hint">Не выбран ни один источник — поиск отключён.</span>}
      </div>
    </>
  );
}

export function SettingsView({ lyricsSources, coverSources, onLyricsSources, onCoverSources }: SourcesProps) {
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
        <h2>Горячие клавиши</h2>
        <ul className="hotkey-list">
          {(
            [
              ["Пробел", "Играть или пауза"],
              ["← / →", "Назад или вперёд на 5 секунд"],
              ["↑ / ↓", "Громкость тише или громче"],
              ["N / P", "Следующий или предыдущий трек"],
              ["M", "Выключить или включить звук"],
              ["/", "Поиск в медиатеке"],
              ["Esc", "Закрыть окно «Сейчас играет»"],
            ] as const
          ).map(([key, label]) => (
            <li key={key}>
              <kbd>{key}</kbd>
              <span>{label}</span>
            </li>
          ))}
        </ul>
        <p className="hint">
          Мини-плеер включается кнопкой с маленьким окном в панели плеера. Он остаётся поверх других окон. Значок в
          трее управляет музыкой, когда окно свёрнуто.
        </p>
      </section>

      <section className="card">
        <h2>{t("settings.textsCovers")}</h2>
        <p className="muted">
          Тексты и обложки ищутся по включённым источникам сверху вниз: если первый не нашёл, пробуется следующий.
          Синхронизированные строки подсвечиваются по ходу песни. Если строки отстают или спешат, сдвинь их кнопками
          «−0,5с» и «+0,5с» в окне «Сейчас играет». Теги и обложки из файлов всегда в приоритете. Всё бесплатно и без
          ключей API.
        </p>
        <h3>Источники текстов</h3>
        <SourcePicker
          options={LYRICS_SOURCES}
          selected={lyricsSources}
          defaults={DEFAULT_LYRICS_SOURCES}
          onChange={onLyricsSources}
        />
        <h3>Источники обложек</h3>
        <SourcePicker
          options={COVER_SOURCES}
          selected={coverSources}
          defaults={DEFAULT_COVER_SOURCES}
          onChange={onCoverSources}
        />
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
