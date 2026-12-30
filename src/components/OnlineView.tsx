import { useState } from "react";

async function requestDownload(url: string): Promise<string> {
  try {
    const { invoke, isTauri } = await import("@tauri-apps/api/core");
    if (!isTauri()) return "Загрузка работает в приложении vemSound, а не в браузере.";
    return await invoke<string>("download_track", { url });
  } catch (error) {
    return typeof error === "string" ? error : "Не удалось получить трек.";
  }
}

export function OnlineView() {
  const [url, setUrl] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const value = url.trim();
    if (!value || busy) return;
    setBusy(true);
    setMessage(null);
    setMessage(await requestDownload(value));
    setBusy(false);
  };

  return (
    <div className="online">
      <section className="card">
        <h2>Скачать трек по ссылке</h2>
        <p className="muted">
          Вставь ссылку на страницу или файл. Загрузчик пока не подключён: источники появятся, когда ты пришлёшь сайты.
        </p>
        <div className="url-row">
          <input
            type="url"
            placeholder="https://..."
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void submit();
            }}
          />
          <button type="button" className="btn primary" disabled={busy || !url.trim()} onClick={() => void submit()}>
            {busy ? "Ждём..." : "Скачать"}
          </button>
        </div>
        {message && <p className="notice">{message}</p>}
      </section>

      <section className="card muted-card">
        <h2>Как это будет работать</h2>
        <ul className="plain-list">
          <li>Ты указываешь сайт-источник, я добавляю правило загрузки в Rust-ядро.</li>
          <li>Каждый источник можно включить или выключить в настройках.</li>
          <li>Скачанный файл попадает в «Мою музыку».</li>
        </ul>
        <p className="legal-note">
          Скачивай только то, что разрешено законом и правообладателем. Ответственность за скачанные файлы лежит на
          пользователе — подробности в разделе «О плеере».
        </p>
      </section>
    </div>
  );
}
