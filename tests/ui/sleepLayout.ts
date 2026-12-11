import assert from 'node:assert/strict'
import type { Page } from '@playwright/test'
import { fixtureChild, prepareFixturePage } from './fixture.ts'

/** 실제 폼·라우트를 사용하고 인증·DB 응답만 가명 데이터로 대체한다. */
export async function prepareSleepPage(page: Page) {
  await prepareFixturePage(page, '/sleep/new?date=2026-11-15', {
    '/rest/v1/children': [fixtureChild],
    '/rest/v1/sleep_logs': [],
  })
  await page.getByLabel('잠든 시간', { exact: true }).waitFor()
  await page.evaluate(() => document.fonts.ready)
}

/** 페이지 너비뿐 아니라 카드 안 입력칸의 겹침·글자 잘림도 검사한다. */
export async function assertSleepLayout(page: Page, inSheet = false) {
  const errors = await page.evaluate((inSheet) => {
    const errors: string[] = []
    const viewport = document.documentElement.clientWidth
    if (document.documentElement.scrollWidth > viewport + 1) errors.push('페이지 가로 넘침')
    const selector = inSheet
      ? '[data-slot="sheet-content"] input[type="time"]'
      : 'input[type="time"]'
    const inputs = [...document.querySelectorAll<HTMLInputElement>(selector)]
    if (inputs.length < 2) errors.push('밤잠 입력칸 누락')
    const boxes = inputs.map((input) => input.getBoundingClientRect())
    for (let i = 0; i < inputs.length; i++) {
      const box = boxes[i]
      const container = inputs[i].parentElement!
      const parent = container.getBoundingClientRect()
      if (box.width < 44 || box.height < 44) errors.push(`시간 입력 ${i}: 터치 영역 부족`)
      if (box.left < -1 || box.right > viewport + 1) errors.push(`시간 입력 ${i}: 화면 밖 넘침`)
      if (box.left < parent.left - 1 || box.right > parent.right + 1)
        errors.push(`시간 입력 ${i}: 부모 밖 넘침`)
      const text = container.querySelector('span')
      if (!text || text.textContent !== (inputs[i].value || '시간 선택'))
        errors.push(`시간 입력 ${i}: 표시값 불일치`)
      if (text && text.scrollWidth > text.clientWidth + 1) errors.push(`시간 입력 ${i}: 글자 잘림`)
      for (let j = i + 1; j < boxes.length; j++) {
        const other = boxes[j]
        if (
          Math.min(box.right, other.right) - Math.max(box.left, other.left) > 1 &&
          Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top) > 1
        )
          errors.push(`시간 입력 ${i}·${j}: 겹침`)
      }
    }
    return errors
  }, inSheet)
  assert.deepEqual(errors, [])
}

export async function exerciseSleepLayout(page: Page) {
  await prepareSleepPage(page)
  await assertSleepLayout(page)
  const bed = page.getByLabel('잠든 시간', { exact: true })
  const wake = page.getByLabel('일어난 시간', { exact: true })
  await bed.fill('21:30')
  await wake.fill('07:00')
  await assertSleepLayout(page)
  await page.getByRole('button', { name: '낮잠 추가' }).click()
  await assertSleepLayout(page)
  await page.getByLabel('낮잠 1 시작', { exact: true }).fill('14:00')
  await page.getByLabel('낮잠 1 끝', { exact: true }).fill('13:00')
  await page.getByRole('button', { name: '저장', exact: true }).click()
  await page.getByText(/끝 시간이 시작/).waitFor()
  await assertSleepLayout(page)
  await page.getByLabel('낮잠 1 끝', { exact: true }).fill('15:00')
  await page.getByRole('region', { name: '총 수면 시간' }).getByText('총 10시간 30분').waitFor()
  await assertSleepLayout(page)
  await wake.focus()
  assert.equal(await wake.evaluate((element) => element === document.activeElement), true)
  await bed.fill('')
  await assertSleepLayout(page)
  await page.getByRole('button', { name: '낮잠 1 삭제', exact: true }).click()
  await assertSleepLayout(page)
}

export async function exerciseSleepDefaultsLayout(page: Page) {
  await prepareFixturePage(page, '/settings/sleep-defaults', {
    '/rest/v1/children': [fixtureChild],
    '/rest/v1/sleep_logs': [],
  })
  await page.getByLabel('잠든 시간', { exact: true }).fill('22:30')
  await page.getByLabel('일어난 시간', { exact: true }).fill('08:00')
  await page.getByLabel('시작 시간', { exact: true }).fill('13:00')
  await page.getByLabel('종료 시간', { exact: true }).fill('14:30')
  await page.evaluate(() => document.fonts.ready)
  await assertSleepLayout(page)
  await page.getByRole('button', { name: '기본 시간 저장', exact: true }).click()
  await page.getByText('저장했어요', { exact: true }).waitFor()

  await page.goto('/sleep/new?date=2026-11-15')
  const memo = page.getByLabel('메모', { exact: true })
  await memo.fill('작성 중인 메모')
  await page.getByRole('button', { name: '기본 시간 설정', exact: true }).click()
  const settings = page.getByRole('dialog', { name: '수면 기본 시간 설정', exact: true })
  const wake = settings.getByLabel('일어난 시간', { exact: true })
  assert.equal(await wake.inputValue(), '08:00')
  await wake.fill('07:30')
  await assertSleepLayout(page, true)
  await settings.getByRole('button', { name: '기본 시간 저장', exact: true }).click()
  await settings.waitFor({ state: 'hidden' })
  assert.equal(await memo.inputValue(), '작성 중인 메모')
  assert.equal(await page.getByLabel('일어난 시간', { exact: true }).inputValue(), '')

  for (const label of ['밤잠', '낮잠']) {
    const button = page.getByRole('button', { name: `${label} 기본시간 적용` })
    await button.waitFor()
    const buttonBox = await button.boundingBox()
    const badgeBox = await button.getByText('기본시간 적용', { exact: true }).boundingBox()
    assert.ok(buttonBox && buttonBox.height >= 44 && buttonBox.width >= 44, '터치 영역 부족')
    assert.equal(badgeBox?.height, 24, '태그 높이와 다름')
    await button.click()
  }
  await page.getByRole('region', { name: '총 수면 시간' }).getByText('총 10시간 30분').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await assertSleepLayout(page)
}
