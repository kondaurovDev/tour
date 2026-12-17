import { Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { Channel, ConsumeMessage } from 'amqplib'
import { setTimeout } from 'node:timers/promises'
import { RabbitService } from '../rabbit/rabbit.service'
import { QUEUE, ROUTING_KEYS } from '../rabbit/topology'
import { InvalidEventError, parseBetEvent, parseEventType } from './bet-event'
import { BetsService } from './bets.service'

// 20 доставок × 5 с: сбой БД до ~1,5 минуты переживаем без DLQ (DECISIONS п. 8)
const RETRY_DELAY_MS = 5_000

// ack после коммита; битое сообщение → DLQ, остальное — повтор (DECISIONS п. 7–8)
@Injectable()
export class BetsConsumer implements OnModuleInit {
  private readonly logger = new Logger(BetsConsumer.name)

  constructor(
    private readonly rabbit: RabbitService,
    private readonly bets: BetsService,
  ) {}

  onModuleInit(): void {
    this.rabbit.consume(QUEUE, (msg, channel) => this.onMessage(msg, channel))
  }

  private async onMessage(msg: ConsumeMessage, channel: Channel): Promise<void> {
    try {
      const type = parseEventType(msg.fields.routingKey)
      const event = parseBetEvent(msg.content)

      const outcome =
        type === ROUTING_KEYS.settled
          ? await this.bets.settle(event)
          : await this.bets.rollback(event)

      this.logger.log(`${type} ${event.betId} player=${event.playerId}: ${outcome}`)
      channel.ack(msg)
    } catch (err) {
      const invalid = err instanceof InvalidEventError
      this.logger.error(
        `${invalid ? 'Rejected' : 'Failed'} ${msg.fields.routingKey}: ${(err as Error).message}`,
      )
      // Повтор не сразу: иначе при сбое БД 20 попыток сгорят за секунду и события уйдут в DLQ
      if (!invalid) await setTimeout(RETRY_DELAY_MS)
      // reject, а не nack: с RabbitMQ 4.3 nack не приближает сообщение к лимиту доставок
      channel.reject(msg, !invalid)
    }
  }
}
