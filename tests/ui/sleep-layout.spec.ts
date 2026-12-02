import { test } from '@playwright/test'
import { exerciseSleepDefaultsLayout, exerciseSleepLayout } from './sleepLayout.ts'

for (const width of [320, 375, 393, 430, 768, 1440]) {
  test.describe(`${width}px`, () => {
    test.use({
      viewport: { width, height: 852 },
      isMobile: width < 768,
      hasTouch: width < 768,
    })
    for (const mode of ['light', 'dark'] as const) {
      test(`수면 입력 ${mode}: 빈 값·입력·낮잠·오류의 넘침/겹침 검사`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: mode })
        await exerciseSleepLayout(page)
      })
    }
  })
}

test.describe('320px 기본 시간', () => {
  test.use({ viewport: { width: 320, height: 852 }, isMobile: true, hasTouch: true })

  test('기본 시간을 저장하고 태그 크기 버튼으로 불러올 수 있다', async ({ page }) => {
    await exerciseSleepDefaultsLayout(page)
  })
})
