import type { Page } from '@playwright/test'
import { login } from './data.ts'
import { e2eEnvironment } from './environment.ts'
import { expect, test } from './fixtures.ts'

const nameA = '가족 A 검증 아기'
const taskA = '가족 A 검증 준비 항목'
const taskB = '가족 B 검증 준비 항목'
const code = '731254'

async function detectOldFamily(page: Page, photo: string) {
  return page.evaluateHandle(
    ({ nameA, taskA, photo }) => {
      let exposed = false
      const inspect = () => {
        const text = document.body.textContent ?? ''
        exposed ||=
          text.includes(nameA) ||
          text.includes(taskA) ||
          Array.from(document.images).some((image) => image.getAttribute('src') === photo)
      }
      const observer = new MutationObserver(inspect)
      observer.observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
        characterData: true,
      })
      inspect()
      return () => {
        inspect()
        observer.disconnect()
        return exposed
      }
    },
    { nameA, taskA, photo },
  )
}

test('같은 기기에서 A에서 B로 로그인하면 열린 두 탭에 이전 가족 정보가 표시되지 않는다', async ({
  browser,
  data,
}, testInfo) => {
  const env = e2eEnvironment()
  const host = 'http://127.0.0.1:4173'
  const authUrl = new URL('/auth/v1/', env.VITE_SUPABASE_URL).href
  const { viewport, isMobile, hasTouch } = testInfo.project.use
  const b = await login('B')
  // This test must never write B's fixtures to A, even if both credentials were set to A.
  expect(b.owner === data.owner).toBe(false)
  const a = await login()
  const context = await browser.newContext({
    viewport,
    isMobile,
    hasTouch,
    reducedMotion: 'reduce',
  })
  const taskId = crypto.randomUUID()
  let temporaryChild: string | undefined
  try {
    const home = await context.newPage()
    const preparation = await context.newPage()
    const photo = await home.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 24
      const brush = canvas.getContext('2d')!
      brush.fillStyle = '#6546c9'
      brush.fillRect(0, 0, 24, 24)
      return canvas.toDataURL('image/jpeg')
    })
    await a.client
      .from('children')
      .update({ nickname: nameA, profile_photo: photo })
      .eq('owner_id', a.owner)
      .throwOnError()
    await a.client.from('preparation_tasks').insert({ name: taskA }).throwOnError()
    const child = (
      await b.client.from('children').select('id').limit(1).maybeSingle().throwOnError()
    ).data
    if (!child) {
      temporaryChild = crypto.randomUUID()
      await b.client
        .from('children')
        .insert({ id: temporaryChild, nickname: '가족 B 검증 아기', birth_date: '2026-01-08' })
        .throwOnError()
    }
    await b.client.from('preparation_tasks').insert({ id: taskId, name: taskB }).throwOnError()

    const signIn = async (email: string) => {
      await home.getByLabel('이메일', { exact: true }).fill(email)
      await home.getByRole('button', { name: '인증 코드 받기' }).click()
      await home.getByLabel('인증 코드 6자리').fill(code)
      await home.getByRole('button', { name: '로그인', exact: true }).click()
    }
    await context.route(authUrl + 'otp', (route) => route.fulfill({ json: {} }))
    let session = a.session
    await context.route(authUrl + 'verify', (route) => route.fulfill({ json: session }))
    await home.goto(host)
    await signIn(env.TEST_USER_A_EMAIL)
    await expect(home.getByRole('button', { name: nameA + ', 아이 선택' })).toBeVisible()
    await expect(home.getByRole('img', { name: '아이 프로필 사진' })).toBeVisible()
    await preparation.goto(host + '/preparation')
    await expect(preparation.getByText(taskA, { exact: true })).toBeVisible()
    await home.goto(host + '/settings')
    await home.getByRole('button', { name: '로그아웃', exact: true }).click()
    await expect(home).toHaveURL(/\/login$/)
    await expect(preparation).toHaveURL(/\/login$/)

    const watchHome = await detectOldFamily(home, photo)
    const watchPrep = await detectOldFamily(preparation, photo)
    session = b.session
    await signIn(env.TEST_USER_B_EMAIL)
    await expect(home.getByRole('link', { name: /아이 정보 수정/ })).toBeVisible()
    await home.getByRole('link', { name: '홈', exact: true }).click()
    await expect(home.getByRole('button', { name: /, 아이 선택$/ })).toBeVisible()
    await expect(preparation.getByText(taskB, { exact: true })).toBeVisible()
    expect(await watchHome.evaluate((observed) => observed())).toBe(false)
    expect(await watchPrep.evaluate((observed) => observed())).toBe(false)
    expect(
      (await b.client.from('preparation_tasks').select('id').eq('name', taskA).throwOnError()).data,
    ).toHaveLength(0)
  } finally {
    await context.close()
    await b.client.from('preparation_tasks').delete().eq('id', taskId).throwOnError()
    if (temporaryChild) {
      await b.client
        .rpc('delete_child_records', {
          expected_owner_id: b.owner,
          target_child_id: temporaryChild,
        })
        .throwOnError()
    }
    await a.client.auth.signOut({ scope: 'local' })
    await b.client.auth.signOut({ scope: 'local' })
  }
})
