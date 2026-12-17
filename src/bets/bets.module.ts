import { Module } from '@nestjs/common'
import { BetsConsumer } from './bets.consumer'
import { BetsService } from './bets.service'

@Module({
  providers: [BetsService, BetsConsumer],
})
export class BetsModule {}
