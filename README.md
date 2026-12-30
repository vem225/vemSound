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

## Что уже есть

- Тёмный интерфейс: медиатека, загрузка своей музыки (файлы или папка), панель плеера.
- Эквалайзер на 8 полос с пресетами. В интерфейсе он работает через Web Audio (BiqadFilterNode),
  полосы и пресеты в Rust-ядре (`vemsound-core`) готовы для нативного аудио-конвейера.
- Окно «Из интернета»: поле ссылки и заглушка команды `download_track`. Источники добавим позже.

## Правовая информация

Кратко: приложение не содержит и не распространяет чужую музыку. Пользователь сам отвечает
за файлы, которые загружает или скачивает. Подробности — в [DISCLAIMER.md](DISCLAIMER.md).

## Лицензия

Код проекта — MIT, см. [LICENSE](LICENSE).
