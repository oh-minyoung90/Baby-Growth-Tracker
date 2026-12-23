import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Browser, type Page } from '@playwright/test'
import { build, preview } from 'vite'
import { emptyBackup } from '../../src/test/backupFixture.ts'
import production from '../../deployment/production.json' with { type: 'json' }
import { lock, login, preserve, recoveryPending, replace, restore, type Data } from '../e2e/data.ts'
import { e2eEnvironment } from '../e2e/environment.ts'

const env = e2eEnvironment()
const baseURL = 'http://127.0.0.1:4182'
const targets = ['timeline', 'body', 'recipes'] as const
type Target = (typeof targets)[number]
const paths: Record<Target, string> = {
  timeline: '/growth/timeline',
  body: '/growth/body',
  recipes: '/meals/recipes',
}
const photoBucket = 'recipe-photos'
const sizeList = [390, 1440]
const samples = 3
const stamp = { created_at: '2025-01-01T00:00:00Z', updated_at: '2025-01-01T00:00:00Z' }
const row = () => ({ id: crypto.randomUUID(), ...stamp })
const numbered = (index: number) => String(index).padStart(4, '0')
const photoName = (index: number) => `성능 검증 레시피 ${numbered(index)}`

function dateBefore(days: number) {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() - days)
  return date.toISOString().slice(0, 10)
}

function fixture(data: Data) {
  const backup = emptyBackup(data.owner)
  backup.data.children = [{ ...row(), nickname: '성능검증아기', birth_date: '2020-01-01' }]
  backup.data.milestones = Array.from({ length: 900 }, (_, index) => ({
    ...row(),
    date: dateBefore(index),
    type: 'word',
    title: `성능 검증 단어 ${numbered(index + 1)}`,
    memo: '성능 검증 기록',
  }))
  backup.data.body_measures = Array.from({ length: 100 }, (_, index) => ({
    ...row(),
    date: dateBefore(index * 7),
    height_cm: Math.round((100 - index * 0.25) * 10) / 10,
    weight_kg: Math.round((15 - index * 0.05) * 10) / 10,
    memo: `성능 검증 측정 ${numbered(index + 1)}`,
  }))
  for (let index = 1; index <= 100; index++) {
    const photo = { ...row(), storage_path: '' }
    photo.storage_path = `${data.owner}/${photo.id}.jpg`
    backup.data.photos.push(photo)
    backup.data.recipes.push({
      ...row(),
      name: photoName(index),
      servings: '2회분',
      steps: ['재료를 준비해요', '익혀요'],
      note: null,
      photo_id: photo.id,
    })
  }
  return backup
}

/** 실제 1280px JPEG 파일로 전송·디코딩 비용을 포함한다. 개인 사진은 사용하지 않는다. */
async function sampleJpeg(browser: Browser) {
  const page = await browser.newPage()
  try {
    const encoded = await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 1280
      canvas.height = 960
      const ctx = canvas.getContext('2d')!
      const pixels = ctx.createImageData(canvas.width, canvas.height)
      let seed = 12345
      for (let y = 0; y < canvas.height; y++) {
        for (let x = 0; x < canvas.width; x++) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
          const noise = (seed >>> 24) / 8 - 16
          const wave = Math.sin(x / 48) * 30 + Math.cos(y / 65) * 25
          const offset = (y * canvas.width + x) * 4
          pixels.data[offset] = 174 + wave + noise
          pixels.data[offset + 1] = 128 + wave + noise
          pixels.data[offset + 2] = 100 + wave + noise
          pixels.data[offset + 3] = 255
        }
      }
      ctx.putImageData(pixels, 0, 0)
      return canvas.toDataURL('image/jpeg', 0.82).split(',')[1]
    })
    const bytes = Buffer.from(encoded, 'base64')
    assert.ok(
      bytes.length >= 50_000 && bytes.length <= 400_000,
      `JPEG 크기 확인 실패: ${bytes.length} B`,
    )
    return bytes
  } finally {
    await page.close()
  }
}

async function seedFixture(data: Data, browser: Browser) {
  const backup = fixture(data)
  const jpeg = await sampleJpeg(browser)
  await replace(data, backup)
  for (let offset = 0; offset < backup.data.photos.length; offset += 5) {
    const uploads = await Promise.allSettled(
      backup.data.photos.slice(offset, offset + 5).map(async (photo) => {
        const result = await data.client.storage
          .from(photoBucket)
          .upload(photo.storage_path, jpeg, {
            contentType: 'image/jpeg',
            upsert: false,
            cacheControl: '3600',
          })
        assert.ok(!result.error, '검증 사진 업로드 실패')
      }),
    )
    assert.ok(
      uploads.every((result) => result.status === 'fulfilled'),
      '검증 사진 업로드 실패',
    )
  }
  process.stdout.write(`Fixture: 900 milestones, 100 measures, 100 JPEGs (${jpeg.length} B each)\n`)
}

async function openPage(browser: Browser, data: Data, width: number) {
  const context = await browser.newContext({
    baseURL,
    viewport: { width, height: width < 768 ? 844 : 1000 },
    isMobile: width < 768,
    hasTouch: width < 768,
    timezoneId: 'Asia/Seoul',
    locale: 'ko-KR',
  })
  await context.addInitScript(
    ({ key, session }) => localStorage.setItem(key, JSON.stringify(session)),
    { key: `sb-${env.E2E_DEV_PROJECT_REF}-auth-token`, session: data.session },
  )
  // 검증 빌드가 운영 API나 다른 외부 서비스로 요청을 보내지 못하게 한다.
  await context.route('**/*', (route) => {
    const origin = new URL(route.request().url()).origin
    return origin === baseURL || origin === env.VITE_SUPABASE_URL ? route.continue() : route.abort()
  })
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', () => errors.push('page error'))
  return {
    context,
    page,
    close: async () => {
      await context.close()
      assert.equal(errors.length, 0, '브라우저 오류 발생')
    },
  }
}

async function ready(page: Page, target: Target) {
  if (target === 'timeline') {
    await page.getByRole('button', { name: '단어 900개', exact: true }).waitFor()
    await page.getByText('성능 검증 단어 0001', { exact: true }).waitFor()
  } else if (target === 'body') {
    await page.getByRole('region', { name: '성장 차트' }).waitFor()
    await page.getByTestId('chart-dot-selected').first().waitFor()
  } else {
    await page.getByRole('heading', { name: photoName(1), exact: true }).waitFor()
  }
  await page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  )
}

async function imageReady(page: Page, index = 1) {
  const image = page.getByRole('img', { name: `${photoName(index)} 사진`, exact: true })
  await image.waitFor()
  await page.waitForFunction(
    (alt) =>
      Array.from(document.images).some(
        (img) => img.alt === alt && img.complete && img.naturalWidth === 1280,
      ),
    `${photoName(index)} 사진`,
  )
  await page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  )
}

const median = (values: number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]
const milliseconds = (start: number) => Math.round(performance.now() - start)

async function cold(browser: Browser, data: Data, width: number, target: Target) {
  const { page, close } = await openPage(browser, data, width)
  let photoRequests = 0
  let signRequests = 0
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname
    if (path === '/rest/v1/photos') photoRequests++
    if (request.method() === 'POST' && path.startsWith('/storage/v1/object/sign/')) signRequests++
  })
  try {
    const start = performance.now()
    await page.goto(paths[target], { waitUntil: 'commit' })
    await ready(page, target)
    const content = milliseconds(start)
    if (target === 'recipes') await imageReady(page)
    const rendered = milliseconds(start)
    await page.locator('#launch-splash').waitFor({ state: 'detached' })
    return { content, rendered, usable: milliseconds(start), photoRequests, signRequests }
  } finally {
    await close()
  }
}

async function inApp(browser: Browser, data: Data, width: number, slow: boolean) {
  const { page, context, close } = await openPage(browser, data, width)
  try {
    await page.goto('/settings')
    await page.getByRole('heading', { name: '설정', exact: true }).waitFor()
    await page.locator('#launch-splash').waitFor({ state: 'detached' })
    if (slow) {
      const cdp = await context.newCDPSession(page)
      await cdp.send('Network.enable')
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        latency: 150,
        downloadThroughput: (1.6 * 1024 * 1024) / 8,
        uploadThroughput: (0.75 * 1024 * 1024) / 8,
      })
    }
    const nav = page.getByRole('navigation', { name: '주 메뉴' }).first()
    const loading = page.getByRole('status').filter({ hasText: '불러오는 중…' }).first()
    if (slow) {
      // 로딩 도중 다른 화면으로 이동하고 돌아와도 목록이 정상적으로 열린다.
      await nav.getByRole('link', { name: '성장', exact: true }).click()
      await loading.waitFor()
      await nav.getByRole('link', { name: '수면', exact: true }).click()
      await page.waitForURL('**/sleep')
    }
    let start = performance.now()
    await nav.getByRole('link', { name: '성장', exact: true }).click()
    await ready(page, 'timeline')
    const timeline = milliseconds(start)
    assert.equal(await page.getByText('성능 검증 단어 0900', { exact: true }).count(), 1)

    start = performance.now()
    await page.getByRole('link', { name: '키·몸무게', exact: true }).click()
    await ready(page, 'body')
    const body = milliseconds(start)
    assert.equal(await page.getByRole('button', { name: /성능 검증 측정 0100/ }).count(), 1)

    // 음식 목록은 레시피 조회를 선행하지 않으므로 첫 레시피 조회를 포함한다.
    await page.goto('/meals/foods')
    await page.locator('#launch-splash').waitFor({ state: 'detached' })
    let photoRequests = 0
    let signRequests = 0
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname
      if (path === '/rest/v1/photos') photoRequests++
      if (request.method() === 'POST' && path.startsWith('/storage/v1/object/sign/')) signRequests++
    })
    start = performance.now()
    await page.getByRole('link', { name: '레시피', exact: true }).click()
    await ready(page, 'recipes')
    const recipes = milliseconds(start)
    await imageReady(page)
    const photo = milliseconds(start)
    const initialPhotoRequests = photoRequests
    const initialSignRequests = signRequests
    assert.equal(
      await page.getByRole('heading', { level: 2, name: /^성능 검증 레시피/ }).count(),
      100,
    )
    assert.ok(initialPhotoRequests < 100, '화면 밖 사진까지 한꺼번에 조회했습니다')
    assert.ok(
      initialSignRequests > 0 && initialSignRequests < 100,
      '사진 서명 요청 범위가 올바르지 않습니다',
    )

    if (slow) {
      const last = page.getByRole('heading', { name: photoName(100), exact: true })
      await last.scrollIntoViewIfNeeded()
      await imageReady(page, 100)
      await page.getByRole('textbox', { name: '레시피 이름 검색' }).fill(photoName(100))
      await page.waitForURL((url) => url.searchParams.get('q') === photoName(100))
      await page.reload({ waitUntil: 'commit' })
      await last.waitFor()
      await imageReady(page, 100)
      assert.equal(
        await page.getByRole('heading', { level: 2, name: /^성능 검증 레시피/ }).count(),
        1,
      )
    }
    return { timeline, body, recipes, photo, initialPhotoRequests, initialSignRequests }
  } finally {
    await close()
  }
}

async function run() {
  const outDir = await mkdtemp(join(tmpdir(), 'mybabylog-perf-'))
  const unlock = await lock()
  let data: Data | undefined
  let preserved = false
  let browser: Browser | undefined
  let server: Awaited<ReturnType<typeof preview>> | undefined
  try {
    if ((await recoveryPending('A')) || (await recoveryPending('B')))
      throw new Error('먼저 기존 테스트 데이터를 복구하세요.')
    process.env.VITE_SUPABASE_URL = env.VITE_SUPABASE_URL
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY = env.VITE_SUPABASE_PUBLISHABLE_KEY
    process.env.VITE_ALLOW_EMAIL_SIGNUP = 'false'
    await build({ build: { outDir, emptyOutDir: true }, logLevel: 'warn' })
    const scripts = (await readdir(join(outDir, 'assets'))).filter((name) => name.endsWith('.js'))
    const js = (
      await Promise.all(scripts.map((name) => readFile(join(outDir, 'assets', name), 'utf8')))
    ).join('\n')
    assert.ok(
      js.includes(env.VITE_SUPABASE_URL) && !js.includes(production.supabaseProjectRef),
      'dev 빌드 검증 실패',
    )
    server = await preview({
      build: { outDir },
      preview: { host: '127.0.0.1', port: 4182, strictPort: true },
      logLevel: 'warn',
    })
    browser = await chromium.launch({
      channel: process.env.E2E_CHROME === '1' ? 'chrome' : undefined,
    })
    data = await login()
    await preserve(data)
    preserved = true
    await seedFixture(data, browser)
    for (const width of sizeList) {
      for (const target of targets) {
        const results = []
        for (let index = 0; index < samples; index++)
          results.push(await cold(browser, data, width, target))
        process.stdout.write(
          `${JSON.stringify({ width, target, mode: 'cold', samples: results, median: { content: median(results.map((r) => r.content)), rendered: median(results.map((r) => r.rendered)), usable: median(results.map((r) => r.usable)) } })}\n`,
        )
      }
      const results = []
      for (let index = 0; index < samples; index++)
        results.push(await inApp(browser, data, width, false))
      process.stdout.write(
        `${JSON.stringify({ width, mode: 'in-app', samples: results, median: { timeline: median(results.map((r) => r.timeline)), body: median(results.map((r) => r.body)), recipes: median(results.map((r) => r.recipes)), photo: median(results.map((r) => r.photo)) } })}\n`,
      )
      process.stdout.write(
        `${JSON.stringify({ width, mode: 'slow', ...(await inApp(browser, data, width, true)), checks: 'loading, tab navigation, oldest records, last photo, search and reload passed' })}\n`,
      )
    }
  } finally {
    try {
      await browser?.close()
      await server?.close()
    } finally {
      try {
        if (data && preserved) {
          await restore(data)
          process.stdout.write('Test account restored and verified\n')
        }
      } finally {
        if (data) await data.client.auth.signOut({ scope: 'local' })
        await unlock()
        await rm(outDir, { recursive: true, force: true })
      }
    }
  }
}

await run()
