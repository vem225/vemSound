export type Lang = "ru" | "en";

const STORAGE_KEY = "vemsound.lang";

export const translations: Record<Lang, Record<string, string>> = {
  ru: {
    "app.title.library": "Моя музыка",
    "app.title.online": "Из интернета",
    "app.title.playlists": "Плейлисты",
    "app.title.queue": "Очередь",
    "app.title.equalizer": "Эквалайзер",
    "app.title.settings": "О плеере",
    "sidebar.library": "Моя музыка",
    "sidebar.online": "Из интернета",
    "sidebar.playlists": "Плейлисты",
    "sidebar.queue": "Очередь",
    "sidebar.equalizer": "Эквалайзер",
    "sidebar.settings": "О плеере",
    "sidebar.freeNoAds": "Бесплатно · без рекламы",
    "library.addTracks": "Добавить треки",
    "library.addFolder": "Добавить папку",
    "library.scanning": "Сканирую...",
    "library.search": "Поиск по названию, исполнителю, альбому",
    "library.empty.title": "Здесь пока тихо",
    "library.empty.text": "Добавь свою музыку — файлы или папку. При сканировании папки плеер читает теги, длительность и обложки. Всё остаётся на устройстве. Ненужный трек можно убрать из списка кнопкой «×».",
    "library.noResults.title": "Ничего не найдено",
    "library.noResults.text": "Попробуй другой запрос.",
    "library.noAudio": "В этой папке не нашлось аудиофайлов.",
    "library.added": "Добавлено треков: {n}.",
    "library.adding": "Добавляю...",
    "library.importingProgress": "Добавляю треки: {done} из {total}",
    "library.importDoneFailed": "Добавлено треков: {ok}. Не удалось: {failed}.",
    "library.scanProgress": "Обрабатываю: {done} из {total}",
    "library.scanFailed": "Не удалось просканировать папку.",
    "library.remove": "Удалить из медиатеки",
    "library.importList": "Импортировать список",
    "library.importing": "Импортирую...",
    "library.importDone": "Импортировано: {ok} из {total}. Не найдено: {miss}.",
    "library.importProgress": "Импортирую: {done} из {total}...",
    "library.importFailed": "Не удалось импортировать список.",
    "online.downloadTitle": "Скачать по прямой ссылке",
    "online.downloadText": "Вставь прямую ссылку на аудиофайл (MP3, FLAC, OGG, OPUS, WAV, M4A). Файл сохранится в папку «Музыка / vemSound» и появится в библиотеке. Скачивай только то, что разрешено законом или правообладателем.",
    "online.urlPlaceholder": "https://example.com/track.mp3",
    "online.download": "Скачать",
    "online.downloading": "Качаю...",
    "online.done": "Готово: {name} добавлен в «Мою музыку».",
    "online.fail": "Не удалось скачать файл.",
    "online.onlyApp": "Загрузка работает в приложении vemSound, а не в браузере.",
    "online.supported": "Что поддерживается",
    "online.supported.direct": "Прямые ссылки http и https на аудиофайлы.",
    "online.supported.limit": "Ограничение размера — 150 МБ на файл.",
    "online.supported.noPages": "Ссылки на страницы и пиратские сайты не поддерживаются.",
    "playlists.create": "Создать плейлист",
    "settings.about": "О плеере",
    "settings.version": "Текущая версия",
    "settings.checkUpdates": "Проверить обновления",
    "settings.checking": "Проверяю...",
    "settings.openGithub": "Открыть на GitHub",
    "settings.latest": "У тебя последняя версия: {v}.",
    "settings.available": "Доступна версия {v}",
    "settings.downloadInstall": "Скачать и установить {v}",
    "settings.noInstaller": "Нет установщика для твоей системы",
    "settings.androidHint": "На Android обновление скачивается в браузере с GitHub: нажми «Открыть на GitHub», скачай APK и установи его поверх старой версии.",
    "settings.language": "Язык",
    "settings.language.ru": "Русский",
    "settings.language.en": "English",
    "settings.textsCovers": "Тексты и обложки",
    "settings.legal": "Правовая информация",
    "settings.links": "Ссылки",
    "player.play": "Воспроизвести",
    "player.pause": "Пауза",
    "player.next": "Следующий",
    "player.prev": "Предыдущий",
    "common.close": "Закрыть",
  },
  en: {
    "app.title.library": "My music",
    "app.title.online": "From the internet",
    "app.title.playlists": "Playlists",
    "app.title.queue": "Queue",
    "app.title.equalizer": "Equalizer",
    "app.title.settings": "About",
    "sidebar.library": "My music",
    "sidebar.online": "From the internet",
    "sidebar.playlists": "Playlists",
    "sidebar.queue": "Queue",
    "sidebar.equalizer": "Equalizer",
    "sidebar.settings": "About",
    "sidebar.freeNoAds": "Free · no ads",
    "library.addTracks": "Add tracks",
    "library.addFolder": "Add folder",
    "library.scanning": "Scanning...",
    "library.search": "Search by title, artist, album",
    "library.empty.title": "Quiet here so far",
    "library.empty.text": "Add your music — files or a folder. When scanning a folder the player reads tags, duration and covers. Everything stays on the device. Remove an unwanted track with the «×» button.",
    "library.noResults.title": "Nothing found",
    "library.noResults.text": "Try another query.",
    "library.noAudio": "No audio files found in this folder.",
    "library.added": "Tracks added: {n}.",
    "library.adding": "Adding...",
    "library.importingProgress": "Adding tracks: {done} of {total}",
    "library.importDoneFailed": "Tracks added: {ok}. Failed: {failed}.",
    "library.scanProgress": "Processing: {done} of {total}",
    "library.scanFailed": "Could not scan the folder.",
    "library.remove": "Remove from library",
    "library.importList": "Import list",
    "library.importing": "Importing...",
    "library.importDone": "Imported: {ok} of {total}. Not found: {miss}.",
    "library.importProgress": "Importing: {done} of {total}...",
    "library.importFailed": "Could not import the list.",
    "online.downloadTitle": "Download by direct link",
    "online.downloadText": "Paste a direct link to an audio file (MP3, FLAC, OGG, OPUS, WAV, M4A). The file is saved to the «Music / vemSound» folder and appears in the library. Download only what is allowed by law or the rights holder.",
    "online.urlPlaceholder": "https://example.com/track.mp3",
    "online.download": "Download",
    "online.downloading": "Downloading...",
    "online.done": "Done: {name} added to «My music».",
    "online.fail": "Could not download the file.",
    "online.onlyApp": "Downloading works in the vemSound app, not in the browser.",
    "online.supported": "What is supported",
    "online.supported.direct": "Direct http and https links to audio files.",
    "online.supported.limit": "Size limit — 150 MB per file.",
    "online.supported.noPages": "Links to pages and pirate sites are not supported.",
    "playlists.create": "Create playlist",
    "settings.about": "About",
    "settings.version": "Current version",
    "settings.checkUpdates": "Check for updates",
    "settings.checking": "Checking...",
    "settings.openGithub": "Open on GitHub",
    "settings.latest": "You have the latest version: {v}.",
    "settings.available": "Version {v} is available",
    "settings.downloadInstall": "Download and install {v}",
    "settings.noInstaller": "No installer for your system",
    "settings.androidHint": "On Android the update is downloaded in the browser from GitHub: press «Open on GitHub», download the APK and install it over the old version.",
    "settings.language": "Language",
    "settings.language.ru": "Русский",
    "settings.language.en": "English",
    "settings.textsCovers": "Lyrics and covers",
    "settings.legal": "Legal information",
    "settings.links": "Links",
    "player.play": "Play",
    "player.pause": "Pause",
    "player.next": "Next",
    "player.prev": "Previous",
    "common.close": "Close",
  },
};

export function detectLang(): Lang {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === "ru" || stored === "en") return stored;
  } catch {
    // ignore
  }
  try {
    const nav = (navigator.language || "").toLowerCase();
    if (nav.startsWith("en")) return "en";
  } catch {
    // ignore
  }
  return "ru";
}

export function storeLang(lang: Lang): void {
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // ignore
  }
}

export function format(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key) => String(vars[key] ?? ""));
}

export function t(lang: Lang, key: string, vars?: Record<string, string | number>): string {
  const dict = translations[lang] || translations.ru;
  const value = dict[key] ?? translations.ru[key] ?? key;
  return vars ? format(value, vars) : value;
}