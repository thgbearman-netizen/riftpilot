import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify'
import { ZodError } from 'zod'

export class AppError extends Error {
  readonly statusCode: number
  readonly code: string
  readonly details?: unknown
  readonly expose: boolean

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message)
    this.name = 'AppError'
    this.statusCode = statusCode
    this.code = code
    this.details = details
    this.expose = statusCode < 500
  }
}

export const badRequest = (message: string, details?: unknown) => new AppError(400, 'bad_request', message, details)
export const unauthorized = (message = 'Authentication required.', code = 'unauthorized') => new AppError(401, code, message)
export const forbidden = (message = 'You do not have permission to do that.', code = 'forbidden') => new AppError(403, code, message)
export const notFound = (message = 'Not found.', code = 'not_found') => new AppError(404, code, message)
export const conflict = (message: string, code = 'conflict') => new AppError(409, code, message)
export const tooManyRequests = (message = 'Too many requests.', retryAfter?: number) => new AppError(429, 'rate_limited', message, retryAfter ? { retryAfter } : undefined)
export const serviceUnavailable = (message = 'Service temporarily unavailable.', code = 'service_unavailable') => new AppError(503, code, message)

export function registerErrorHandler(app: {
  setErrorHandler: (
    handler: (error: FastifyError | Error, request: FastifyRequest, reply: FastifyReply) => void,
  ) => void
}): void {
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      const headers = error.details && typeof error.details === 'object' && 'retryAfter' in error.details
        ? { 'retry-after': String((error.details as { retryAfter: number }).retryAfter) }
        : undefined
      void reply.status(error.statusCode).headers(headers ?? {}).send({
        error: error.message,
        code: error.code,
        ...(error.details !== undefined && error.statusCode < 500 ? { details: error.details } : {}),
      })
      return
    }
    if (error instanceof ZodError) {
      void reply.status(400).send({
        error: 'Validation failed.',
        code: 'validation_error',
        details: error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
          code: issue.code,
        })),
      })
      return
    }
    const statusCode = 'statusCode' in error && typeof error.statusCode === 'number' ? error.statusCode : 500
    if (statusCode >= 500) request.log.error({ err: error }, 'request failed')
    void reply.status(statusCode >= 400 && statusCode < 600 ? statusCode : 500).send({
      error: statusCode >= 500 ? 'Internal server error.' : error.message,
      code: statusCode >= 500 ? 'internal_error' : 'request_error',
    })
  })
}
