# Contributing to HDrezka Air

Спасибо за интерес к развитию **HDrezka Air**!

## Быстрый старт

```bash
npm install --legacy-peer-deps
npm run typecheck
npm run lint:check
npm test
```

## Архитектурные правила

1. **Изоляция новых модулей:** вся новая логика HDrezka Air размещается в `src/air/` и `modules/air-*`, с минимальными точечными изменениями в унаследованном коде.
2. **Лицензионная чистота (MIT):** запрещено копировать код из GPL-проектов или закрытых APK. Допустимы только собственные реализации и совместимый MIT/Unlicense код с атрибуцией.
3. **Соблюдение правил сервиса:** перед добавлением новой функции обязательно сверьтесь с [`docs/SERVICE_RULES.md`](docs/SERVICE_RULES.md) (без видео-качалок, без передачи паролей/cookies третьим сервисам, без скрейпинга, без интеграции с Lampa).
4. **Документация:** любые изменения кода/конфигов сопровождаются обновлением [`docs/CHANGELOG.md`](docs/CHANGELOG.md) и при необходимости [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Процесс отправки PR

1. Создайте ветку от `main`.
2. Убедитесь, что `npm run typecheck`, `npm run lint:check` и `npm test` завершаются без ошибок.
3. Откройте Pull Request, заполнив шаблон PR.
