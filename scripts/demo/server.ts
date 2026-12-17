// Пульт демо, отдельно от сервиса (DECISIONS п. 16). Сервис не отвечает отправителю,
// поэтому реакцию пульт узнаёт по базе: ставка и очки игрока до и после события.
import { connect } from 'amqplib'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import pg from 'pg'
import {
  assertTopology,
  DEAD_LETTER_QUEUE,
  EXCHANGE,
  ROUTING_KEYS,
} from '../../src/rabbit/topology.ts'
import { buildScenario } from '../scenario.ts'

const PORT = Number(process.env.DEMO_PORT ?? 8080)
const API_URL = process.env.API_URL ?? 'http://localhost:3000'
const RATES_FILE = process.env.RATES_FILE ?? join(import.meta.dirname, '../../config/rates.json')

// только чтобы объяснить отказ: «валюты XYZ нет в курсах»
const rates = JSON.parse(await readFile(RATES_FILE, 'utf8')) as Record<string, string>

const db = new pg.Pool({
  connectionString: process.env.DATABASE_URL ?? 'postgres://tour:tour@localhost:5432/tour',
})
// без обработчика обрыв соединения с БД завершит процесс
db.on('error', (err) => console.error(`БД: ${err.message}`))

const connection = await connect(process.env.RABBITMQ_URL ?? 'amqp://tour:tour@localhost:5672')
const channel = await connection.createConfirmChannel()
await assertTopology(channel)

class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

interface SendRequest {
  type: string
  event: { betId: string; playerId: string; currency: string }
}

const routes: Record<string, (url: URL, body: unknown) => Promise<unknown>> = {
  'POST /api/scenario': async () => {
    await db.query('TRUNCATE bets, player_scores')
    await channel.purgeQueue(DEAD_LETTER_QUEUE)
    return buildScenario(randomUUID().slice(0, 8), new Date(Date.now() - 60 * 60_000))
  },

  'POST /api/events': async (_url, body) => {
    const { type, event } = parseSendRequest(body)
    const before = await snapshot(event.betId, event.playerId)

    channel.publish(EXCHANGE, type, Buffer.from(JSON.stringify(event)), {
      persistent: true,
      contentType: 'application/json',
    })
    await channel.waitForConfirms()
    await sleep(400) // время сервису на обработку

    const after = await snapshot(event.betId, event.playerId)
    return { before, after, knownCurrency: event.currency in rates }
  },

  'GET /api/leaderboard': async (url) => {
    const player = url.searchParams.get('player')?.trim()
    try {
      const res = await fetch(`${API_URL}/leaderboard`, {
        headers: player ? { 'X-Player-Id': player } : {},
      })
      return await res.json()
    } catch {
      return { error: `Сервис турнира недоступен (${API_URL})` }
    }
  },
}

async function snapshot(betId: string, playerId: string) {
  const [bet, score, dlq] = await Promise.all([
    db.query<{ status: string; points: string }>(
      'SELECT status, points FROM bets WHERE bet_id = $1',
      [betId],
    ),
    db.query<{ points: string }>('SELECT points FROM player_scores WHERE player_id = $1', [
      playerId,
    ]),
    channel.checkQueue(DEAD_LETTER_QUEUE),
  ])
  return {
    bet: bet.rows[0] ?? null,
    score: Number(score.rows[0]?.points ?? 0),
    dlq: dlq.messageCount,
  }
}

// содержимое события проверит сервис
function parseSendRequest(body: unknown): SendRequest {
  const { type, event } = (body ?? {}) as Partial<SendRequest>
  const types: string[] = Object.values(ROUTING_KEYS)
  if (!type || !types.includes(type)) {
    throw new HttpError(400, `type: одно из ${types.join(', ')}`)
  }
  if (typeof event?.betId !== 'string' || typeof event.playerId !== 'string') {
    throw new HttpError(400, 'event: нужны betId и playerId')
  }
  return { type, event }
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  let raw = ''
  for await (const chunk of req) raw += String(chunk)
  if (!raw) return undefined
  try {
    return JSON.parse(raw)
  } catch {
    throw new HttpError(400, 'Тело запроса — не JSON')
  }
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(body))
}

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost')

  if (req.method === 'GET' && url.pathname === '/') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    res.end(await readFile(join(import.meta.dirname, 'index.html')))
    return
  }

  const route = routes[`${req.method} ${url.pathname}`]
  if (!route) return send(res, 404, { error: 'Not found' })
  send(res, 200, await route(url, await readJson(req)))
}

const server = createServer((req, res) => {
  handle(req, res).catch((err: unknown) => {
    if (!(err instanceof HttpError)) console.error(err)
    const message = err instanceof Error ? err.message : String(err)
    send(res, err instanceof HttpError ? err.status : 500, { error: message })
  })
})

server.listen(PORT, () => console.log(`Пульт демо: http://localhost:${PORT}`))

// иначе docker compose stop ждёт 10 секунд
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close()
    void Promise.allSettled([connection.close(), db.end()]).then(() => process.exit(0))
  })
}
