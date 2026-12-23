# HDrezka Air

Лёгкий и быстрый клиент для Android TV и Android (форк [Lumen](https://github.com/falcofemoralis/lumen), MIT) с фокусом на производительность на слабых ТВ-приставках (1–2 ГБ RAM), собственную систему субтитров, локальный LAN-мост (QR-код + короткий URL для ПК) и строгое соблюдение правил сервиса HDrezka.

## Ключевые направления

- **Оптимизация под слабые ТВ:** профили производительности (`Auto`, `Lite`, `Balanced`, `Quality`), downscaling и лимит кэша постеров, пассивный TTL-кэш каталога, размонтирование неактивных экранов.
- **Плеер на Media3:** адаптивный `DefaultLoadControl`, сохранение AFR и нормализации звука (AudioFX), оверлей статистики декодера, авто-fallback между CDN.
- **Собственная система субтитров:** штатные, локальные и USB (через SAF), автоопределение `Windows-1251`, сдвиг задержки с пульта, загрузка с телефона/ПК по LAN, провайдеры OpenSubtitles.com / SubDL / SubSource.
- **Локальный LAN-мост (`air-lan-bridge`):** ввод логина, пароля, зеркала и загрузка субтитров с телефона (QR-код) или с ПК (короткий локальный адрес + 6-значный PIN) без внешних серверов.
- **Комплаенс:** строго локальный клиент для пользователей с Premium, без «качалок» видео, без передачи учётных данных третьим сервисам и без интеграции с Lampa.

## Документация проекта

- [`docs/SERVICE_RULES.md`](docs/SERVICE_RULES.md) — правила пользования сервисом HDrezka и Compliance Gate.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — архитектура, профили производительности, `air-lan-bridge` и синхронизация прогресса.
- [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md) — дорожная карта (Этапы 0–6), KPI и критерии приёмки.
- [`docs/REFERENCE_AUDIT.md`](docs/REFERENCE_AUDIT.md) — технический аудит референсов и лицензий.
- [`docs/APK_ANALYSIS.md`](docs/APK_ANALYSIS.md) — сравнительный анализ APK.
- [`docs/CHANGELOG.md`](docs/CHANGELOG.md) — история изменений.

## Разработка

```bash
npm install
npm run lint:check
npm run typecheck
npm test
```

## Лицензия

MIT License (см. [`LICENSE`](LICENSE)). Основан на форке [Lumen](https://github.com/falcofemoralis/lumen).
