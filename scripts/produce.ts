// Изображает платформу ставок: npm run produce [-- --scenario | --bets 200 --invalid 2 ...]
import { connect, type ConfirmChannel } from 'amqplib'
import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { assertTopology, EXCHANGE, ROUTING_KEYS } from '../src/rabbit/topology.ts'
import { buildScenario } from './scenario.ts'

const { values: args } = parseArgs({
  options: {
    scenario: { type: 'boolean', default: false },
    bets: { type: 'string', default: '50' },
    players: { type: 'string', default: '5' },
    rollbacks: { type: 'string', default: '0.1' }, // доля ставок, которые потом отменят
    duplicates: { type: 'string', default: '0.1' }, // доля событий, отправленных повторно
    invalid: { type: 'string', default: '0' }, // сколько битых сообщений отправить (уйдут в DLQ)
    url: { type: 'string', default: process.env.RABBITMQ_URL ?? 'amqp://tour:tour@localhost:5672' },
  },
})

const connection = await connect(args.url)
const channel = await connection.createConfirmChannel()
await assertTopology(channel)

if (args.scenario) {
  await sendScenario(channel)
} else {
  await sendRandom(channel)
}
await connection.close()

function publish(ch: ConfirmChannel, routingKey: string, body: unknown): void {
  ch.publish(EXCHANGE, routingKey, Buffer.from(JSON.stringify(body)), {
    persistent: true,
    contentType: 'application/json',
  })
}

async function sendScenario(ch: ConfirmChannel): Promise<void> {
  const run = randomUUID().slice(0, 8)
  const steps = buildScenario(run, new Date(Date.now() - 60 * 60_000))

  for (const [i, step] of steps.entries()) {
    publish(ch, step.type, step.event)
    await ch.waitForConfirms()
    console.log(
      `${String(i + 1).padStart(2)}. ${step.type.padEnd(12)} ${step.event.betId}  ${step.note}`,
    )
    // пауза только ради читаемых логов
    await sleep(200)
  }
  console.log('\nЛидерборд: curl -s localhost:3000/leaderboard -H "X-Player-Id: fred"')
}

async function sendRandom(ch: ConfirmChannel): Promise<void> {
  const currencies = ['USD', 'EUR', 'GBP', 'BRL']
  const players = Number(args.players)

  const bets = Array.from({ length: Number(args.bets) }, () => {
    const stake = 1 + Math.random() * 99
    // Примерно 45% ставок выигрывают с коэффициентом от 1.2 до 5.
    const won = Math.random() < 0.45
    const odds = 1.2 + Math.random() * 3.8
    return {
      betId: `bet-${randomUUID()}`,
      playerId: `player-${1 + Math.floor(Math.random() * players)}`,
      currency: currencies[Math.floor(Math.random() * currencies.length)],
      stake: stake.toFixed(2),
      winAmount: won ? (stake * odds).toFixed(2) : '0.00',
      settledAt: new Date().toISOString(),
    }
  })

  let duplicates = 0
  for (const bet of bets) {
    publish(ch, ROUTING_KEYS.settled, bet)
    if (Math.random() < Number(args.duplicates)) {
      publish(ch, ROUTING_KEYS.settled, bet)
      duplicates++
    }
  }

  const rolledBack = bets.filter(() => Math.random() < Number(args.rollbacks))
  for (const bet of rolledBack) {
    publish(ch, ROUTING_KEYS.rollback, bet)
  }

  for (let i = 0; i < Number(args.invalid); i++) {
    publish(ch, ROUTING_KEYS.settled, { betId: `broken-${i}`, stake: 'много' })
  }

  await ch.waitForConfirms()
  console.log(
    `Sent: ${bets.length} bet.settled, ${duplicates} duplicates, ` +
      `${rolledBack.length} bet.rollback, ${args.invalid} invalid`,
  )
}
