# Технический аудит референсов — HDrezka Air

> **Дата:** 23 декабря 2026 г.  
> **Охват:** фактический разбор исходного кода 5 локально сохранённых открытых референсов (`references/`) + 5 контрольных APK (`apks/`, см. [APK_ANALYSIS.md](file:///e:/DEV/Project/HDrezka%20Air/docs/APK_ANALYSIS.md)) + архитектурные контракты провайдеров субтитров.  
> **Юридическая и комплаенс-граница:** код из GPL-3.0 (`KFDX/RDX-TV`, `Bazarr`, `HDRezka Kodi`) и проектов без лицензии (`HDRC`, закрытые APK) **не копируется** — фиксируются только чистые инженерные идеи для собственной реализации в MIT-форке. Все фичи сверены с [SERVICE_RULES.md](file:///e:/DEV/Project/HDrezka%20Air/docs/SERVICE_RULES.md).

---

## 1. Lumen (`references/lumen`, v1.6.2, MIT) — Базовая платформа

### Ключевые архитектурные находки
- **Главная точка нативной расширяемости — `ReactNativeVideoPlugin`:**
  В [`SubtitleStylePlugin.kt`](file:///e:/DEV/Project/HDrezka%20Air/references/lumen/modules/react-native-subtitle-style/android/src/main/java/expo/modules/subtitlestyle/SubtitleStylePlugin.kt) Lumen использует встроенный Plugin API `react-native-video` v7 для прямого доступа к `VideoView` / `PlayerView` и `SubtitleView`.  
  **Что это даёт HDrezka Air:** мы можем подключать свои нативные Kotlin-модули (`AirPlayerStatsPlugin`, `AirLoadControlPlugin`, `AirDualSubtitlePlugin`) без переписывания плеера и с минимальным диффом к upstream Lumen.
- **Сильная ТВ-сетка:** [`FilmGrid.component.atv.tsx`](file:///e:/DEV/Project/HDrezka%20Air/references/lumen/src/component/FilmGrid/FilmGrid.component.atv.tsx) уже использует `@shopify/flash-list` v2, O(1) `nextFocusResolver` (`measureChildrenLayout: false`) и флаг `isLowMode`.
- **Патч Media3:** [`patches/react-native-video+7.0.0-beta.11.patch`](file:///e:/DEV/Project/HDrezka%20Air/references/lumen/patches/react-native-video+7.0.0-beta.11.patch) поднимает Media3 до `1.11.0` и исправляет нулевые OkHttp-таймауты.
- **Синхронизация прогресса:** [`RezkaApi/index.ts`](file:///e:/DEV/Project/HDrezka%20Air/references/lumen/src/api/RezkaApi/index.ts#L1263-L1273) вызывает `/ajax/send_save` с захардкоженным `current_time: '1'`, а точные секунды хранит в опциональном Firebase Firestore (`timestamps`).

### Найденные узкие места (что исправляем в первую очередь)
1. **Память изображений:** `cachePolicy="memory-disk"` + отсутствие downscaling под размер карточки + `transition={250}` и `Animated.View` (Reanimated v4) на каждой карточке в `FilmCard.component.atv.tsx`.
2. **Навигатор:** одновременное удержание нескольких смонтированных экранов каталога с их `FlashList` и постерами.
3. **Лишний вес (26.06 МБ `.so` на `arm64-v8a`):** Firebase/Play Services, видео-качалка (`react-native-downloads` + `react-native-background-downloader` — конфликт с п. 3 правил сервиса!), дублирующиеся Fresco/AVIF/GIF `.so` (~1.73 МБ), мобильные `TrueSheet`/`KeyboardController` на ТВ.
4. **Плеер:** нет адаптивного `DefaultLoadControl`, нет HUD-статистики декодера, нет авто-fallback CDN, нет FFmpeg-аудиодекодера (AC3/EAC3/DTS).

---

## 2. HDREZKA Windows (`references/HDREZKA-Windows`, MIT) — Сеть, кэш, постеры

Лицензия **MIT** (порт `voidboost/hdrezka-swiftui`, MIT) — идеи и алгоритмы можно свободно адаптировать с указанием атрибуции.

### Что берём в HDrezka Air
1. **Оптимизация постеров ([`PosterCache.cs`](file:///e:/DEV/Project/HDrezka%20Air/references/HDREZKA-Windows/src/HDREZKA.App/Services/PosterCache.cs)):**
   - **In-flight deduplication:** один URL = одна HTTP-загрузка, даже если 5 карточек запросили его одновременно.
   - **Concurrency gate (`SemaphoreSlim`):** жёсткий лимит параллельных загрузок (для ТВ в `Lite` — 3–4, в `Balanced` — 6), чтобы быстрый скролл не устраивал шторм запросов и GC.
   - **DecodePixelWidth:** декодирование строго под фактическую ширину карточки (×scale), а не в оригинальные 500–1000+ px.
   - **LRU-лимит памяти + дисковый кэш с TTL и атомарной записью через `.tmp`.**
2. **Пассивный кэш каталога ([`ListCache.cs`](file:///e:/DEV/Project/HDrezka%20Air/references/HDREZKA-Windows/src/HDREZKA.App/Services/ListCache.cs)):**
   - TTL-кэш + склеивание параллельных запросов по одному ключу (in-flight coalescing): возврат на «Главную» не шлёт повторно 7 запросов.
   - Полная очистка кэша (`Clear()`) при смене зеркала.
   - Полностью соответствует п. 3 правил HDrezka (снижает нагрузку на сервис, без фонового скрейпинга).
3. **Безопасность и UX зеркал/CDN:**
   - Запрет отправки логина/пароля по незащищённому `http://` (требование `https://` для авторизации).
   - Явные человекочитаемые сообщения при блокировке/недоступности CDN и предупреждение при смене зеркала (куки привязаны к домену).

---

## 3. Just Player (`references/JustPlayer`, Unlicense) — Субтитры и Media3

Лицензия **Unlicense (Public Domain)** — лучший открытый референс по работе Media3 с внешними субтитрами на Android.

### Что берём в HDrezka Air
1. **Внешние субтитры и SAF/USB ([`SubtitleUtils.java`](file:///e:/DEV/Project/HDrezka%20Air/references/JustPlayer/app/src/main/java/com/brouken/player/SubtitleUtils.java)):**
   - Точный маппинг расширений в Media3 `MimeTypes`: `.srt` → `APPLICATION_SUBRIP`, `.vtt` → `TEXT_VTT`, `.ass`/`.ssa` → `TEXT_SSA`, `.ttml`/`.dfxp` → `APPLICATION_TTML`.
   - Работа с локальными папками и USB-накопителями через **Android SAF (`DocumentFile.fromTreeUri`)** — полностью без опасного `MANAGE_EXTERNAL_STORAGE`.
   - Автоматическое определение языка из имени файла (`movie.ru.srt` → `ru`) и поиск субтитров рядом с видео.
2. **Надёжная работа Media3:**
   - Паттерн `CustomDefaultTrackNameProvider` для понятного отображения форматов (`SRT`, `SSA`, `VTT`) и языков в меню выбора дорожек.

---

## 4. RDX-TV / KFDX (`references/KFDX`, GPL-3.0-only) — Clean-room идеи

> **Лицензия GPL-3.0-only:** код не копируется; фиксируются только архитектурные идеи.

### Что адаптируем (clean-room)
- **Оценка стабильности зеркал/CDN:** измерение `latency_ms` на активных потоках/зеркалах + индикатор статуса соединения.
- **Оверлей статистики и контроль буфера:** переносим идею в нативный Kotlin-плагин Media3 (`AirPlayerStatsPlugin` + адаптивный `DefaultLoadControl` под профили RAM).
- **UX «Продолжить просмотр» (`Play Next`):** приоритетный верхний ряд с визуальной полосой прогресса, `SxxEyy`, оставшимся временем и автоматическим предложением следующей серии после >90% просмотра.

---

## 5. HDRC (`references/HDRC`, All Rights Reserved) — Clean-room ориентир

> **Лицензия отсутствует:** код не копируется; используется как эталон минимализма (4.30 МБ APK).

### Что учитываем
- **Агрессивная очистка кэша изображений:** явный вызов `Glide.clearMemory()` при переходе между тяжёлыми экранами и перед открытием плеера (адаптируем через `expo-image` / нативный хук `onTrimMemory`).
- **Минималистичный Media3:** чистая связка `ExoPlayer` + `OkHttpDataSource` + `PlayerView` доказывает, что сам плеер потребляет минимум памяти, а основной резерв экономии RAM в Lumen — это JS/UI-слой и декодирование картинок.
- *Не берём:* встроенный `libbyedpi.so` (риск нарушения п. 3 правил сервиса и лишний нативный бинарник; вопросы доступа решаются через официальное зеркало `mirror@hdrezka.org` или личный VPN пользователя по п. 8 правил).

---

## 6. Закрытые APK и внешние референсы (Bazarr, mpv-android, Kodi)

- **HDrezka TV Astro (`5.19 МБ`, Compose for TV):** подтвердил жизнеспособность встроенного LAN веб-интерфейса (`assets/login.html`, `continue.html`) — реализуем свой единый `modules/air-lan-bridge` (QR для телефона + короткий URL и 6-значный PIN для ПК). Также задаёт планку для Этапа 6 (полный ТВ-клиент на Compose for TV ≈ 5 МБ).
- **HDRezka Client (`14.96 МБ` universal / `~6.5 МБ` на 1 ABI):** показал практическую ценность **Media3 FFmpeg extension (`libffmpegJNI.so`, ~1.1 МБ/ABI)** для программного декодирования AC3/EAC3/DTS на бюджетных ТВ-приставках.
- **HDrezka NG (`3.48 МБ`, Compose Material3 Adaptive):** эталон минимального размера APK и UX настраиваемой главной / скрытия спойлеров.
- **Bazarr (GPL-3.0, clean-room):** используем только официальные REST API контракты провайдеров (`OpenSubtitles.com` v1, `SubDL`, `SubSource`) и принцип скоринга совпадений (IMDB ID → название + год + SxxEyy → релиз-группа).
- **mpv-android (MIT) / HDRezka Kodi (GPL-3.0):** оставлены на P2 (сложные ASS-субтитры и дополнительные эвристики синхронизации).
