// По событию на каждый особый случай. Итог: eve 27, anna 27, fred 18, gus 10.
export interface ScenarioStep {
  type: 'bet.settled' | 'bet.rollback'
  event: {
    betId: string
    playerId: string
    currency: string
    stake: string
    winAmount: string
    settledAt: string
  }
  note: string
}

// run — префикс betId, чтобы повторный запуск не был дублем; playerPrefix — для e2e
export function buildScenario(run: string, base: Date, playerPrefix = ''): ScenarioStep[] {
  const at = (minutes: number) => new Date(base.getTime() + minutes * 60_000).toISOString()
  const bet = (
    id: string,
    player: string,
    currency: string,
    stake: string,
    winAmount: string,
    minutes: number,
  ) => ({
    betId: `${run}-${id}`,
    playerId: `${playerPrefix}${player}`,
    currency,
    stake,
    winAmount,
    settledAt: at(minutes),
  })

  const b1 = bet('b1', 'anna', 'EUR', '10.00', '35.00', 10)
  const b2 = bet('b2', 'bob', 'USD', '5.00', '0.00', 11)
  const b3 = bet('b3', 'bob', 'USD', '20.00', '50.00', 12)
  const b4 = bet('b4', 'carl', 'GBP', '10.00', '50.00', 13)
  const b5 = bet('b5', 'dan', 'XYZ', '10.00', '50.00', 14)
  const b6 = bet('b6', 'eve', 'USD', '10.00', '37.99', 5)
  const b7 = bet('b7', 'fred', 'BRL', '50.00', '150.00', 20)
  const b8 = bet('b8', 'fred', 'BRL', '50.00', '100.00', 30)
  const b9 = bet('b9', 'gus', 'USD', '1000.00', '1010.00', 40)

  return [
    step('bet.settled', b1, 'Аня: ставка 10 EUR, выплата 35 → прибыль 25 × 1.08 = 27 → +27'),
    step('bet.settled', b2, 'Боря проиграл (выплата 0) → 0 очков, в рейтинг не попадает'),
    step('bet.settled', b3, 'Боря: ставка 20, выплата 50 USD → прибыль 30 → +30'),
    step('bet.settled', b1, 'Повтор события Ани → ignored, очки не удваиваются'),
    step('bet.rollback', b3, 'Отмена ставки Бори → −30, Боря выбывает из рейтинга'),
    step('bet.rollback', b4, 'Карл: rollback пришёл раньше settled → ставка сразу отменена'),
    step('bet.settled', b4, 'Карл: опоздавший settled → ignored, очков нет'),
    step('bet.settled', b5, 'Дэн: валюта XYZ не в конфиге → Rejected, сообщение в DLQ'),
    step('bet.settled', b6, 'Ева: прибыль 27.99 USD → +27 (floor), набрала раньше Ани'),
    step('bet.settled', b7, 'Федя: прибыль 100 BRL × 0.18 = 18 USD → +18'),
    step('bet.settled', b8, 'Федя: прибыль 50 BRL × 0.18 = 9 USD → +9, итого 27'),
    step('bet.rollback', b8, 'Отмена последней ставки Феди → 18, время «набрал» откатывается'),
    step('bet.rollback', b8, 'Повтор отмены → ignored'),
    step('bet.settled', b9, 'Гоша: 1000 USD на коэффициент 1.01, выплата 1010 → прибыль 10 → +10'),
  ]
}

function step(
  type: ScenarioStep['type'],
  event: ScenarioStep['event'],
  note: string,
): ScenarioStep {
  return { type, event, note }
}
