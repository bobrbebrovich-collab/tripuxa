export type ErrorCode =
  | 'validation' | 'unauthorized' | 'forbidden' | 'not_found' | 'conflict' | 'rate_limited'
  | 'upstream' | 'not_configured' | 'ai_limit' | 'bad_credentials' | 'email_taken' | 'internal'
  | 'card_frozen' | 'low_balance' | 'card_limit'

const STATUS: Record<ErrorCode, number> = {
  validation: 400, unauthorized: 401, bad_credentials: 401, forbidden: 403, not_found: 404, conflict: 409, email_taken: 409, card_frozen: 409, low_balance: 409, card_limit: 409,
  rate_limited: 429, ai_limit: 429, upstream: 502, not_configured: 503, internal: 500,
}

export class AppError extends Error {
  code: ErrorCode
  status: number
  constructor(code: ErrorCode, message: string = code) {
    super(message)
    this.code = code
    this.status = STATUS[code]
  }
}
