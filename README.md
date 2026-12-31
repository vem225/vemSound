<p align="center">
  <img src="src-tauri/icons/128x128.png" width="96" height="96" alt="vemSound">
</p>

<h1 align="center">vemSound</h1>

<p align="center">Бесплатный лёгкий музыкальный плеер для Windows и Android.<br>Открытый код, приятный тёмный интерфейс и законные источники музыки.</p>

<p align="center">
  <a href="https://github.com/vem225/vemSound/releases/latest"><img src="https://img.shields.io/github/v/release/vem225/vemSound?color=8b5cf6&label=release" alt="Release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-22d3ee" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20Android-8b5cf6" alt="Platform: Windows, Android">
  <img src="https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white" alt="Tauri 2">
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React 19">
  <img src="https://img.shields.io/badge/Rust-stable-DEA584?logo=rust&logoColor=black" alt="Rust">
</p>

---

## Возможности

- 🎵 **Своя музыка** — добавьте файлы, перетащите их в окно или выберите папку. На Windows папка сканируется через Rust: теги, длительность и обложки.
- 💬 **Текст песни** — экран «Сейчас играет» с караоке-подсветкой строк и плавной прокруткой (синхронизированные тексты из LRCLIB).
- 🎨 **Обложки** — из тегов файла, а если их нет — из iTunes с запасным вариантом Deezer.
- 📊 **Визуализатор** — светомузыка на фоне, которая реагирует на реальный звук.
- 🎚 **Эквалайзер** — 8 полос с пресетами.
- 🔁 **Кнопки как в современных плеерах** — повтор (выкл / все / один трек), случайный порядок, таймер сна (15/30/45/60 минут или до конца трека), плейлисты.
- 🌐 **Из интернета** — скачивание трека по прямой ссылке на аудиофайл.
- 🔄 **Автообновления** — на Windows приложение проверяет GitHub Releases, скачивает установщик с прогрессом и запускает его. На Android открывает страницу релиза.
- 🎼 **Форматы** — MP3, FLAC, OGG, OPUS, WAV, M4A/AAC.

## Скриншоты

<p align="center">
  <img src="docs/screenshot-main.png" width="32%" alt="Моя музыка">
  <img src="docs/screenshot-equalizer.png" width="32%" alt="Эквалайзер">
  <img src="docs/screenshot-settings.png" width="32%" alt="О плеере">
</p>

## Скачать

Готовые сборки лежат на странице [релизов](https://github.com/vem225/vemSound/releases/latest).

| Платформа | Файл | Примечание |
| --- | --- | --- |
| Windows 10/11 (x64) | [`vemSound_setup.exe`](https://github.com/vem225/vemSound/releases/latest) | Установщик (NSIS), поддерживает автообновление |
| Windows 10/11 (x64) | [`vemSound_x64.msi`](https://github.com/vem225/vemSound/releases/latest) | Пакет MSI |
| Android 7.0+ | [`vemSound_android.apk`](https://github.com/vem225/vemSound/releases/latest) | APK для arm64-v8a и armeabi-v7a, подписан |

> На Android при установке APK разрешите установку из неизвестных источников.

История изменений — в [CHANGELOG.md](CHANGELOG.md).

## Сборка из исходников

Нужны Node.js 20+, Rust (stable), а для Windows — Visual Studio Build Tools с C++.

```bash
npm install
npm run dev            # интерфейс в браузере: http://127.0.0.1:1420
npm run tauri:dev      # приложение Windows в режиме разработки
npm run tauri:build    # сборка приложения Windows
```

Для Android нужны Android Studio (SDK, NDK), JDK 17+ и переменные `ANDROID_HOME`, `NDK_HOME`.

```bash
npm run android:init   # один раз: создаёт папку src-tauri/gen/android
npm run android:dev    # запуск на устройстве или эмуляторе
npm run android:build  # сборка APK
```

### Подпись APK

APK подписывается релизным ключом. Ключ и пароль лежат вне репозитория, в папке
`%LOCALAPPDATA%\Android\keystores` (`vemsound-release.jks`, `keystore-password.txt`).
Храните их: без этого ключа APK нельзя обновить поверх установленного приложения.

## Структура проекта

```
public/fonts/            локальные шрифты Geist (без загрузки из сети)
src/                     интерфейс (React + TypeScript)
  components/            экраны и панель плеера
  hooks/usePlayer.ts     состояние плеера
  lib/audio.ts           воспроизведение и цепочка эквалайзера
  lib/equalizer.ts       полосы и пресеты эквалайзера
  lib/lyrics.ts          разбор LRC и подсветка строк
crates/vemsound-core/    Rust-ядро: биквад-эквалайзер, пресеты
src-tauri/               оболочка Tauri 2 (Windows и Android)
  src/meta.rs            тексты (LRCLIB) и обложки (iTunes, Deezer)
  src/update.rs          проверка и установка обновлений
.github/                 шаблоны Issues и Pull Request
DISCLAIMER.md            правовая информация и отказ от ответственности
```

## Технологии

- [React 19](https://react.dev), [TypeScript 5](https://www.typescriptlang.org), [Vite 7](https://vite.dev)
- [Tauri 2](https://tauri.app) и [Rust](https://www.rust-lang.org)
- Своё аудио-ядро `vemsound-core` на чистом Rust, без внешних зависимостей

## Участие

Идеи и отчёты об ошибках приветствуются. Как помочь проекту — в [CONTRIBUTING.md](CONTRIBUTING.md).
О проблемах с безопасностью пишите по правилам из [SECURITY.md](SECURITY.md).

## Правовая информация

Приложение не содержит и не распространяет чужую музыку. Пользователь сам отвечает
за файлы, которые загружает или скачивает. Подробности — в [DISCLAIMER.md](DISCLAIMER.md).

## Лицензия

Код проекта распространяется по лицензии [MIT](LICENSE).
