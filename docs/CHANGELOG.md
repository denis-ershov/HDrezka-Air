# Changelog — HDrezka Air

Все значимые изменения проекта фиксируются в этом файле. Версии синхронизированы с `package.json` и `app.json`.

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
- GitHub Actions: [`.github/workflows/ci.yml`](file:///e:/DEV/Project/HDrezka%20Air/.github/workflows/ci.yml) и [`.github/workflows/android-build.yml`](file:///e:/DEV/Project/HDrezka%20Air/.github/workflows/android-build.yml) (кэш Gradle, 4 ГБ heap для `packageRelease`, `concurrency: cancel-in-progress`, `paths-ignore` для документации, сборка `arm64-v8a`/`armeabi-v7a` через [`plugins/withAbiSplits.js`](file:///e:/DEV/Project/HDrezka%20Air/plugins/withAbiSplits.js) + `checksums.sha256`).
- Документация: [`docs/SERVICE_RULES.md`](file:///e:/DEV/Project/HDrezka%20Air/docs/SERVICE_RULES.md), [`docs/ARCHITECTURE.md`](file:///e:/DEV/Project/HDrezka%20Air/docs/ARCHITECTURE.md), [`docs/IMPLEMENTATION_PLAN.md`](file:///e:/DEV/Project/HDrezka%20Air/docs/IMPLEMENTATION_PLAN.md), [`docs/REFERENCE_AUDIT.md`](file:///e:/DEV/Project/HDrezka%20Air/docs/REFERENCE_AUDIT.md), [`docs/APK_ANALYSIS.md`](file:///e:/DEV/Project/HDrezka%20Air/docs/APK_ANALYSIS.md).
- Community Standards GitHub: `CODE_OF_CONDUCT.md`, `CONTRIBUTING.md`, `SECURITY.md`, `ACCESSIBILITY.md`, шаблоны Issues и Pull Request.
- Брендинг и графика: установлена финальная иконка HDrezka Air (full-bleed + adaptive safe-zone + прозрачный squircle, без тёмных углов) в `assets/images/app-icon-*.png`, баннер только с названием в `assets/tv_icons/ic_banner.png` (`320×180`) и комплект Яндекс ТВ (`assets/yandex_tv/`); оба полных набора (`v1_gradient` и `v2_dark`) сохранены в `assets/brand_variants/`.
