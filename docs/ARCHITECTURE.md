# Архитектура HDrezka Air и технический аудит референсов

> **Статус:** Архитектурный базис (Этап 0 — исследование и проектирование)  
> **Базовый репозиторий:** форк `falcofemoralis/lumen` v1.6.2 (MIT)  
> **Комплаенс:** см. [SERVICE_RULES.md](file:///e:/DEV/Project/HDrezka%20Air/docs/SERVICE_RULES.md)

---

## 1. Выводы технического аудита Lumen v1.6.2

Фактический анализ исходного кода `references/lumen` (v1.6.2) показал, что база современнее, чем кажется снаружи, и уже содержит ряд сильных решений, которые важно **сохранить**, а также конкретные узкие места, которые и формируют перерасход RAM/CPU.

### 1.1. Что уже есть в Lumen (сохраняем и развиваем)
- **Стек:** Expo SDK 57 (`expo prebuild`), `react-native-tvos@0.86.2-0`, React 19.2.3 + **React Compiler**, TypeScript 6, `react-native-nitro-modules` (C++/Kotlin JSI-мост без старого Bridge).
- **Разделение платформ:** уже выстроено разделение мобильной и ТВ-версий через расширения `*.tsx` и `*.atv.tsx` (Metro).
- **Списки на ТВ (`FilmGrid.component.atv.tsx`):** используется `@shopify/flash-list` v2 + кастомный O(1) `nextFocusResolver` с `measureChildrenLayout: false` (устраняет дорогие нативные `measure` на каждом нажатии пульта). Уже заложен флаг `isLowMode` в `ConfigContext`.
- **Плеер:** `react-native-video@7.0.0-beta.11` (Nitro + **AndroidX Media3 1.11.0** через локальный патч `patches/react-native-video+7.0.0-beta.11.patch`), с исправленными OkHttp-таймаутами, PiP, `PlayerStoryboard` (превью перемотки) и ручным `PlayerCDNSelector`.
- **9 собственных нативных Kotlin Expo-модулей (`modules/`):**
  - `react-native-afr` (Auto Frame Rate);
  - `react-native-loudness` (нормализация громкости AudioFX);
  - `react-native-subtitle-style` (стилизация Media3 `SubtitleView`);
  - `react-native-focus-scroll` (нативный фокус-скролл);
  - `react-native-tv-channels` и `react-native-tv-search` (интеграция с Android TV);
  - `react-native-web-cookies`, `react-native-apk-installer`, `react-native-downloads`.
- **Инструмент бенчмарков:** в `package.json` уже прописан `flashlight measure` и unit-тесты на `tsx --test`.

### 1.2. Реальные узкие места Lumen (цели оптимизации)
1. **Память изображений (RAM):**
   - `FilmCard.component.atv.tsx` использует `cachePolicy="memory-disk"` без жёсткого потолка memory-кэша Glide/Coil и без явного downscaling под размер карточки.
   - `ThemedImage.component.tsx` применяет `transition={250}` на каждой карточке, что создаёт нагрузку на UI-поток при быстром скролле на слабых ТВ.
2. **Удержание экранов в навигаторе (RAM):**
   - Комментарий в `FilmGridComponent` прямо фиксирует: одновременно в памяти удерживается несколько смонтированных экранов с их `FlashList` и декодированными постерами. Отсутствует агрессивное размонтирование/сброс кэша неактивных экранов и перед открытием видеоплеера.
3. **Тяжёлые зависимости и размер APK (23.16 МБ для `arm64-v8a`):**
   - Каждая карточка обёрнута в `Animated.View` (`react-native-reanimated` v4 + `worklets`).
   - Включены `@react-native-firebase/app` и `firestore` (ради `timestamps`), `react-native-webview`, `react-native-youtube-bridge`.
   - `modules/react-native-downloads` + `@kesha-antonov/react-native-background-downloader` + `MANAGE_EXTERNAL_STORAGE` — **противоречит п. 3 правил сервиса** и утяжеляет сборку.
4. **Плеер и сеть:**
   - Нет адаптивного `DefaultLoadControl` (профилей буфера под 1–2 ГБ / 2–3 ГБ / 4+ ГБ RAM).
   - Нет оверлея диагностики (кодек, битрейт, буфер, dropped frames, скорость сети).
   - Нет автоматического fallback на другой доступный CDN при сетевом обрыве/таймауте.
5. **Субтитры:**
   - Поддерживаются только штатные WebVTT (`node-webvtt`). Нет локальных файлов (SRT/VTT/ASS/SSA/USB), нет внешних провайдеров, нет загрузки с телефона по QR-коду, нет сдвига тайминга, Windows-1251, FPS-коррекции и двойных субтитров.

---

## 2. Матрица референсов, лицензий и правил заимствования

| Проект | Стек | Лицензия | Статус локально | Приоритет | Политика использования | Что адаптируем |
|---|---|---|---|---|---|---|
| **Lumen** (`falcofemoralis/lumen`) | Expo / RN TV / Kotlin / Media3 | **MIT** | `references/lumen` + APK (`23.16 MB`) | P0 | **Прямой форк** (сохранить MIT + copyright) | Кодовая база, авторизация, AFR, AudioFX, Media3, Android TV интеграция |
| **HDREZKA Windows** (`eddinwork/HDREZKA`) | C# (порт `voidboost/hdrezka-swiftui`) | **MIT** | `references/HDREZKA-Windows` | P0 | Совместима с MIT (с указанием атрибуции) | Автопереключение CDN, пассивное кэширование каталога, оптимизация постеров |
| **Just Player** (`moneytoo/Player`) | Java / Media3 | **Unlicense** | `references/JustPlayer` | P0 | Public Domain (свободное заимствование идей и паттернов) | Работа Media3 с внешними субтитрами, SAF/USB, тайминг, легковесные настройки плеера |
| **RDX-TV** (`thecapibara/KFDX`) | Preact / WebView / Kotlin | **GPL-3.0-only** | `references/KFDX` | P0 | **Clean-room only** (код не копировать!) | Стратегия лимитов памяти/буфера, оверлей статистики потока, оптимизация слабых ТВ |
| **Bazarr** (`morpheus65535/bazarr`) | Python | **GPL-3.0** | По запросу (381 MB, только API-схемы) | P0 | **Clean-room only** (код не копировать!) | Контракты провайдеров (OpenSubtitles.com, SubDL, SubSource), скоринг совпадений |
| **HDRC** (`CustomPhase/HDRC`) | Kotlin / Views / Media3 | **NONE** (All Rights Reserved) | `references/HDRC` + APK (`4.30 MB`) | P0 | **Clean-room only** (код не копировать!) | Ориентир минималистичной нативной обвязки Media3 и потребления RAM (4.3 МБ APK) |
| **mpv-android** (`mpv-android/mpv-android`) | Kotlin / C / libmpv | **MIT** | P2 (позже) | P2 | Совместима с MIT | Опциональный бэкенд или референс для сложных ASS/SSA-субтитров |
| **HDRezka Kodi** (`byMaker-art/HDRezka`) | Python | **GPL-3.0** | P2 (позже) | P2 | **Clean-room only** | Логика синхронизации прогресса просмотра |
| **HDrezka NG** (`davidturchak/hdrezka-rebuild`) | Закрытый APK | **Closed / NONE** | `apks/hdrezka-ng-0.4.5.apk` (`3.48 MB`) | P1 | **Только легальный анализ** (ADB/Perfetto/APK Analyzer, без копирования кода) | Ориентир потребления RAM/размера APK, UX главной, скрытие спойлеров |
| **HDrezka TV Astro** (`astro-apps/hdrezka-tv`) | Закрытый APK | **Closed / NONE** | `apks/hdrezka-tv-astro-v2.0.1.apk` (`5.19 MB`) | P1 | **Только легальный анализ** | Организация ТВ-навигации, восстановление фокуса, режим инкогнито |
| **HDRezka Client** (`Niharoshka/hdrezka_client_release`) | Закрытый APK | **Closed / NONE** | `apks/hdrezka-client-v0.5.1.apk` (`14.96 MB`) | P1 | **Только легальный анализ** | UX профилей, детского режима, пропуска заставок/титров |
| **RezkaTV** (`codeberg.org/rezkatv/app`) | — | Недоступен (`404/403`) | Недоступен | P1 | Пропущен до появления публичного источника | Сравнить с альтернативами или закрыть потребности через Astro/NG |

---

## 3. Целевая архитектура HDrezka Air

### 3.1. Стратегия форка и совместимости с upstream Lumen
Чтобы обновлять базовый API/парсер HDrezka и багфиксы из `falcofemoralis/lumen` без болезненных конфликтов:
- Ветка `upstream-lumen` отслеживает оригинальный репозиторий (`falcofemoralis/lumen`, `upstream/master`), слитый в `main` с сохранением истории для 3-way merge.
- Наши подсистемы выносим в изолированные директории (`src/air/...` и `modules/air-*`), минимизируя дифф в файлах `src/api/RezkaApi` и ядре Lumen.
- Отключённые нативные пакеты (`@react-native-firebase/firestore` и `@kesha-antonov/react-native-background-downloader`) удалены из `package.json` и `app.json` и перенаправлены через `tsconfig.json` + `metro.config.js` на лёгкие no-op заглушки (`src/air/shims/`). Это полностью убирает их нативный код и опасные разрешения из APK, сохраняя при этом чистую компиляцию и бесконфликтный `git merge upstream/master`.
- Все изменения в существующих файлах Lumen оформляются точечными точками расширения (feature flags `AIR_FEATURES` / провайдеры / профили производительности).

### 3.2. Архитектурные слои

```mermaid
flowchart TB
    UI["UI Layer: React Native TVOS (.atv.tsx / .tsx)\nFlashList v2 + Performance Profiles"]
    STATE["State & Cache: React Query (TTL) + MMKV + Image Cache Policy"]
    DOMAIN["Domain Services (src/air/)\nCDN Failover | Perf Manager | Local Profiles | Subtitle Manager"]
    NATIVE["Native Expo/Nitro Modules (Kotlin)\nMedia3 LoadControl | Player Stats | AFR | AudioFX\nSubtitle Engine + LAN QR Server + SAF/USB"]
    RUST["Optional Native Core (Rust via JNI — только после профилирования)\nASS/SRT heavy parsing | Audio/Subtitle Sync"]
    EXT["Внешние источники\nЗеркало HDrezka (Premium) | OpenSubtitles / SubDL / SubSource | LAN Phone"]

    UI --> STATE --> DOMAIN --> NATIVE
    NATIVE -. "при доказанной пользе (Этап 4–5)" .-> RUST
    DOMAIN --> EXT
    NATIVE --> EXT
```

### 3.3. Профили производительности (`PerformanceProfile`)
Параметры определяются экспериментально на Этапе 0/2 и сохраняются в MMKV; режим `Auto` выбирает профиль на старте по `ActivityManager.MemoryInfo` (`totalMem`, `isLowRamDevice`):

| Параметр | `Lite` (1–2 ГБ RAM) | `Balanced` (2–3 ГБ RAM) | `Quality` (4+ ГБ RAM) |
|---|---|---|---|
| Анимации карточек и скролла | Выключены (`0 ms`, без `Animated.View` трансформаций) | Упрощённые (только горизонтальные) | Полные (`150–250 ms`) |
| `expo-image` `transition` | `0 ms` | `100 ms` | `250 ms` |
| `cachePolicy` и декодирование | `disk` / жёсткий лимит memory-кэша (16–24 МБ), downscaling под `cardWidth × cardHeight` | `memory-disk` (32–48 МБ), downscaling | `memory-disk` (64–96 МБ), downscaling |
| `FlashList` `drawDistance` | 1 строка вперёд | 1.5–2 строки | 2–3 строки |
| Неактивные экраны навигатора | Размонтировать (`detachInactiveScreens`), сброс image memory cache при входе в плеер | Сброс image memory cache при входе в плеер | Стандартное удержание |
| Media3 `DefaultLoadControl` | `minBuffer=10s`, `maxBuffer=25s`, `targetBufferBytes=16–24 MB` | `minBuffer=15s`, `maxBuffer=45s`, `targetBufferBytes=32–48 MB` | `minBuffer=25s`, `maxBuffer=60s`, `targetBufferBytes=64+ MB` |

### 3.4. Единый локальный мост `modules/air-lan-bridge` (QR-код + короткий URL для ПК: авторизация, зеркало, субтитры, «Продолжить на ТВ»)
Вместо нескольких разрозненных механизмов создаётся один легковесный нативный HTTP-сервер на Kotlin (`NanoHTTPD` или Ktor CIO, ~100 КБ), который запускается **только по запросу пользователя** в локальной сети. На экране ТВ одновременно показываются:
- **QR-код** со встроенным одноразовым токеном (`http://<tv-local-ip>:<port>/<route>/<one-time-token>`) — для мгновенного открытия с телефона в 1 шаг;
- **Короткий читаемый адрес для ПК** (например, `http://192.168.1.42:8765`) + **короткий одноразовый 6-значный PIN-код** — чтобы удобно открыть веб-форму в браузере на компьютере/ноутбуке без набора длинного токена.

Поддерживаемые сценарии:
- **`/login` — LAN-авторизация и настройка зеркала (по мотивам UX HDrezka TV Astro):** пользователь открывает страницу с телефона (QR) или с ПК (короткий URL + PIN), вводит логин, пароль и/или адрес зеркала и отправляет напрямую на ТВ. Телефон или ПК выступает как удобная клавиатура без внешнего сервера; пароль не логируется, сервер останавливается сразу после получения данных или через 5 минут.
- **`/subtitles` — LAN-загрузка субтитров:** отправка `.srt/.vtt/.ass/.ssa/.zip` файлов с телефона или ПК прямо в плеер (лимит размера, проверка расширений и magic bytes).
- **`/handoff` — «Продолжить просмотр» (браузер ↔ ТВ):** приём/передача текущей ссылки фильма, озвучки, сезона, серии и точной секунды воспроизведения в один клик между браузером на ПК/телефоне и ТВ.

### 3.5. Собственная подсистема субтитров (`modules/air-subtitles` + `src/air/subtitles`)
Ключевое продуктовое преимущество **HDrezka Air**:
1. **Единый абстрактный слой `SubtitleTrack` & `SubtitleSource`:**
   - Штатные субтитры HDrezka (WebVTT);
   - Локальное хранилище и USB-накопители (Android SAF / `DocumentFile`, форматы `.srt`, `.vtt`, `.ass`, `.ssa`, автоопределение кодировки UTF-8 / Windows-1251);
   - Внешние провайдеры (архитектура плагинов по мотивам Bazarr, clean-room): `OpenSubtitles.com` (REST API v1), `SubDL`, `SubSource`;
   - **Локальная передача с телефона по QR-коду** через `modules/air-lan-bridge` (см. раздел 3.4).
2. **Обработка и хранение:**
   - Нормализация кодировок (Windows-1251 → UTF-8), коррекция задержки (`offsetMs`) и пересчёт FPS (`23.976 ↔ 25.000`) без перезапуска видеопотока (или через быструю перегенерацию временного трека).
   - Запоминание выбранного трека и задержки per-episode (ключ: `filmId + season + episode + translationId`) в MMKV.
   - P1: распаковка ZIP-архивов сезона с авто-матчингом `SxxEyy` / номеров серий; одновременные субтитры на двух языках (второй оверлейный рендер или объединённый трек с разными стилями).
   - P2: автоматическая синхронизация по аудио (кандидат на нативный Rust-модуль через JNI).

### 3.6. Синхронизация прогресса просмотра (браузер / официальный сайт ↔ ТВ ↔ устройства)
Аудит `references/lumen/src/api/RezkaApi/index.ts` показал, что Lumen отправляет `/ajax/send_save` с захардкоженным `current_time: '1'`, а точные секунды синхронизировал через опциональный Firebase Firestore (`timestamps`). Для полноценной двусторонней синхронизации («начал в браузере на 10% → продолжил на ТВ → вернулся в браузер») проектируется трёхуровневая схема (строго без передачи cookies/пароля HDrezka сторонним сервисам):
1. **Уровень 1 — Штатный API сайта (`/ajax/send_save`, `/continue/`):** проверить на Этапе 0 фактическое поведение `current_time` на сервере HDrezka. Если сервер сохраняет и возвращает реальную секунду — использовать её напрямую; в любом случае штатно синхронизируются фильм, озвучка, сезон и серия.
2. **Уровень 2 — Синхронизация точных таймкодов между устройствами HDrezka Air:** локальная LAN-синхронизация (mDNS/HTTP внутри домашней сети) и/или опциональный внешний адаптер без учётных данных HDrezka (WebDAV / Trakt / Simkl — передаются только `{filmId/imdbId, season, episode, positionSec, durationSec, updatedAt}`).
3. **Уровень 3 — Двусторонний мост «Браузер ↔ ТВ»:** если сайт хранит точные секунды плеера PlayerJS только в `localStorage` браузера, реализуется лёгкий букмарклет / мини-расширение браузера, которое читает/выставляет таймкод на вкладке сайта и обменивается им с ТВ через `air-lan-bridge` (или общий WebDAV/Trakt-канал).

### 3.7. Обновление и автообновление из приложения (`src/air/updater/`)
Поскольку `@kesha-antonov/react-native-background-downloader` удалён из сборки, механизм обновления **HDrezka Air** работает самостоятельно:
- Источник релизов: GitHub Releases репозитория `denis-ershov/HDrezka-Air` (с автоподбором APK под ABI устройства: `arm64-v8a` / `armeabi-v7a`).
- Загрузка APK: штатный `expo-file-system` в изолированный `cacheDirectory` (без `MANAGE_EXTERNAL_STORAGE`), отображение прогресса, проверка контрольной суммы `SHA-256` и запуск установки через нативный `modules/react-native-apk-installer`.
- Режимы: автоматическая проверка при старте (отключаемая в настройках), ручная проверка, отображение Release Notes и опция отложить обновление.

### 3.8. Политика внедрения Rust и критерии перехода на Kotlin/Compose for TV
- **Rust (через JNI / `cargo-ndk`):** не внедряется на Этапах 0–3. Включается только при подтверждённом профилированием узком месте: парсинг тяжёлых ASS-файлов / массовая обработка ZIP / аудио-синхронизация субтитров.
- **Переход ТВ-UI на Kotlin / Compose for TV (Этап 6 — Go/No-Go Gate):**
  - Решение принимается **исключительно по фактическим замерам** после Этапа 2 на целевом слабом устройстве (1–2 ГБ RAM).
  - Если после оптимизаций RN TV достигнуты цели (−40% RAM, −30% cold start, −60% slow frames, −30% CPU) — остаёмся на гибриде (RN TV + Kotlin/Media3).
  - Если базовый overhead Hermes + RN + Reanimated на 1–2 ГБ ТВ не позволяет достичь целей (например, RSS > 180–220 МБ в каталоге или > 15% janky frames) — запускаем поэтапную замену ТВ-экранов на **Compose for TV** с сохранением уже написанных Kotlin-модулей плеера, субтитров и API.

### 3.9. Пользовательские UX-модули и синхронизация (`src/air/ux/`, `src/air/sync/`)
- **Субтитры в плеере (`src/air/subtitles/subtitleCueParser.ts`, `subtitleStore.ts`, `AirSubtitlesOverlay.tsx`, `AirDualSubtitlesLayer.tsx`):** парсинг SRT/VTT/ASS/SSA в реплики с поиском `O(log N)`, мгновенный сдвиг `offsetMs` и FPS-пересчёт без рестарта Media3, одновременный показ двух языков (Dual Subtitles), загрузка через QR/LAN и онлайн-поиск (OpenSubtitles.com, SubDL).
- **Синхронизация прогресса (`src/air/sync/progressSync.ts`):** LWW-слияние таймкодов, генератор браузерного букмарклета для передачи URL + `video.currentTime` на `/api/handoff` и опциональный `WebDavProgressSyncClient` (без передачи учётных данных и cookies HDrezka).
- **UX-функции (`src/air/ux/uxSettingsStore.ts`, `uxHelpers.ts`, `focusMemory.ts`, `AirSkipIntroButton.tsx`):** локальные профили (`Основной` / `Детский` с PIN и возрастным фильтром), режим инкогнито (отключает `saveWatch`), защита от спойлеров, пропуск заставок в плеере, пользовательские локальные подборки и память D-Pad фокуса.
