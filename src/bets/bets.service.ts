import { Inject, Injectable } from '@nestjs/common'
import { and, eq, gt, lte, max, sql } from 'drizzle-orm'
import { config } from '../config'
import { DB, type Db, type Tx } from '../db/db.module'
import { bets, playerScores } from '../db/schema'
import type { BetEvent } from './bet-event'
import { calculatePoints } from './points'

export type SettleOutcome =
  | 'settled' // ставка записана, очки начислены
  | 'ignored' // ставка уже есть: дубль или её уже отменили

export type RollbackOutcome =
  | 'rolled_back' // очки за ставку списаны
  | 'rolled_back_before_settle' // rollback пришёл раньше settled: settled будет проигнорирован
  | 'ignored' // ставка уже отменена: дубль rollback

// Одно событие — одна транзакция. Дубли и порядок решает первичный ключ bet_id (DECISIONS п. 6)
@Injectable()
export class BetsService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async settle(event: BetEvent): Promise<SettleOutcome> {
    const points = calculatePoints(event.stake, event.winAmount, event.currency, config.ratesToUsd)

    return this.db.transaction(async (tx) => {
      const inserted = await tx
        .insert(bets)
        .values({ ...event, status: 'settled', points })
        .onConflictDoNothing({ target: bets.betId })
        .returning({ betId: bets.betId })

      if (inserted.length === 0) return 'ignored'

      if (points > 0) {
        await tx
          .insert(playerScores)
          .values({ playerId: event.playerId, points, lastScoredAt: event.settledAt })
          .onConflictDoUpdate({
            target: playerScores.playerId,
            set: {
              points: sql`${playerScores.points} + excluded.points`,
              // события приходят не по порядку
              lastScoredAt: sql`greatest(${playerScores.lastScoredAt}, excluded.last_scored_at)`,
            },
          })
      }
      return 'settled'
    })
  }

  async rollback(event: BetEvent): Promise<RollbackOutcome> {
    return this.db.transaction(async (tx) => {
      // rollback раньше settled: заглушка, о которую споткнётся поздний settled
      const inserted = await tx
        .insert(bets)
        .values({ ...event, status: 'rolled_back', points: 0 })
        .onConflictDoNothing({ target: bets.betId })
        .returning({ betId: bets.betId })

      if (inserted.length > 0) return 'rolled_back_before_settle'

      const [bet] = await tx
        .update(bets)
        .set({ status: 'rolled_back', updatedAt: new Date() })
        .where(and(eq(bets.betId, event.betId), eq(bets.status, 'settled')))
        .returning({ playerId: bets.playerId, points: bets.points })

      if (!bet) return 'ignored'

      if (bet.points > 0) {
        await this.subtractPoints(tx, bet.playerId, bet.points)
      }
      return 'rolled_back'
    })
  }

  // last_scored_at откатывается к последней оставшейся ставке с очками
  private async subtractPoints(tx: Tx, playerId: string, points: number): Promise<void> {
    // Ждём параллельный settle этого игрока: иначе max() ниже не увидит его ставку (DECISIONS п. 7)
    await tx
      .select({ playerId: playerScores.playerId })
      .from(playerScores)
      .where(eq(playerScores.playerId, playerId))
      .for('update')

    const latestScoringBet = tx
      .select({ value: max(bets.settledAt) })
      .from(bets)
      .where(and(eq(bets.playerId, playerId), eq(bets.status, 'settled'), gt(bets.points, 0)))

    await tx
      .update(playerScores)
      .set({
        points: sql`${playerScores.points} - ${points}`,
        lastScoredAt: sql`coalesce((${latestScoringBet}), ${playerScores.lastScoredAt})`,
      })
      .where(eq(playerScores.playerId, playerId))

    await tx
      .delete(playerScores)
      .where(and(eq(playerScores.playerId, playerId), lte(playerScores.points, 0)))
  }
}
