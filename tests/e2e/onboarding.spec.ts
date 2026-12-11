import type { Page } from '@playwright/test'
import { emptyBackup } from '../../src/test/backupFixture.ts'
import { login, replace } from './data.ts'
import { e2eEnvironment } from './environment.ts'
import { day, expect, test } from './fixtures.ts'

const code = '731254'

async function signIn(page: Page, email: string, reopen = false) {
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByText('처음이라면 이메일 인증 후 가입할 수 있어요')).toBeVisible()
  await page.getByLabel('이메일', { exact: true }).fill(email)
  await page.getByRole('button', { name: '인증 코드 받기' }).click()
  await expect(page.getByRole('button', { name: /코드 다시 받기/ })).toBeDisabled()
  if (reopen) await page.reload()
  const input = page.getByLabel('인증 코드 6자리')
  await expect(input).toBeVisible()
  await input.fill(code)
  await page.getByRole('button', { name: '로그인', exact: true }).click()
}

test('메일 응답을 대체해 첫 아이·식단·둘째 등록과 로그아웃 후 기존 식단 복귀를 확인한다', async ({
  browser,
  data,
}, testInfo) => {
  const host = 'http://127.0.0.1:4173'
  const env = e2eEnvironment()
  const email = env.TEST_USER_A_EMAIL
  const authUrl = new URL('/auth/v1/', env.VITE_SUPABASE_URL).href
  await replace(data, emptyBackup(data.owner))
  const { viewport, isMobile, hasTouch } = testInfo.project.use
  const context = await browser.newContext({
    viewport,
    isMobile,
    hasTouch,
    reducedMotion: 'reduce',
    timezoneId: 'Asia/Seoul',
  })
  if (isMobile) {
    // 같은 Wi-Fi에서 HTTP로 열었을 때처럼 randomUUID가 없는 브라우저도 검증한다.
    await context.addInitScript(() =>
      Object.defineProperty(crypto, 'randomUUID', { value: undefined }),
    )
  }
  const errors: string[] = []
  const sessions: Awaited<ReturnType<typeof login>>[] = []
  // OTP 자체와 메일 수신은 실기기에서 검증한다. 데이터는 별도의 실제 테스트 계정 세션으로 읽고 쓴다.
  let requested = 0
  let verified = 0
  let siblingId: string | undefined
  let firstId: string | undefined
  try {
    await context.route(authUrl + 'otp', async (route) => {
      const body = route.request().postDataJSON()
      expect(body.email === email && body.create_user === true).toBe(true)
      requested += 1
      await route.fulfill({ json: {} })
    })
    await context.route(authUrl + 'verify', async (route) => {
      const body = route.request().postDataJSON()
      expect(body.email === email && body.token === code && body.type === 'email').toBe(true)
      const signedIn = await login()
      sessions.push(signedIn)
      verified += 1
      await route.fulfill({ json: signedIn.session })
    })
    const page = await context.newPage()
    page.on('pageerror', () => errors.push('브라우저 실행 오류'))
    await page.goto(host)
    await signIn(page, email, true)
    await expect(page).toHaveURL(/\/setup$/)
    await page.getByLabel('이름 또는 별명').fill('가입검증 첫째')
    await page.getByLabel('생년월일').fill('2026-01-08')
    await page.getByRole('button', { name: '시작하기' }).click()

    const first = page.getByRole('button', { name: '가입검증 첫째, 아이 선택' })
    await expect(first).toBeVisible()
    firstId = (await data.client.from('children').select('id').single().throwOnError()).data.id
    await page.getByRole('button', { name: '오늘 식단 기록하기' }).click()
    await page
      .getByRole('dialog', { name: '끼니 선택' })
      .getByRole('link', { name: '아침' })
      .click()
    const editor = page.getByRole('dialog', { name: '식단 기록', exact: true })
    await editor.getByLabel('메뉴 직접 입력 (선택)').fill('첫 아침 기록')
    await editor.getByRole('button', { name: '저장', exact: true }).click()
    await expect(page.getByText('첫 아침 기록')).toBeVisible()
    const entry = (
      await data.client
        .from('meal_entries')
        .select('id,child_id')
        .eq('date', day())
        .single()
        .throwOnError()
    ).data
    expect(entry.child_id === firstId).toBe(true)

    await first.click()
    await page.getByRole('button', { name: '아이 추가' }).click()
    const sibling = page.getByRole('dialog', { name: '아이 추가' })
    await sibling.getByLabel('이름 또는 별명').fill('가입검증 둘째')
    await sibling.getByLabel('생년월일').fill('2026-03-02')
    await sibling.getByRole('button', { name: '저장', exact: true }).click()
    const second = page.getByRole('button', { name: '가입검증 둘째, 아이 선택' })
    await expect(second).toBeVisible()
    siblingId = (
      await data.client.from('children').select('id').neq('id', firstId).single().throwOnError()
    ).data.id
    await expect(page.getByRole('button', { name: '오늘 식단 기록하기' })).toBeVisible()
    await second.click()
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /가입검증 첫째/ })
      .click()
    await expect(page.getByText('첫 아침 기록')).toBeVisible()

    await page.goto(host + '/settings')
    await page.getByRole('button', { name: '로그아웃', exact: true }).click()
    await expect(page).toHaveURL(/\/login$/)
    await page.goto(host + '/meals/week?record=' + entry.id)
    await signIn(page, email)
    const saved = page.getByRole('dialog', { name: '식단 수정', exact: true })
    await expect(saved.getByLabel('메뉴 직접 입력 (선택)', { exact: true })).toHaveValue(
      '첫 아침 기록',
    )
    expect(requested).toBe(2)
    expect(verified).toBe(2)
    await page.goto(host)
    await expect(first).toBeVisible()
    expect(errors).toEqual([])
    await page.goto(host + '/settings')
    await page.getByRole('button', { name: '로그아웃', exact: true }).click()
    await expect(page).toHaveURL(/\/login$/)
  } finally {
    await context.close()
    await Promise.all(sessions.map((result) => result.client.auth.signOut({ scope: 'local' })))
    // v3 백업 복원 전에 이 시나리오가 추가한 가명 형제 프로필만 정리한다.
    if (firstId && !siblingId) {
      const result = await data.client
        .from('children')
        .select('id')
        .neq('id', firstId)
        .eq('nickname', '가입검증 둘째')
        .maybeSingle()
        .throwOnError()
      siblingId = result.data?.id
    }
    if (siblingId) {
      await data.client.from('foods').delete().eq('child_id', siblingId).throwOnError()
      await data.client.from('children').delete().eq('id', siblingId).throwOnError()
    }
  }
})
