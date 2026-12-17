import { describe, expect, test } from 'vitest'
import { InvalidEventError, parseBetEvent, parseEventType } from '../../src/bets/bet-event'

const valid = {
  betId: 'b1',
  playerId: 'anna',
  currency: 'EUR',
  stake: '10.00',
  winAmount: '25.00',
  settledAt: '2026-12-16T10:00:00Z',
}

const parse = (body: unknown) => parseBetEvent(Buffer.from(JSON.stringify(body)))

describe('parseBetEvent', () => {
  test('принимает событие по схеме', () => {
    expect(parse(valid)).toEqual({ ...valid, settledAt: new Date(valid.settledAt) })
  })

  test.each(['2026-12-16T10:00:00.123Z', '2026-12-16T14:00:00+04:00'])(
    'принимает дату %s',
    (date) => {
      expect(parse({ ...valid, settledAt: date }).settledAt).toEqual(new Date(date))
    },
  )

  test('суммы можно прислать числом — храним строкой', () => {
    const event = parse({ ...valid, stake: 10, winAmount: 25.5 })
    expect(event.stake).toBe('10')
    expect(event.winAmount).toBe('25.5')
  })

  test.each([
    ['нет поля', { ...valid, playerId: undefined }],
    ['пустая строка', { ...valid, betId: '  ' }],
    ['отрицательная сумма', { ...valid, stake: '-5' }],
    ['сумма не число', { ...valid, winAmount: 'много' }],
    ['дата не дата', { ...valid, settledAt: 'вчера' }],
    ['дата не ISO: new Date("1") — это 2001 год', { ...valid, settledAt: '1' }],
    ['дата без часового пояса', { ...valid, settledAt: '2026-12-16T10:00:00' }],
    ['несуществующий месяц', { ...valid, settledAt: '2026-13-16T10:00:00Z' }],
  ])('отклоняет: %s', (_, body) => {
    expect(() => parse(body)).toThrow(InvalidEventError)
  })

  test('отклоняет не-JSON', () => {
    expect(() => parseBetEvent(Buffer.from('{oops'))).toThrow(InvalidEventError)
  })
})

describe('parseEventType', () => {
  test('знает bet.settled и bet.rollback', () => {
    expect(parseEventType('bet.settled')).toBe('bet.settled')
    expect(parseEventType('bet.rollback')).toBe('bet.rollback')
  })

  test('другой routing key — InvalidEventError', () => {
    expect(() => parseEventType('bet.placed')).toThrow(InvalidEventError)
  })
})
