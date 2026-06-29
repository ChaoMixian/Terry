import type { NextFunction, Request, Response } from 'express'
import { AppError } from './errors.js'

export function asyncHandler<T extends (req: Request, res: Response, next: NextFunction) => Promise<unknown>>(fn: T) {
  return (req: Request, res: Response, next: NextFunction) => {
    void fn(req, res, next).catch(next)
  }
}

export function errorHandler(err: Error, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({ code: err.code, message: err.message, requestId: req.headers['x-request-id'] ?? null })
  }

  console.error(err)
  return res.status(500).json({ code: 'INTERNAL_ERROR', message: 'Internal server error' })
}
