import type { NextFunction, Request, Response } from 'express'
import { verifyAdminToken } from './auth.js'
import { UnauthorizedError } from './errors.js'

export interface AuthedRequest extends Request {
  admin?: { username: string }
}

export function requireAdmin(req: AuthedRequest, _res: Response, next: NextFunction) {
  const header = req.headers.authorization
  const cookieToken = req.cookies?.terry_token
  const bearer = header?.startsWith('Bearer ') ? header.slice(7) : undefined
  const token = bearer ?? cookieToken

  if (!token) return next(new UnauthorizedError())

  req.admin = verifyAdminToken(token)
  next()
}
