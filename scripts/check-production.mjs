import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// 공개 HTTPS·번들·인증 설정과 익명 HEAD 요청만 검사한다. 인증 세션이나 기록 본문은 읽지 않는다.
const config = JSON.parse(
  await readFile(new URL('../deployment/production.json', import.meta.url), 'utf8'),
)
const base = new URL(config.url)
assert.equal(base.protocol, 'https:', '운영 주소는 HTTPS여야 합니다')
const expectedHeaders = {
  'x-frame-options': 'DENY',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
}

async function response(path, type) {
  const result = await fetch(new URL(path, base), { signal: AbortSignal.timeout(20_000) })
  assert.equal(result.status, 200, `${path}: HTTP 200 응답 확인 실패`)
  assert.match(result.headers.get('content-type') ?? '', type, `${path}: Content-Type 확인 실패`)
  for (const [name, value] of Object.entries(expectedHeaders)) {
    assert.equal(result.headers.get(name), value, `${path}: ${name} 확인 실패`)
  }
  return result
}

const html = await (await response('/', /text\/html/)).text()
assert.match(html, /rel="manifest"[^>]+href="\/manifest.webmanifest"/)
assert.match(html, /rel="apple-touch-icon"/)
for (const path of [
  '/login',
  '/privacy',
  '/account-deletion',
  '/sleep',
  '/meals/recipes/new',
  '/growth/body',
  '/preparation',
]) {
  const deepHtml = await (await response(path, /text\/html/)).text()
  assert.equal(deepHtml, html, `${path}: SPA 진입점 확인 실패`)
}

const manifest = await (
  await response('/manifest.webmanifest', /application\/manifest\+json/)
).json()
assert.equal(manifest.id, '/')
assert.equal(manifest.start_url, '/')
assert.equal(manifest.scope, '/')
assert.equal(manifest.display, 'standalone')
assert.equal(manifest.name, 'MyBabyLog')
assert.equal(manifest.short_name, 'MyBabyLog')
assert.ok(manifest.icons.some((icon) => icon.purpose.includes('maskable')))
for (const icon of [...manifest.icons, { src: '/apple-touch-icon.png', sizes: '180x180' }]) {
  const bytes = Buffer.from(await (await response(icon.src, /image\/png/)).arrayBuffer())
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  assert.equal(`${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`, icon.sizes)
}

const entry = html.match(/<script[^>]+src="([^\"]+\.js)"/)
assert.ok(entry, '운영 JavaScript 진입점을 찾지 못했습니다')
const js = await (await response(entry[1], /javascript/)).text()
assert.ok(js.includes(`https://${config.supabaseProjectRef}.supabase.co`), '운영 DB 연결 확인 실패')
assert.ok(
  !js.includes('https://mahhdygzpzqvfklxvqed.supabase.co'),
  'dev DB가 배포 번들에 포함됐습니다',
)

const expectedSignup = process.argv.slice(2).find((argument) => argument.startsWith('--signup='))
assert.ok(
  !expectedSignup || ['--signup=closed', '--signup=open'].includes(expectedSignup),
  '가입 상태는 --signup=closed 또는 --signup=open으로 지정합니다',
)
assert.ok(!/sb_secret_[A-Za-z0-9_-]{20,}/.test(js), '운영 번들에 Secret key 형태의 값이 있습니다')
// 실제 배포 번들의 공개 키를 사용한다. 키나 응답의 기록 값은 출력하지 않는다.
const publishableKeys = new Set(js.match(/sb_publishable_[A-Za-z0-9_-]{20,}/g) ?? [])
assert.equal(publishableKeys.size, 1, '운영 번들에서 단일 Publishable key를 확인하지 못했습니다')
const headers = { apikey: [...publishableKeys][0] }
const supabaseUrl = `https://${config.supabaseProjectRef}.supabase.co`
const authResponse = await fetch(`${supabaseUrl}/auth/v1/settings`, {
  headers,
  signal: AbortSignal.timeout(20_000),
})
assert.equal(authResponse.status, 200, '운영 인증 설정 조회 실패')
const settings = await authResponse.json()
assert.equal(settings.external?.email, true, '이메일 인증이 비활성화되어 있습니다')
assert.equal(settings.external?.anonymous_users, false, '익명 가입이 활성화되어 있습니다')
assert.equal(typeof settings.disable_signup, 'boolean', '신규 가입 상태 확인 실패')
if (expectedSignup)
  assert.equal(
    settings.disable_signup,
    expectedSignup === '--signup=closed',
    '운영 신규 가입 상태가 예상과 다릅니다',
  )

const tables = [
  'children',
  'body_measures',
  'milestones',
  'sleep_logs',
  'foods',
  'photos',
  'recipes',
  'recipe_ingredients',
  'meal_entries',
  'meal_entry_foods',
  'meal_entry_recipes',
  'food_status_history',
  'shopping_items',
  'preparation_tasks',
]
for (const table of tables) {
  // HEAD로 행 개수만 확인한다. RLS 때문에 보이는 행이 0건이거나 권한 오류여야 한다.
  const result = await fetch(`${supabaseUrl}/rest/v1/${table}?select=id&limit=1`, {
    method: 'HEAD',
    headers: { ...headers, Prefer: 'count=exact' },
    signal: AbortSignal.timeout(20_000),
  })
  const denied = result.status === 401 || result.status === 403
  const empty = result.ok && result.headers.get('content-range')?.endsWith('/0')
  assert.ok(denied || empty, `${table}: 익명 읽기 접근이 차단되지 않았거나 확인에 실패했습니다`)
}
process.stdout.write(`운영 점검 통과: ${base.origin}\n`)
process.stdout.write(
  `보안 헤더·공개/보호 경로·설치 정보·아이콘·운영 DB 연결 확인. 신규 가입 ${settings.disable_signup ? '닫힘' : '열림'}, ${tables.length}개 테이블 익명 조회 차단 확인\n`,
)
