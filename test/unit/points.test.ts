import { describe, expect, test } from 'vitest'
import { InvalidEventError } from '../../src/bets/bet-event'
import { calculatePoints } from '../../src/bets/points'

const rates = new Map([
  ['USD', '1'],
  ['EUR', '1.08'],
  ['BRL', '0.18'],
  ['XTS', '0.29'],
])

describe('calculatePoints: floor((winAmount − stake) × курс)', () => {
  test('считает чистый выигрыш в USD по курсу', () => {
    // поставил 10 EUR, выплата 35 → прибыль 25 EUR × 1.08 = 27 USD
    expect(calculatePoints('10.00', '35.00', 'EUR', rates)).toBe(27)
    expect(calculatePoints('50.00', '150.00', 'BRL', rates)).toBe(18)
  })

  test('очки за прибыль, а не за выплату: крупная ставка на низкий коэффициент', () => {
    // 1000 USD на коэффициент 1.01: выплата 1010, прибыль 10
    expect(calculatePoints('1000.00', '1010.00', 'USD', rates)).toBe(10)
  })

  test('неполный доллар не даёт очка', () => {
    expect(calculatePoints('10.00', '37.99', 'USD', rates)).toBe(27)
    expect(calculatePoints('10.00', '10.99', 'USD', rates)).toBe(0)
  })

  test('проигрыш, возврат ставки и частичный cash-out — 0, не минус', () => {
    expect(calculatePoints('10.00', '0.00', 'USD', rates)).toBe(0)
    expect(calculatePoints('10.00', '10.00', 'USD', rates)).toBe(0)
    expect(calculatePoints('10.00', '6.50', 'USD', rates)).toBe(0)
  })

  test('считает точно, без ошибок float', () => {
    // В float (150 − 50) × 0.29 = 28.999999999999996, и floor дал бы 28.
    expect(calculatePoints('50', '150', 'XTS', rates)).toBe(29)
    // 8.20 − 1.20 = 6.999999999999999, и floor дал бы 6.
    expect(calculatePoints('1.20', '8.20', 'USD', rates)).toBe(7)
  })

  test('нереально большая сумма — InvalidEventError, а не бесконечные повторы', () => {
    expect(() => calculatePoints('1', '100000000000000000000', 'USD', rates)).toThrow(
      InvalidEventError,
    )
  })

  test('неизвестная валюта — InvalidEventError (уйдёт в DLQ)', () => {
    expect(() => calculatePoints('10', '20', 'XYZ', rates)).toThrow(InvalidEventError)
  })
})
