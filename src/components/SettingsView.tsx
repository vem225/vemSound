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
            <h2>vemSound 0.1.0</h2>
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
