import Decimal from 'decimal.js'
import { InvalidEventError } from './bet-event'

// За прибыль, а не за выплату (DECISIONS п. 1)
export function calculatePoints(
  stake: string,
  winAmount: string,
  currency: string,
  ratesToUsd: ReadonlyMap<string, string>,
): number {
  const rate = ratesToUsd.get(currency)
  if (rate === undefined) {
    throw new InvalidEventError(`Unknown currency "${currency}"`)
  }
  const netWin = Decimal.max(0, new Decimal(winAmount).minus(stake))
  const points = netWin.times(rate).floor().toNumber()
  // Не влезет в number или bigint: повтор не поможет
  if (!Number.isSafeInteger(points)) {
    throw new InvalidEventError(`Win amount is too large: ${winAmount} ${currency}`)
  }
  return points
}
