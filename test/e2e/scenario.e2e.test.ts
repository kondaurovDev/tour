// Против запущенного сервиса. События разом: порядок обработки произвольный, итог — тот же.
import { connect } from 'amqplib'
import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { expect, test } from 'vitest'
import { buildScenario } from '../../scripts/scenario'
import { assertTopology, EXCHANGE } from '../../src/rabbit/topology'

const RABBITMQ_URL = process.env.RABBITMQ_URL ?? 'amqp://tour:tour@localhost:5672'
const API_URL = process.env.API_URL ?? 'http://localhost:3000'

interface Me {
  position: number | null
  playerId: string
  points: number
}

async function me(playerId: string): Promise<Me> {
  const res = await fetch(`${API_URL}/leaderboard`, { headers: { 'X-Player-Id': playerId } })
  const body = (await res.json()) as { me: Me }
  return body.me
}

async function publishAll(steps: ReturnType<typeof buildScenario>): Promise<void> {
  const connection = await connect(RABBITMQ_URL)
  const channel = await connection.createConfirmChannel()
  await assertTopology(channel)
  for (const step of steps) {
    channel.publish(EXCHANGE, step.type, Buffer.from(JSON.stringify(step.event)), {
      persistent: true,
    })
  }
  await channel.waitForConfirms()
  await connection.close()
}

// и через секунду проверяем ещё раз: итог не должен меняться
async function eventually(check: () => Promise<boolean>, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error('timed out waiting for the leaderboard')
    await sleep(200)
  }
  await sleep(1000)
  expect(await check()).toBe(true)
}

test('демо-сценарий: события разом и в любом порядке дают ожидаемый лидерборд', async () => {
  const run = randomUUID().slice(0, 8)
  const p = `${run}-`
  await publishAll(buildScenario(run, new Date(), p))

  await eventually(async () => {
    const [eve, anna, fred, gus] = await Promise.all(
      ['eve', 'anna', 'fred', 'gus'].map((name) => me(`${p}${name}`)),
    )
    return eve.points === 27 && anna.points === 27 && fred.points === 18 && gus.points === 10
  })

  const [eve, anna, fred, gus, bob, carl, dan] = await Promise.all(
    ['eve', 'anna', 'fred', 'gus', 'bob', 'carl', 'dan'].map((name) => me(`${p}${name}`)),
  )

  // Дубль Ани не удвоил очки, отмена последней ставки Феди списала ровно 9.
  expect(anna.points).toBe(27)
  expect(fred.points).toBe(18)
  // Очки за прибыль, а не за выплату: 1000 на коэффициент 1.01 дают 10, а не 1010.
  expect(gus.points).toBe(10)
  // Равные очки: Ева набрала раньше — она выше.
  expect(eve.position).not.toBeNull()
  expect(anna.position).not.toBeNull()
  expect(eve.position!).toBeLessThan(anna.position!)
  // Боря: выигрыш отменён. Карл: rollback раньше settled. Дэн: валюта XYZ → DLQ.
  for (const player of [bob, carl, dan]) {
    expect(player).toMatchObject({ position: null, points: 0 })
  }
}, 15_000)
