import { config as loadEnv } from 'dotenv'
import { z } from 'zod'

loadEnv({ path: process.env.NODE_ENV === 'test' ? '.env.test' : '.env' })

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().default(3001),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(8),
  ADMIN_USERNAME: z.string().min(1),
  ADMIN_PASSWORD: z.string().min(6),
  OPENAI_BASE_URL: z.string().url().default('https://api.openai.com/v1'),
  OPENAI_API_KEY: z.string().optional().default(''),
  OPENAI_MODEL: z.string().default('gpt-4.1-mini'),
  EMBEDDING_MODEL: z.string().default('text-embedding-3-small'),
  WECHATBOT_STORAGE_DIR: z.string().default('/data/wechatbot'),
  ASSET_STORAGE_DIR: z.string().default('/data/uploads'),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  LIBRARY_STORAGE_DIR: z.string().default('/data/library')
})

export const env = schema.parse(process.env)
