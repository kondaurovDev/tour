import { ROUTING_KEYS } from '../rabbit/topology'

export type BetEventType = (typeof ROUTING_KEYS)[keyof typeof ROUTING_KEYS]

// Суммы — строки, мимо float
export interface BetEvent {
  betId: string
  playerId: string
  currency: string
  stake: string
  winAmount: string
  settledAt: Date
}

// Повтор не поможет → DLQ
export class InvalidEventError extends Error {}

export function parseEventType(routingKey: string): BetEventType {
  if (routingKey === ROUTING_KEYS.settled || routingKey === ROUTING_KEYS.rollback) {
    return routingKey
  }
  throw new InvalidEventError(`Unknown routing key "${routingKey}"`)
}

export function parseBetEvent(content: Buffer): BetEvent {
  let raw: unknown
  try {
    raw = JSON.parse(content.toString('utf8'))
  } catch {
    throw new InvalidEventError('Body is not valid JSON')
  }
  if (typeof raw !== 'object' || raw === null) {
    throw new InvalidEventError('Body is not a JSON object')
  }
  const body = raw as Record<string, unknown>

  return {
    betId: requireString(body, 'betId'),
    playerId: requireString(body, 'playerId'),
    currency: requireString(body, 'currency'),
    stake: requireAmount(body, 'stake'),
    winAmount: requireAmount(body, 'winAmount'),
    settledAt: requireDate(body, 'settledAt'),
  }
}

function requireString(body: Record<string, unknown>, field: string): string {
  const value = body[field]
  if (typeof value !== 'string' || value.trim() === '') {
    throw new InvalidEventError(`"${field}" must be a non-empty string`)
  }
  return value
}

// Принимаем и строку "25.50", и число 25.5
const AMOUNT = /^\d+(\.\d+)?$/

function requireAmount(body: Record<string, unknown>, field: string): string {
  const value = body[field]
  const text = typeof value === 'number' ? String(value) : value
  if (typeof text !== 'string' || !AMOUNT.test(text)) {
    throw new InvalidEventError(`"${field}" must be a non-negative decimal number`)
  }
  return text
}

// new Date() принимает и "1" (2001 год), поэтому формат проверяем сами; часовой пояс обязателен
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/

function requireDate(body: Record<string, unknown>, field: string): Date {
  const value = body[field]
  const date = typeof value === 'string' && ISO_DATE.test(value) ? new Date(value) : undefined
  if (!date || Number.isNaN(date.getTime())) {
    throw new InvalidEventError(`"${field}" must be an ISO 8601 date with a time zone`)
  }
  return date
}
