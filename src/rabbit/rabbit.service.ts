import {
  BeforeApplicationShutdown,
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common'
import { Channel, ChannelModel, connect, ConsumeMessage, RecoveringChannelModel } from 'amqplib'
import { config } from '../config'
import { assertTopology } from './topology'

export type MessageHandler = (msg: ConsumeMessage, channel: Channel) => Promise<void>

// Консьюмеры регистрируются заранее, а подписываются в setup: при старте и после переподключения
@Injectable()
export class RabbitService implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger(RabbitService.name)
  private readonly consumers: Array<{ queue: string; handler: MessageHandler }> = []
  private connection?: RecoveringChannelModel

  consume(queue: string, handler: MessageHandler): void {
    this.consumers.push({ queue, handler })
  }

  async onApplicationBootstrap(): Promise<void> {
    this.connection = await connect(config.rabbitUrl, {
      recovery: {
        // при старте — 10 попыток, потом падаем; после старта переподключаемся без лимита
        initialMaxRetries: 10,
        setup: async (model: ChannelModel) => {
          const channel = await model.createChannel()
          channel.on('error', (err) => this.logger.error(`Channel error: ${err.message}`))
          await assertTopology(channel)
          await channel.prefetch(config.rabbitPrefetch)
          for (const { queue, handler } of this.consumers) {
            await channel.consume(queue, (msg) => {
              // ack/reject на закрытом канале бросает ошибку; сообщение и так вернётся в очередь
              if (msg) {
                handler(msg, channel).catch((err: unknown) =>
                  this.logger.error(`Handler failed: ${(err as Error).message}`),
                )
              }
            })
            this.logger.log(`Consuming ${queue}`)
          }
        },
      },
    })
    this.connection.on('error', (err) => this.logger.error(`Connection error: ${err.message}`))
    this.connection.on('disconnect', (err) => this.logger.warn(`Disconnected: ${err.message}`))
    this.connection.on('connect', () => this.logger.log('Connected'))
  }

  // Раньше БД: неподтверждённые сообщения вернутся в очередь
  async beforeApplicationShutdown(): Promise<void> {
    await this.connection?.close()
  }
}
