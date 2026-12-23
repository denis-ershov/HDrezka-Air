# Changelog — HDrezka Air

Все значимые изменения проекта фиксируются в этом файле. Версии синхронизированы с `package.json` и `app.json`.

## [0.2.1] — 2026-12-23 (Стабилизация, безопасность и исправление замечаний аудита)

### Критические исправления сборки и CI/CD
- Исправлены импорты отсутствующей иконки `lucide-react-native/icons/subtitles` → `lucide-react-native/icons/captions` в [`Player.component.atv.tsx`](file:///e:/DEV/Project/HDrezka%20Air/src/component/Player/Player.component.atv.tsx) и [`AirSettingsSection.tsx`](file:///e:/DEV/Project/HDrezka%20Air/src/air/components/AirSettingsSection.tsx) (подтверждено реальным `npx expo export --platform android`).
- Добавлен обязательный гейт проверки Android JS Bundle (Metro) в [`.github/workflows/ci.yml`](file:///e:/DEV/Project/HDrezka%20Air/.github/workflows/ci.yml) и полный Quality Gate (`lint`, `typecheck`, `test`, `expo export`) + публикация релиза только по `release` / `workflow_dispatch` в [`.github/workflows/android-build.yml`](file:///e:/DEV/Project/HDrezka%20Air/.github/workflows/android-build.yml).
- Добавлена автоматическая проверка согласованности `app.json` и `android/app/build.gradle` в [`scripts/tv-build-test.ps1`](file:///e:/DEV/Project/HDrezka%20Air/scripts/tv-build-test.ps1).

### Безопасность и приватность
- Создан Expo-плагин [`plugins/withReleaseSigning.js`](file:///e:/DEV/Project/HDrezka%20Air/plugins/withReleaseSigning.js) (подключён в [`app.json`](file:///e:/DEV/Project/HDrezka%20Air/app.json)): отключает `android:allowBackup="false"` и подключает `signingConfigs.release` через переменные окружения / GitHub Secrets (`AIR_KEYSTORE_*`).
- Усилен [`AirLanHttpServer.kt`](file:///e:/DEV/Project/HDrezka%20Air/modules/air-lan-bridge/android/src/main/java/expo/modules/airlanbridge/AirLanHttpServer.kt) и [`AirLanBridgeModule.kt`](file:///e:/DEV/Project/HDrezka%20Air/modules/air-lan-bridge/android/src/main/java/expo/modules/airlanbridge/AirLanBridgeModule.kt): строгая изоляция режимов (`activeMode`), ограниченный пул потоков (`newFixedThreadPool(4)`), раздельные лимиты тела запроса (`64 KB` JSON / `5 MB` субтитры), блокировка сессии после 5 неверных попыток PIN и корректное завершение `shutdown()` в `OnDestroy`.
- Исправлен режим инкогнито в [`Player.container.tsx`](file:///e:/DEV/Project/HDrezka%20Air/src/component/Player/Player.container.tsx): заблокирована запись локальной истории (`upsertLocalHistoryItem`) и таймкодов (`updateSavedTime`).
- Убрана фиктивная передача `ux.kidsPin` при переключении профиля в [`AirSettingsSection.tsx`](file:///e:/DEV/Project/HDrezka%20Air/src/air/components/AirSettingsSection.tsx) и честно помечен бета-статус детского профиля.
- В [`installer.ts`](file:///e:/DEV/Project/HDrezka%20Air/src/util/App/installer.ts) добавлена опциональная проверка контрольной суммы `SHA-256` скачанного APK (`@noble/hashes/sha2.js`) с удалением повреждённого файла при несовпадении.

### Надёжность кэша, субтитров и CDN Failover
- Исправлена гонка при `AirListCache.clear()` ([`listCache.ts`](file:///e:/DEV/Project/HDrezka%20Air/src/air/cache/listCache.ts)): добавлен счётчик поколений (`generation`), не дающий устаревшим in-flight запросам перезаписывать очищенный кэш.
- Исправлено отображение пересекающихся субтитров в [`subtitleCueParser.ts`](file:///e:/DEV/Project/HDrezka%20Air/src/air/subtitles/subtitleCueParser.ts): длинные реплики больше не пропадают после 4+ коротких перекрывающихся реплик.
- Исправлен автоматический CDN Failover в [`Player.container.tsx`](file:///e:/DEV/Project/HDrezka%20Air/src/component/Player/Player.container.tsx): теперь вызывает `reloadStreamsForCDN` для получения свежих URL потока с резервного CDN, сбрасывает счётчик попыток при `onLoad` и отменяет таймер при размонтировании.
- Добавлены регрессионные тесты в [`test/airStage4And5.test.ts`](file:///e:/DEV/Project/HDrezka%20Air/test/airStage4And5.test.ts).

## [0.2.0] — 2026-12-23 (Этапы 4 и 5: Субтитры в плеере, Синхронизация/Handoff и UX-функции)

### Этап 4 — Полная система субтитров в плеере
- Добавлен парсер реплик [`subtitleCueParser.ts`](file:///e:/DEV/Project/HDrezka%20Air/src/air/subtitles/subtitleCueParser.ts) (SRT / WebVTT / ASS / SSA, бинарный поиск `O(log N)`, мгновенный сдвиг задержки `offsetMs` и пересчёт FPS без перезагрузки видеопотока).
- Добавлено хранилище субтитров per-episode и глобальных API-ключей [`subtitleStore.ts`](file:///e:/DEV/Project/HDrezka%20Air/src/air/subtitles/subtitleStore.ts).
- Добавлены слой рендеринга пользовательских/двойных субтитров [`AirDualSubtitlesLayer.tsx`](file:///e:/DEV/Project/HDrezka%20Air/src/air/components/AirDualSubtitlesLayer.tsx) и меню субтитров [`AirSubtitlesOverlay.tsx`](file:///e:/DEV/Project/HDrezka%20Air/src/air/components/AirSubtitlesOverlay.tsx) (загрузка с телефона/ПК по QR/LAN с UTF-8/Windows-1251, онлайн-поиск в OpenSubtitles.com и SubDL, сдвиг `±50 / ±500 мс`, пересчёт FPS, двойные субтитры), подключённые в [`Player.component.atv.tsx`](file:///e:/DEV/Project/HDrezka%20Air/src/component/Player/Player.component.atv.tsx).

### Синхронизация прогресса и Browser ↔ TV Handoff
- Добавлен модуль [`progressSync.ts`](file:///e:/DEV/Project/HDrezka%20Air/src/air/sync/progressSync.ts): LWW-слияние таймкодов, генератор браузерного букмарклета для передачи URL + `video.currentTime` на ТВ и опциональный клиент `WebDavProgressSyncClient` (без передачи учётных данных и cookies HDrezka).
- В [`AirLanHttpServer.kt`](file:///e:/DEV/Project/HDrezka%20Air/modules/air-lan-bridge/android/src/main/java/expo/modules/airlanbridge/AirLanHttpServer.kt) и [`AirLanBridgeOverlay.tsx`](file:///e:/DEV/Project/HDrezka%20Air/src/air/components/AirLanBridgeOverlay.tsx) добавлен полноценный режим `mode="handoff"` с веб-формой передачи ссылки и отметки времени.
- Обновлён `RezkaApi.saveWatch` ([`src/api/RezkaApi/index.ts`](file:///e:/DEV/Project/HDrezka%20Air/src/api/RezkaApi/index.ts), [`src/api/type.ts`](file:///e:/DEV/Project/HDrezka%20Air/src/api/type.ts)): передача реального `currentTimeSec` и автоматическое отключение отправки при активном режиме инкогнито.

### Этап 5 — Пользовательские функции (UX)
- Добавлены [`uxSettingsStore.ts`](file:///e:/DEV/Project/HDrezka%20Air/src/air/ux/uxSettingsStore.ts), [`uxHelpers.ts`](file:///e:/DEV/Project/HDrezka%20Air/src/air/ux/uxHelpers.ts) и [`focusMemory.ts`](file:///e:/DEV/Project/HDrezka%20Air/src/air/ux/focusMemory.ts): локальные профили (`Основной` / `Детский` с PIN-защитой и жанровым фильтром), режим инкогнито, защита от спойлеров, настраиваемые секции главной, пользовательские локальные подборки и память D-Pad фокуса.
- Добавлена кнопка быстрого пропуска заставок [`AirSkipIntroButton.tsx`](file:///e:/DEV/Project/HDrezka%20Air/src/air/components/AirSkipIntroButton.tsx) в плеере и расширена секция настроек [`AirSettingsSection.tsx`](file:///e:/DEV/Project/HDrezka%20Air/src/air/components/AirSettingsSection.tsx).
- Добавлены unit-тесты [`test/airStage4And5.test.ts`](file:///e:/DEV/Project/HDrezka%20Air/test/airStage4And5.test.ts).

## [0.1.1] — 2026-12-23 (Правки иконок, тёмная тема ТВ, QR-вход и локальная среда тестов)

### Брендинг, иконки и запуск на ТВ
- Пересобраны иконки с правильной безопасной зоной Android Adaptive Icon (уменьшен логотип внутри `assets/images/app-icon-android-adaptive-foreground.png` и `assets/images/app-icon-all.png`, чтобы в плитке Яндекс ТВ иконка не обрезалась по краям) и добавлена скруглённая иконка `assets/images/app-icon-rounded.png` на прозрачном фоне.
- В [`app.json`](file:///e:/DEV/Project/HDrezka%20Air/app.json), [`WelcomeScreen.component.tsx`](file:///e:/DEV/Project/HDrezka%20Air/src/screen/WelcomeScreen/WelcomeScreen.component.tsx) и [`AppUpdater`](file:///e:/DEV/Project/HDrezka%20Air/src/component/AppUpdater/AppUpdater.component.atv.tsx) подключена `app-icon-rounded.png`, увеличен `expo-splash-screen.imageWidth` (`100` → `180`) для устранения скачка размера при старте.
- В [`src/theme/context.tsx`](file:///e:/DEV/Project/HDrezka%20Air/src/theme/context.tsx) и [`app.json`](file:///e:/DEV/Project/HDrezka%20Air/app.json) для ТВ включена тёмная тема по умолчанию (устранена белая вспышка после чёрного Splash Screen на Яндекс ТВ).

### QR-код и локальный LAN-вход
- Добавлен лёгкий SVG-компонент QR-кода [`AirQrCode.tsx`](file:///e:/DEV/Project/HDrezka%20Air/src/air/components/AirQrCode.tsx) (`qrcode-generator` + `react-native-svg`) и unit-тест [`test/airQrCode.test.ts`](file:///e:/DEV/Project/HDrezka%20Air/test/airQrCode.test.ts).
- Обновлён [`AirLanBridgeOverlay.tsx`](file:///e:/DEV/Project/HDrezka%20Air/src/air/components/AirLanBridgeOverlay.tsx): двухколоночный ТВ-оверлей с центрированием по экрану, адаптивными размерами через `scale()` (без обрезания на 1080p ТВ), крупным QR-кодом для телефона и коротким адресом + 6-значным PIN-кодом для ПК.
- Кнопка **«Вход по QR / LAN»** с выравненной однострочной подписью подключена прямо в мастер первого запуска ([`LoginSlide.tsx`](file:///e:/DEV/Project/HDrezka%20Air/src/screen/WelcomeScreen/Slides/LoginSlide.tsx), [`WelcomeScreen.style.ts`](file:///e:/DEV/Project/HDrezka%20Air/src/screen/WelcomeScreen/WelcomeScreen.style.ts)) и обновлена в [`LoginForm.component.atv.tsx`](file:///e:/DEV/Project/HDrezka%20Air/src/component/LoginForm/LoginForm.component.atv.tsx).
- В [`AirLanHttpServer.kt`](file:///e:/DEV/Project/HDrezka%20Air/modules/air-lan-bridge/android/src/main/java/expo/modules/airlanbridge/AirLanHttpServer.kt) и [`AirLanBridgeModule.kt`](file:///e:/DEV/Project/HDrezka%20Air/modules/air-lan-bridge/android/src/main/java/expo/modules/airlanbridge/AirLanBridgeModule.kt) добавлена одноразовая передача логина и пароля в рамках домашней Wi-Fi сети (токен и PIN сгорают сразу после первого `/api/login`, пароль не логируется и не сохраняется на диск).

### Локальная среда сборки и тестирования
- Добавлен скрипт [`scripts/tv-build-test.ps1`](file:///e:/DEV/Project/HDrezka%20Air/scripts/tv-build-test.ps1) и npm-команды `npm run build:local` (`-BuildOnly`, экспорт APK в `dist/`) и `npm run tv:deploy` для локальной сборки Android Release APK (с поддержкой `E:\Android` и `GRADLE_USER_HOME`), автоустановки на ТВ по ADB (с автоопределением ABI), проверки RAM и снятия скриншотов.
- Добавлена поддержка локальных эмуляторов ПК (Android TV + смартфон) на `E:\Android`: скрипт [`scripts/emu.ps1`](file:///e:/DEV/Project/HDrezka%20Air/scripts/emu.ps1), команды `npm run emu:tv`, `npm run emu:phone`, `npm run emu:both`, `npm run emu:deploy`, а также динамическая поддержка `-PreactNativeArchitectures=x86_64` в [`plugins/withAbiSplits.js`](file:///e:/DEV/Project/HDrezka%20Air/plugins/withAbiSplits.js).

## [0.1.0] — 2026-12-23 (Стартовый релиз HDrezka Air)

### Архитектура и комплаенс
- Инициализирован чистый репозиторий **HDrezka Air** (`com.hdrezkaair.app`, `version: 0.1.0`, `versionCode: 1`) на базе форка Lumen (MIT) с изоляцией всех новых модулей в `src/air/` и `modules/air-*`.
- Удалены Firebase/Play Services (`@react-native-firebase/*`, `google-services.json`), скачивание видео (`@kesha-antonov/react-native-background-downloader`, разрешения `MANAGE_EXTERNAL_STORAGE` / `WRITE_EXTERNAL_STORAGE`) и лишние артефакты upstream (`yarn.lock`, `extensions/`, бинарники `apksigner`/`zipalign`, чужие QR-ассеты).
- Добавлены проверки соответствия [`docs/SERVICE_RULES.md`](file:///e:/DEV/Project/HDrezka%20Air/docs/SERVICE_RULES.md): требование HTTPS для авторизации ([`serviceRules.ts`](file:///e:/DEV/Project/HDrezka%20Air/src/air/compliance/serviceRules.ts)), отказ от хранения пароля в открытом MMKV ([`ServiceContext.tsx`](file:///e:/DEV/Project/HDrezka%20Air/src/context/ServiceContext.tsx)) и запрет передачи пароля по открытому HTTP в LAN-мосте.

### Производительность, плеер и сеть
- Профили `Auto / Lite / Balanced / Quality` ([`performanceProfiles.ts`](file:///e:/DEV/Project/HDrezka%20Air/src/air/performance/performanceProfiles.ts), [`airSettingsStore.ts`](file:///e:/DEV/Project/HDrezka%20Air/src/air/performance/airSettingsStore.ts)) с автовыбором по объёму RAM и секцией настроек [`AirSettingsSection.tsx`](file:///e:/DEV/Project/HDrezka%20Air/src/air/components/AirSettingsSection.tsx).
- Оптимизация ТВ-каталога и памяти: downscaling и политика кэша в `ThemedImage`, обычный `View` вместо `Animated.View` в `Lite`, адаптивный `drawDistance`, `detachInactiveScreens`, очистка `Image.clearMemoryCache()` перед запуском плеера.
- Подключён пассивный TTL-кэш каталога с in-flight coalescing ([`listCache.ts`](file:///e:/DEV/Project/HDrezka%20Air/src/air/cache/listCache.ts)) в [`RezkaApi/index.ts`](file:///e:/DEV/Project/HDrezka%20Air/src/api/RezkaApi/index.ts).
- Подключены адаптивная буферизация Media3 ([`bufferConfig.ts`](file:///e:/DEV/Project/HDrezka%20Air/src/air/player/bufferConfig.ts)), автопереключение CDN с backoff ([`cdnFailover.ts`](file:///e:/DEV/Project/HDrezka%20Air/src/air/network/cdnFailover.ts)) и нативный HUD-оверлей статистики ([`modules/air-player-stats`](file:///e:/DEV/Project/HDrezka%20Air/modules/air-player-stats/index.ts), [`AirPlayerStatsHud.tsx`](file:///e:/DEV/Project/HDrezka%20Air/src/air/components/AirPlayerStatsHud.tsx)).

### Субтитры, LAN-мост и автообновление
- Ядро субтитров ([`subtitleCore.ts`](file:///e:/DEV/Project/HDrezka%20Air/src/air/subtitles/subtitleCore.ts), [`providers.ts`](file:///e:/DEV/Project/HDrezka%20Air/src/air/subtitles/providers.ts)): SRT/VTT/ASS/SSA/TTML, автоопределение UTF-8/Windows-1251, сдвиг задержки, коррекция FPS, авто-матчинг ZIP-сезонов, клиенты OpenSubtitles.com и SubDL.
- Нативный LAN-мост ([`modules/air-lan-bridge`](file:///e:/DEV/Project/HDrezka%20Air/modules/air-lan-bridge/index.ts), [`AirLanBridgeOverlay.tsx`](file:///e:/DEV/Project/HDrezka%20Air/src/air/components/AirLanBridgeOverlay.tsx)): короткий адрес + 6-значный PIN для ПК/телефона (передача зеркала, логина, субтитров и handoff-позиции без внешнего сервера).
- Автообновление через GitHub Releases `denis-ershov/HDrezka-Air` и штатный `expo-file-system` ([`releaseSelector.ts`](file:///e:/DEV/Project/HDrezka%20Air/src/air/updater/releaseSelector.ts), [`installer.ts`](file:///e:/DEV/Project/HDrezka%20Air/src/util/App/installer.ts)).

### Качество и CI/CD
- Полная проверка TypeScript (`npm run typecheck`) проходит с **0 ошибок** по всему проекту.
- GitHub Actions: [`.github/workflows/ci.yml`](file:///e:/DEV/Project/HDrezka%20Air/.github/workflows/ci.yml) и [`.github/workflows/android-build.yml`](file:///e:/DEV/Project/HDrezka%20Air/.github/workflows/android-build.yml) (кэш Gradle, 4 ГБ heap, `concurrency: cancel-in-progress`, `paths-ignore` для документации, сборка `arm64-v8a`/`armeabi-v7a` + `checksums.sha256` и автоматическая публикация/обновление GitHub Releases `v<app.json.version>`).
- Документация: [`docs/SERVICE_RULES.md`](file:///e:/DEV/Project/HDrezka%20Air/docs/SERVICE_RULES.md), [`docs/ARCHITECTURE.md`](file:///e:/DEV/Project/HDrezka%20Air/docs/ARCHITECTURE.md), [`docs/IMPLEMENTATION_PLAN.md`](file:///e:/DEV/Project/HDrezka%20Air/docs/IMPLEMENTATION_PLAN.md), [`docs/REFERENCE_AUDIT.md`](file:///e:/DEV/Project/HDrezka%20Air/docs/REFERENCE_AUDIT.md), [`docs/APK_ANALYSIS.md`](file:///e:/DEV/Project/HDrezka%20Air/docs/APK_ANALYSIS.md).
- Community Standards GitHub: `CODE_OF_CONDUCT.md`, `CONTRIBUTING.md`, `SECURITY.md`, `ACCESSIBILITY.md`, шаблоны Issues и Pull Request.
- Брендинг и графика: установлена финальная иконка HDrezka Air (full-bleed + adaptive safe-zone + прозрачный squircle, без тёмных углов) в `assets/images/app-icon-*.png`, баннер только с названием в `assets/tv_icons/ic_banner.png` (`320×180`) и комплект Яндекс ТВ (`assets/yandex_tv/`); оба полных набора (`v1_gradient` и `v2_dark`) сохранены в `assets/brand_variants/`.
