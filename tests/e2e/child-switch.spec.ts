import { authenticate, day, expect, test } from './fixtures.ts'

test('둘째를 추가하고 전환하면 각 기기의 홈과 성장 기록은 선택한 아이를 따른다', async ({
  page,
  browser,
  data,
}) => {
  const original = await data.client.from('children').select('id').single().throwOnError()
  const firstId = original.data.id
  await data.client
    .from('milestones')
    .insert({ child_id: firstId, date: day(), type: 'word', title: '첫째 기록' })
    .throwOnError()
  const other = await browser.newContext()
  try {
    await authenticate(other, data)
    const otherPage = await other.newPage()
    await otherPage.goto('http://127.0.0.1:4173/')
    await expect(otherPage.getByText('첫째 기록')).toBeVisible()
    await page.goto('/')
    await page.getByRole('button', { name: '자동검증아기, 아이 선택' }).click()
    await page.getByRole('button', { name: '아이 추가' }).click()
    const form = page.getByRole('dialog', { name: '아이 추가' })
    await form.getByLabel('이름 또는 별명').fill('둘째검증')
    await form.getByLabel('생년월일').fill('2026-03-02')
    await form.getByRole('button', { name: '저장', exact: true }).click()
    await expect(page.getByRole('button', { name: '둘째검증, 아이 선택' })).toBeVisible()
    await expect(page.getByText('오늘 성장 기록하기')).toBeVisible()
    await page.reload()
    await expect(page.getByRole('button', { name: '둘째검증, 아이 선택' })).toBeVisible()
    await otherPage.reload()
    await expect(otherPage.getByText('첫째 기록')).toBeVisible()
    await page.getByRole('button', { name: '둘째검증, 아이 선택' }).click()
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /자동검증아기/ })
      .click()
    await expect(page.getByText('첫째 기록')).toBeVisible()
  } finally {
    await other.close()
    // Only the profile created by this test and its default foods are temporary.
    const rows = await data.client
      .from('children')
      .select('id')
      .eq('nickname', '둘째검증')
      .neq('id', firstId)
      .throwOnError()
    for (const child of rows.data) {
      await data.client.from('foods').delete().eq('child_id', child.id).throwOnError()
      await data.client.from('children').delete().eq('id', child.id).throwOnError()
    }
  }
})
