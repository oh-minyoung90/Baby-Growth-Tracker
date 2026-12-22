import { spawn } from 'node:child_process'
import { emptyBackup } from '../../src/test/backupFixture.ts'
import { lock, login, preserve, recoveryPending, replace, restore, type Data } from '../e2e/data.ts'

/** 두 테스트 계정의 기존 상태를 보관한 뒤 기존 통합 테스트를 실행한다. */
const unlock = await lock()
const accounts: Data[] = []
const preserved: Data[] = []
try {
  if ((await recoveryPending('A')) || (await recoveryPending('B')))
    throw new Error('이전 복구 파일이 남아 있습니다. npm run test:e2e:recover를 실행하세요.')
  for (const account of ['A', 'B'] as const) accounts.push(await login(account))
  if (accounts[0].owner === accounts[1].owner)
    throw new Error('서로 다른 dev 테스트 전용 계정 A·B가 필요합니다.')
  for (const account of accounts) {
    await preserve(account)
    preserved.push(account)
  }
  for (const account of accounts) {
    const empty = emptyBackup(account.owner)
    await replace(account, {
      ...empty,
      schema_version: 4,
      data: {
        ...empty.data,
        body_measures: [],
        milestones: [],
        sleep_logs: [],
        foods: [],
        meal_entries: [],
      },
    })
  }
  process.stdout.write('dev 테스트 계정 A·B 기록과 사진 보관 완료\n')
  process.exitCode = await new Promise<number>((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        'node_modules/vitest/vitest.mjs',
        'run',
        '--config',
        'vitest.integration.config.ts',
        ...process.argv.slice(2),
      ],
      { stdio: 'inherit' },
    )
    child.once('error', reject)
    child.once('exit', (code) => resolve(code ?? 1))
  })
} finally {
  try {
    for (const account of preserved) {
      try {
        await restore(account)
        process.stdout.write(`테스트 계정 ${account.account} 원래 기록·사진 복구 확인\n`)
      } catch {
        process.stderr.write(`테스트 계정 ${account.account} 복구 실패. 복구 파일을 보관합니다.\n`)
        process.exitCode = 1
      }
    }
  } finally {
    try {
      for (const account of accounts) await account.client.auth.signOut({ scope: 'local' })
    } finally {
      await unlock()
    }
  }
}
