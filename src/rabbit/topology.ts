import type { Channel } from 'amqplib'

export const EXCHANGE = 'bets'
export const ROUTING_KEYS = {
  settled: 'bet.settled',
  rollback: 'bet.rollback',
} as const

export const QUEUE = 'tournament.bets'

export const DEAD_LETTER_EXCHANGE = 'bets.dlx'
export const DEAD_LETTER_QUEUE = 'tournament.bets.dlq'

// Вызывают и сервис, и продюсер: без очереди RabbitMQ выбросил бы ранние события
export async function assertTopology(ch: Channel): Promise<void> {
  await ch.assertExchange(EXCHANGE, 'topic', { durable: true })

  await ch.assertExchange(DEAD_LETTER_EXCHANGE, 'fanout', { durable: true })
  await ch.assertQueue(DEAD_LETTER_QUEUE, { durable: true })
  await ch.bindQueue(DEAD_LETTER_QUEUE, DEAD_LETTER_EXCHANGE, '')

  await ch.assertQueue(QUEUE, {
    durable: true,
    deadLetterExchange: DEAD_LETTER_EXCHANGE,
    // у quorum-очереди лимит 20 доставок, потом DLQ
    arguments: { 'x-queue-type': 'quorum' },
  })
  await ch.bindQueue(QUEUE, EXCHANGE, ROUTING_KEYS.settled)
  await ch.bindQueue(QUEUE, EXCHANGE, ROUTING_KEYS.rollback)
}
