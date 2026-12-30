// Readers for what the store or a message holds, which may be anything.

export const asRecord = (raw: unknown): Record<string, unknown> =>
  typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}

export const countOf = (raw: unknown) => (typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0)
export const textOf = (raw: unknown) => (typeof raw === 'string' ? raw : '')
export const listOf = (raw: unknown): unknown[] => (Array.isArray(raw) ? raw : [])
