import jwt from 'jsonwebtoken'
import { env } from './config.js'
import { UnauthorizedError } from './errors.js'

export interface AdminJwtPayload {
  username: string
}

export function signAdminToken(payload: AdminJwtPayload) {
  return jwt.sign(payload, env.JWT_SECRET, { expiresIn: '7d' })
}

export function verifyAdminToken(token?: string): AdminJwtPayload {
  if (!token) throw new UnauthorizedError()
  return jwt.verify(token, env.JWT_SECRET) as AdminJwtPayload
}
