import bcrypt from 'bcryptjs'
import { env } from '../shared/config.js'
import { UnauthorizedError } from '../shared/errors.js'
import { signAdminToken } from '../shared/auth.js'

let cachedHash: string | null = null

async function getPasswordHash() {
  if (!cachedHash) cachedHash = await bcrypt.hash(env.ADMIN_PASSWORD, 10)
  return cachedHash
}

export async function loginAdmin(username: string, password: string) {
  if (username !== env.ADMIN_USERNAME) throw new UnauthorizedError('账号或密码错误')
  const ok = await bcrypt.compare(password, await getPasswordHash())
  if (!ok) throw new UnauthorizedError('账号或密码错误')
  return { token: signAdminToken({ username }) }
}
