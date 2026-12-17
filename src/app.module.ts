import { Module } from '@nestjs/common'
import { BetsModule } from './bets/bets.module'
import { DbModule } from './db/db.module'
import { HealthController } from './health.controller'
import { LeaderboardModule } from './leaderboard/leaderboard.module'
import { RabbitModule } from './rabbit/rabbit.module'

@Module({
  imports: [DbModule, RabbitModule, BetsModule, LeaderboardModule],
  controllers: [HealthController],
})
export class AppModule {}
