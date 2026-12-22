import { lock, login, recoveryPending, restore } from './data.ts'

const unlock = await lock()
try {
  for (const account of ['A', 'B'] as const) {
    if (!(await recoveryPending(account))) continue
    try {
      const data = await login(account)
      try {
        await restore(data)
        process.stdout.write(`테스트 계정 ${account}의 기존 기록·사진 복구를 확인했습니다.\n`)
      } finally {
        await data.client.auth.signOut({ scope: 'local' })
      }
    } catch {
      process.stderr.write(`테스트 계정 ${account} 복구 실패. 복구 파일을 보관합니다.\n`)
      process.exitCode = 1
    }
  }
} finally {
  await unlock()
}
