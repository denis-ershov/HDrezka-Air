# Сравнительный анализ APK (Этап 0 — APK Analyzer)

> **Дата анализа:** 23 декабря 2026 г.  
> **Метод:** статический анализ структуры пакетов (аналог Android Studio APK Analyzer: распределение по категориям, DEX, нативные `.so`, `assets/`, `META-INF/*.version`, свойства зависимостей). Закрытый исходный код не копируется, защиты не обходятся.

---

## 1. Сводная таблица по 5 APK

| Приложение | Файл | Размер APK | Архитектуры (ABI) | DEX (распак.) | Native `.so` (распак.) | `assets/` | Основной стек (по составу APK) |
|---|---|---|---|---|---|---|---|
| **HDrezka NG** | `hdrezka-ng-0.4.5.apk` | **3.48 МБ** | Universal (4 ABI, 0 тяжёлых `.so`) | 1 DEX (**5.21 МБ**) | 0.06 МБ (2 системные `.so`) | 0.01 МБ | Kotlin + Jetpack Compose 1.7.6 + Material3 Adaptive + DataStore |
| **HDRC** | `hdrc-v1.1.0-release.apk` | **4.30 МБ** | Universal (4 ABI) | 1 DEX (**3.64 МБ**) | 0.52 МБ (`libbyedpi.so` × 4) | 0.08 МБ | Kotlin + Android Views (XML) + Media3 + GLSL shaders |
| **HDrezka TV Astro** | `hdrezka-tv-astro-v2.0.1.apk` | **5.19 МБ** | Universal (4 ABI, 0 тяжёлых `.so`) | 1 DEX (**7.30 МБ**) | 0.06 МБ (2 системные `.so`) | 0.46 МБ | Kotlin + **Compose for TV (`androidx.tv:tv-material:1.1.0`)** + Paging 3 + Room + Hilt + Navigation 3 + встроенный локальный веб-интерфейс (`login.html`, `continue.html`) |
| **HDRezka Client** | `hdrezka-client-v0.5.1.apk` | **14.96 МБ** (~6.5 МБ на 1 ABI) | Universal (4 ABI) | 2 DEX (**8.28 МБ**) | 8.42 МБ (`libffmpegJNI.so`, `libsqliteJni.so` × 4) | 1.73 МБ | Kotlin + Compose Multiplatform (`composeResources`) + Room 3 + Navigation 3 + WorkManager + **FFmpeg Media3 ext** + Firebase Analytics |
| **Lumen (база)** | `lumen-1.6.2-arm64-v8a.apk` | **23.16 МБ** (только 1 ABI!) | `arm64-v8a` | 3 DEX (**14.14 МБ**) | **26.06 МБ** (28 `.so` файлов!) | **5.61 МБ** (`index.android.bundle`) | Expo 57 + React Native TVOS 0.86 + Hermes + Reanimated v4 + Worklets + Nitro + Media3 1.11 + Firebase/Play Services |

---

## 2. Детальный разбор нативных библиотек Lumen (`arm64-v8a`, 26.06 МБ)

Ключевая причина большого размера APK и высокого базового потребления RAM в Lumen — 28 нативных `.so` библиотек (плюс `index.android.bundle` 5.74 МБ):

| Библиотека | Размер (распак.) | Назначение / Комментарий |
|---|---:|---|
| `libreactnative.so` | 6.84 МБ | Ядро React Native (New Architecture / Fabric) |
| `libhermesvm.so` + `libhermestooling.so` | 2.55 МБ | JS-движок Hermes |
| `libappmodules.so` | 2.35 МБ | Скомпилированные Turbo/codegen модули приложения |
| `libReactNativeVideo.so` | 2.02 МБ | Нативный мост `react-native-video` v7 (Nitro) |
| `libreanimated.so` + `libworklets.so` | 2.55 МБ | Reanimated v4 + Worklets (большой overhead на слабых ТВ) |
| `libexpo-modules-core.so` | 1.45 МБ | Ядро Expo Modules |
| `libc++_shared.so` | 1.26 МБ | C++ runtime |
| `libreact_codegen_rnscreens.so` + `librnscreens.so` | 1.30 МБ | React Native Screens |
| `libNitroModules.so` + `libNitroMmkv.so` + `libmmkv.so` | 1.76 МБ | Nitro JSI + MMKV |
| `libavif_android.so` + `libnative-imagetranscoder.so` + `libanimation-decoder-gif.so` + `libimagepipeline.so` | 1.73 МБ | **Кандидат на чистку:** Fresco/AVIF/GIF декодеры, дублирующиеся с `expo-image` |
| `libreact_codegen_rnsvg.so` | 0.77 МБ | SVG (можно сократить/заменить на ТВ) |
| `libzstd-kmp.so` | 0.71 МБ | Сжатие Zstd |
| `libreact_codegen_TrueSheetSpec.so` + `libreact_codegen_RNKC.so` | 0.59 МБ | Мобильные bottom-sheet / keyboard-controller (не нужны на ТВ) |
| Прочие (`libjsi.so`, `libfbjni.so`, `safeareacontext`, `gesturehandler`, `datastore`) | ~0.95 МБ | Базовые системные слои RN |

---

## 3. Практические выводы для архитектуры HDrezka Air

1. **Быстрые победы по урезанию Lumen (Этапы 1–2):**
   - Удаление Firebase (`firebase-auth-interop`, `firestore`, `play-services-auth/fido`), видео-качалки (`react-native-background-downloader`) и лишних мобильных/Fresco модулей заметно сократит количество DEX-файлов, размер APK и время холодного старта.
   - Замена `Animated.View` (Reanimated) на обычный `View` в режиме `Lite` позволит разгрузить UI-поток на ТВ с 1–2 ГБ RAM.
2. **Подтверждение идеи локального веб-сервера (из наблюдения за Astro):**
   - В `HDrezka TV Astro` (`assets/`: `login.html`, `continue.html`, `style`, `js`) уже успешно применяется паттерн встроенного локального веб-интерфейса для взаимодействия с телефона. Наш **LAN QR-сервер для субтитров** (Этап 4) следует тому же проверенному паттерну.
3. **Полезная идея для плеера (из наблюдения за HDRezka Client):**
   - Подключение **Media3 FFmpeg extension (`libffmpegJNI.so`, ~1.1 МБ на ABI)** решает проблему отсутствия аппаратных декодеров AC3/EAC3/DTS на бюджетных Android TV-приставках. Стоит добавить как опцию/задачу в Этап 3.
4. **Ориентир для Этапа 6 (Go/No-Go по Compose for TV):**
   - `HDrezka NG` (3.48 МБ) и `HDrezka TV Astro` (5.19 МБ) показывают, что чистый **Kotlin + Compose for TV (`androidx.tv:tv-material`) + Paging 3 + Room + Media3** даёт **в 4–6 раз меньший APK** и на порядок меньший нативный footprint, чем React Native (26 МБ `.so`). Это подтверждает правильность нашего плана: сначала выжимаем максимум из форка Lumen на Этапах 1–3, а на Этапе 6 принимаем решение по фактическим замерам ADB/Perfetto на 1–2 ГБ ТВ.

---

## 4. Следующий шаг Этапа 0 (динамические замеры)
После установки Android SDK (`adb`, `perfetto`) провести единый прогон всех 5 APK на реальном устройстве/ТВ (1–2 ГБ RAM):
- `adb shell am start -W` (cold start TTID/TTFD);
- `adb shell dumpsys meminfo <pkg>` (PSS в каталоге и в плеере);
- `adb shell dumpsys gfxinfo <pkg> framestats` (% slow/frozen frames при навигации пультом).
