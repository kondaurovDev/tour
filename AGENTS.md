# AGENTS.md

Инструкции для ИИ-агентов (Claude Code, Codex и др.), которые работают в этом репозитории.

## Что это

Сервис «Турнир на ставках»: читает события `bet.settled` / `bet.rollback` из RabbitMQ, начисляет и списывает очки в PostgreSQL, отдаёт `GET /leaderboard`. Задание — [TASK.md](TASK.md), принятые решения и их причины — [DECISIONS.md](DECISIONS.md). Перед изменением поведения прочитай соответствующий пункт DECISIONS.md.

## Команды

```bash
docker compose up -d postgres rabbitmq   # инфраструктура для локальной разработки
npm run build && npm start               # сервис на :3000 (миграции применяются при старте)
npm run produce -- --scenario            # демо-события; без флага — случайные
npm run demo                             # пульт демо на :8080 (в Docker — контейнер demo)

npm run check                            # формат + линтер + сборка + типы scripts/ и test/ + unit-тесты
npm run test:e2e                         # e2e против сервиса на :3000
npm run format                           # oxfmt --write
npm run db:generate                      # новая SQL-миграция после правки schema.ts
```

E2E ходит в уже запущенный сервис. Чтобы проверить свои изменения, пересобери контейнер: `docker compose up -d --build --force-recreate app`, или останови его (`docker compose stop app`) и запусти сервис локально.

## Устройство

```
src/
├── main.ts, app.module.ts, config.ts   # старт, корневой модуль, env + курсы валют
├── db/          schema.ts (таблицы bets, player_scores), db.module.ts (пул pg, Drizzle), migrations/ (SQL)
├── rabbit/      topology.ts (имена и объявление очередей), rabbit.service.ts (соединение, подписка)
├── bets/        bet-event.ts (проверка события), points.ts (формула), bets.service.ts (транзакции), bets.consumer.ts (ack/nack)
└── leaderboard/ leaderboard.service.ts (топ-100 и позиция), leaderboard.controller.ts
scripts/         produce.ts (фейковая платформа ставок), scenario.ts (демо-сценарий, его же использует e2e),
                 demo/ (пульт демо: server.ts + index.html, отдельно от сервиса)
test/unit/       без БД и брокера
test/e2e/        против запущенного сервиса
config/rates.json  курсы к USD
```

## Инварианты — не ломать

- **Одно событие — одна транзакция**, `ack` только после коммита. Никогда не подтверждать сообщение до записи в БД.
- **Идемпотентность через первичный ключ `bets.bet_id`** и `ON CONFLICT DO NOTHING`. Результат не должен зависеть от порядка и повторов событий — это проверяет e2e.
- **`player_scores` = сумма `bets.points` по `settled`-ставкам игрока**, только игроки с очками > 0, `last_scored_at` = максимальный `settled_at` среди этих ставок. Меняется только в той же транзакции, что и `bets`.
- **Rollback вычитает `bets.points`**, а не пересчитывает по текущему курсу.
- **Порядок лидерборда** (`points DESC, last_scored_at, player_id`) задан в трёх местах, менять вместе: индекс в `schema.ts`, `orderBy` и условие подсчёта позиции в `leaderboard.service.ts`.
- **Деньги — строки и `decimal.js`**, никогда не `number`. В БД — `numeric`.
- **Битое сообщение** бросает `InvalidEventError` (→ DLQ без повтора); любая другая ошибка через 5 секунд возвращает сообщение в очередь. Только `channel.reject`, не `nack`: с RabbitMQ 4.3 `nack` не засчитывается в лимит 20 доставок.

## Ограничения, которые легко нарушить

- **TypeScript 7** (компилятор на Go, без JS-API): не добавлять Nest CLI, ts-jest, ts-node и другое, что вызывает компилятор из JS. Сборка — `tsc`, тесты — Vitest.
- **`scripts/*.ts` и `src/rabbit/topology.ts` запускает Node.js напрямую** (встроенное удаление типов). В них только «стираемый» TypeScript: без `enum`, `namespace`, параметров-свойств в конструкторе. Импорты в `scripts/` — с расширением `.ts`. `topology.ts` не должен импортировать другие файлы проекта (только `import type`): продюсер грузит его без сборки. Это проверяет `npm run typecheck` (`scripts/tsconfig.json`: `erasableSyntaxOnly`, `verbatimModuleSyntax`).
- **Пульт демо (`scripts/demo/`) — не часть сервиса.** Не импортировать его из `src/` и не добавлять в сервис эндпоинты ради пульта (DECISIONS.md, п. 16).
- **У `src/`, `scripts/` и `test/` свои `tsconfig.json`; в них `types: ["node"]`** — начиная с TS 6 типы `@types/*` не подключаются сами.
- Проект собирается в CommonJS, а пакеты Nest 12 — ES-модули; Node грузит их через `require(esm)`. Не переводить проект на ESM без причины.
- **Миграции:** правишь `schema.ts` → `npm run db:generate` → коммитишь новый файл в `src/db/migrations/`. Уже применённые миграции не редактировать.

## Соглашения

- Стиль задаёт `oxfmt`: без точек с запятой, одинарные кавычки, ширина 100. Перед коммитом — `npm run check`.
- Логи в `src/` — только через `Logger` из Nest (`no-console` в линтере).
- Комментарии — на русском, одна-две строки, только там, где код сам не объясняет: неочевидное «почему», ловушка, внешний факт. Не пересказывать код и DECISIONS.md — сослаться: `// DECISIONS п. 6`.
- Новая зависимость — только если без неё никак; причину записать в DECISIONS.md.
- Новое решение по поведению (формула, порядок, обработка ошибок) — отдельный пункт в DECISIONS.md.

## Готово, когда

1. `npm run check` зелёный.
2. Если менялись `bets/`, `leaderboard/`, `rabbit/` или схема — пересобран контейнер и `npm run test:e2e` зелёный.
3. README и DECISIONS.md отражают изменение.
