import { prisma } from './shared/prisma.js'

async function main() {
  await prisma.userProfile.upsert({
    where: { key: 'profile.summary' },
    update: { value: '默认用户，偏好简洁摘要与快速检索' },
    create: { key: 'profile.summary', value: '默认用户，偏好简洁摘要与快速检索' }
  })
  console.log('seeded')
}

main().finally(async () => prisma.$disconnect())
