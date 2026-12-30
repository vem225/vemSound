# vemSound

Бесплатный и лёгкий музыкальный плеер для Windows и Android.

- Интерфейс: React 19, TypeScript 5, Vite 7
- Приложение: Tauri 2, Rust
- Шрифт: Geist (лежит в `public/fonts`, без загрузки из сети)
- Ядро: `crates/vemsound-core` — аудио-ядро на чистом Rust, без внешних зависимостей

## Структура

```
public/fonts/            локальные шрифты Geist
src/                     интерфейс (React + TypeScript)
  components/            экраны и панель плеера
  hooks/usePlayer.ts     состояние плеера
  lib/audio.ts           воспроизведение и цепочка эквалайзера
  lib/equalizer.ts       полосы и пресеты эквалайзера
crates/vemsound-core/    Rust-ядро: биквад-эквалайзер, пресеты
src-tauri/               оболочка Tauri 2 (Windows и Android)
DISCLAIMER.md            правовая информация и отказ от ответственности
```

## Запуск

Нужны Node.js 20+, Rust (stable), а для Windows — Visual Studio Build Tools с C++.

```bash
npm install
npm run dev            # интерфейс в браузере: http://127.0.0.1:1420
npm run tauri:dev      # приложение Windows в режиме разработки
npm run tauri:build    # сборка приложения Windows
```

Android: нужны Android Studio (SDK, NDK), JDK 17+ и переменные `ANDROID_HOME`, `NDK_HOME`.

```bash
npm run android:init   # один раз: создаёт папку src-tauri/gen/android
npm run android:dev    # запуск на устройстве или эмуляторе
npm run android:build  # сборка APK
```

## Релиз 0.1.0

Готовые файлы лежат в GitHub Releases (тег `v0.1.0`):

- `vemSound_0.1.0_windows_x64-setup.exe` — установщик Windows (NSIS);
- `vemSound_0.1.0_windows_x64.msi` — пакет Windows (MSI);
- `vemSound_0.1.0_android.apk` — APK для Android 7.0+ (arm64-v8a и armeabi-v7a).

APK подписан релизным ключом. Ключ и пароль лежат вне репозитория, в папке
`%LOCALAPPDATA%\Android\keystores` (`vemsound-release.jks`, `keystore-password.txt`).
Храните их: без этого ключа APK нельзя обновить поверх установленного приложения.

## Что уже есть

- Тёмный интерфейс: медиатека, панель плеера, поиск по библиотеке.
- Своя музыка: добавить файлы, перетащить их в окно или добавить папку. На Windows папка
  сканируется через Rust: читаются теги (название, исполнитель, альбом), длительность и обложки.
- Форматы: MP3, FLAC, OGG, OPUS, WAV, M4A/AAC.
- Эквалайзер на 8 полос с пресетами. В интерфейсе он работает через Web Audio (BiquadFilterNode),
  полосы и пресеты в Rust-ядре (`vemsound-core`) готовы для нативного аудио-конвейера.
- «Из интернета»:
  - прямая ссылка на аудиофайл — Rust скачивает его в папку «Музыка/vemSound»;
  - каталог свободной музыки Internet Archive (открытые лицензии): поиск, список треков, скачивание.
- Скачивание из пиратских источников и со страниц-агрегаторов не поддерживается.

## Правовая информация

Кратко: приложение не содержит и не распространяет чужую музыку. Пользователь сам отвечает
за файлы, которые загружает или скачивает. Подробности — в [DISCLAIMER.md](DISCLAIMER.md).

## Лицензия

Код проекта — MIT, см. [LICENSE](LICENSE).
