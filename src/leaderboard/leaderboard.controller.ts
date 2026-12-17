import { Controller, Get, Headers } from '@nestjs/common'
import { Leaderboard, LeaderboardService } from './leaderboard.service'

@Controller('leaderboard')
export class LeaderboardController {
  constructor(private readonly leaderboard: LeaderboardService) {}

  @Get()
  get(@Headers('x-player-id') playerId?: string): Promise<Leaderboard> {
    return this.leaderboard.get(playerId?.trim() || undefined)
  }
}
