# Турнир на ставках

Сервис начисляет игрокам очки по событиям ставок из RabbitMQ и отдаёт лидерборд: топ-100 и позицию игрока.

NestJS, PostgreSQL, RabbitMQ; TypeScript 7, Drizzle, Vitest. Задание — [TASK.md](TASK.md), решения — [DECISIONS.md](DECISIONS.md).

## Запуск

```bash
docker compose up -d --build
```

Нужны свободные порты 3000, 8080, 5432, 5672 и 15672.

- http://localhost:8080 — пульт демо: отправляет события и показывает, что сделал сервис;
- http://localhost:3000/leaderboard — сервис;
- http://localhost:15672 — RabbitMQ (`tour` / `tour`).

## Лидерборд

```bash
curl -s localhost:3000/leaderboard -H 'X-Player-Id: fred'
```

```json
{
  "top": [{ "position": 1, "playerId": "eve", "points": 27 }],
  "me": { "position": 3, "playerId": "fred", "points": 18 }
}
```

`me` — игрок из заголовка, даже вне топа; без очков — `position: null`, без заголовка — `me: null`.

## Продюсер

```bash
docker compose exec app npm run produce -- --scenario   # демо-сценарий: по событию на каждый особый случай
docker compose exec app npm run produce                 # случайные ставки с дублями и отменами (--bets, --players, ...)
```

С Node.js на хосте — то же без `docker compose exec app` (после `npm install`).

## Проверки

Нужны Node.js 22.18+ и `npm install`.

```bash
npm run check      # формат, линтер, сборка, типы, unit-тесты
npm run test:e2e   # демо-сценарий против запущенного сервиса
```

## Разработка

Node.js 22.18+. `docker compose up -d postgres rabbitmq` (если уже поднят весь стек — `docker compose stop app`), затем `npm install && npm run build && npm start`. Переменные окружения: `PORT`, `DATABASE_URL`, `RABBITMQ_URL`, `RABBITMQ_PREFETCH`, `RATES_FILE`.
