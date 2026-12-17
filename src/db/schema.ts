import { bigint, index, numeric, pgEnum, pgTable, text, timestamp } from 'drizzle-orm/pg-core'

// rolled_back — в том числе ставка, чей rollback пришёл раньше settled
export const betStatus = pgEnum('bet_status', ['settled', 'rolled_back'])

// Одна строка на ставку: первичный ключ отсекает повторы (DECISIONS п. 6)
export const bets = pgTable(
  'bets',
  {
    betId: text('bet_id').primaryKey(),
    playerId: text('player_id').notNull(),
    currency: text('currency').notNull(),
    // numeric приходит в JS строкой — без потери точности
    stake: numeric('stake').notNull(),
    winAmount: numeric('win_amount').notNull(),
    settledAt: timestamp('settled_at', { withTimezone: true }).notNull(),
    status: betStatus('status').notNull(),
    // rollback вычитает ровно это число, а не пересчитывает (DECISIONS п. 3)
    points: bigint('points', { mode: 'number' }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // для пересчёта last_scored_at после rollback
    index('bets_player_id_idx').on(t.playerId),
  ],
)

// Сумма bets.points по settled-ставкам игрока, только > 0 (DECISIONS п. 9)
export const playerScores = pgTable(
  'player_scores',
  {
    playerId: text('player_id').primaryKey(),
    points: bigint('points', { mode: 'number' }).notNull(),
    // settledAt последней ставки с очками: кто раньше набрал, тот выше (DECISIONS п. 4)
    lastScoredAt: timestamp('last_scored_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    // Порядок лидерборда — менять вместе с leaderboard.service.ts
    index('player_scores_rank_idx').on(t.points.desc(), t.lastScoredAt, t.playerId),
  ],
)
