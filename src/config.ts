import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Сколько USD стоит 1 единица валюты. Ошибка в файле — сервис не стартует.
function loadRates(path: string): Map<string, string> {
  const raw: unknown = JSON.parse(readFileSync(path, 'utf8'))
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error(`${path}: expected an object like { "EUR": "1.08" }`)
  }
  const rates = new Map<string, string>()
  for (const [currency, rate] of Object.entries(raw)) {
    // строкой, мимо float
    if (typeof rate !== 'string' || !/^\d+(\.\d+)?$/.test(rate) || Number(rate) === 0) {
      throw new Error(`${path}: rate for ${currency} must be a positive decimal string`)
    }
    rates.set(currency, rate)
  }
  return rates
}

export const config = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://tour:tour@localhost:5432/tour',
  rabbitUrl: process.env.RABBITMQ_URL ?? 'amqp://tour:tour@localhost:5672',
  rabbitPrefetch: Number(process.env.RABBITMQ_PREFETCH ?? 10),
  ratesToUsd: loadRates(process.env.RATES_FILE ?? join(__dirname, '../config/rates.json')),
}
