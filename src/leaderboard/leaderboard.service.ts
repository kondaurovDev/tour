import { Inject, Injectable } from '@nestjs/common'
import { and, asc, count, desc, eq, gt, lt, or } from 'drizzle-orm'
import { DB, type Db, type Tx } from '../db/db.module'
import { playerScores } from '../db/schema'

export const TOP_SIZE = 100

export interface LeaderboardEntry {
  position: number
  playerId: string
  points: number
}

export interface PlayerPosition {
  /** null — игрок без очков */
  position: number | null
  playerId: string
  points: number
}

export interface Leaderboard {
  top: LeaderboardEntry[]
  /** null — без X-Player-Id */
  me: PlayerPosition | null
}

// Порядок: points DESC, last_scored_at, player_id — как в индексе player_scores_rank_idx
@Injectable()
export class LeaderboardService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async get(playerId?: string): Promise<Leaderboard> {
    // один снимок на топ и позицию, чтобы они не разошлись
    return this.db.transaction(
      async (tx) => {
        const rows = await tx
          .select({ playerId: playerScores.playerId, points: playerScores.points })
          .from(playerScores)
          .orderBy(
            desc(playerScores.points),
            asc(playerScores.lastScoredAt),
            asc(playerScores.playerId),
          )
          .limit(TOP_SIZE)

        const top = rows.map((row, i) => ({ position: i + 1, ...row }))

        if (!playerId) return { top, me: null }
        const me = top.find((e) => e.playerId === playerId) ?? (await this.position(tx, playerId))
        return { top, me }
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    )
  }

  // 1 + число игроков выше
  private async position(tx: Tx, playerId: string): Promise<PlayerPosition> {
    const [player] = await tx.select().from(playerScores).where(eq(playerScores.playerId, playerId))

    if (!player) return { position: null, playerId, points: 0 }

    const [{ ahead }] = await tx
      .select({ ahead: count() })
      .from(playerScores)
      .where(
        or(
          gt(playerScores.points, player.points),
          and(
            eq(playerScores.points, player.points),
            lt(playerScores.lastScoredAt, player.lastScoredAt),
          ),
          and(
            eq(playerScores.points, player.points),
            eq(playerScores.lastScoredAt, player.lastScoredAt),
            lt(playerScores.playerId, player.playerId),
          ),
        ),
      )

    return { position: ahead + 1, playerId, points: player.points }
  }
}
