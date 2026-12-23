import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { getRecipePhotoUrl } from '@/lib/recipePhotoApi'
import { RecipePhoto } from './RecipePhoto'
import { createPhotoLoadQueue } from './photoLoadQueue'

vi.mock('@/lib/recipePhotoApi', () => ({ getRecipePhotoUrl: vi.fn() }))
const observers: VisibilityObserver[] = []
class VisibilityObserver {
  callback: IntersectionObserverCallback
  target?: Element
  disconnect = vi.fn()
  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback
    observers.push(this)
  }
  observe(target: Element) {
    this.target = target
  }
  show() {
    this.callback(
      [{ isIntersecting: true, target: this.target } as IntersectionObserverEntry],
      this as unknown as IntersectionObserver,
    )
  }
}
let client: QueryClient
beforeEach(() => {
  observers.length = 0
  vi.clearAllMocks()
  vi.stubGlobal('IntersectionObserver', VisibilityObserver)
  vi.mocked(getRecipePhotoUrl).mockImplementation(async (id) => ({
    url: `https://example.test/${id}.jpg`,
    expiresAt: Date.now() + 3600000,
  }))
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
})
afterEach(() => {
  client.clear()
  vi.unstubAllGlobals()
})

it('목록의 보이는 사진만 조회하고 스크롤하면 다음 사진을 불러온다', async () => {
  const view = render(
    <QueryClientProvider client={client}>
      <RecipePhoto id="one" name="쌀죽" lazy />
      <RecipePhoto id="two" name="채소죽" lazy />
    </QueryClientProvider>,
  )
  expect(getRecipePhotoUrl).not.toHaveBeenCalled()
  act(() => observers[0].show())
  expect(await screen.findByRole('img', { name: '쌀죽 사진' })).toHaveAttribute(
    'src',
    'https://example.test/one.jpg',
  )
  expect(getRecipePhotoUrl).toHaveBeenCalledTimes(1)
  expect(getRecipePhotoUrl).not.toHaveBeenCalledWith('two')
  act(() => observers[1].show())
  expect(await screen.findByRole('img', { name: '채소죽 사진' })).toHaveAttribute(
    'src',
    'https://example.test/two.jpg',
  )
  expect(getRecipePhotoUrl).toHaveBeenCalledTimes(2)
  view.unmount()
  expect(observers.every((observer) => observer.disconnect.mock.calls.length > 0)).toBe(true)
})

it('상세 사진은 즉시 조회한다', async () => {
  render(
    <QueryClientProvider client={client}>
      <RecipePhoto id="detail" name="쌀죽" />
    </QueryClientProvider>,
  )
  expect(await screen.findByRole('img', { name: '쌀죽 사진' })).toBeVisible()
  expect(getRecipePhotoUrl).toHaveBeenCalledWith('detail')
  expect(observers).toHaveLength(0)
})

it('첫 목록 사진은 표시 영역 진입 후 기존 메타데이터로 높은 우선순위를 부여한다', async () => {
  const metadata = { id: 'first', ownerId: 'owner', storagePath: 'owner/first.jpg' }
  render(
    <QueryClientProvider client={client}>
      <RecipePhoto id="first" name="첫 레시피" lazy priority metadata={metadata} />
    </QueryClientProvider>,
  )
  expect(getRecipePhotoUrl).not.toHaveBeenCalled()
  act(() => observers[0].show())
  const image = await screen.findByRole('img', { name: '첫 레시피 사진' })
  expect(image).toHaveAttribute('fetchpriority', 'high')
  expect(image).not.toHaveAttribute('loading', 'lazy')
  expect(getRecipePhotoUrl).toHaveBeenCalledExactlyOnceWith('first', metadata)
})

it('목록 이미지를 내려받는 동안 다음 사진은 대기하고 로드 또는 오류가 발생하면 시작한다', async () => {
  const queue = createPhotoLoadQueue(1)
  render(
    <QueryClientProvider client={client}>
      <RecipePhoto id="one" name="첫 레시피" lazy queue={queue} />
      <RecipePhoto id="two" name="둘째 레시피" lazy queue={queue} />
      <RecipePhoto id="three" name="셋째 레시피" lazy queue={queue} />
    </QueryClientProvider>,
  )
  act(() => observers.slice().forEach((observer) => observer.show()))
  const first = await screen.findByRole('img', { name: '첫 레시피 사진' })
  expect(getRecipePhotoUrl).toHaveBeenCalledTimes(1)
  fireEvent.load(first)
  const second = await screen.findByRole('img', { name: '둘째 레시피 사진' })
  expect(getRecipePhotoUrl).toHaveBeenCalledTimes(2)
  fireEvent.error(second)
  const third = await screen.findByRole('img', { name: '셋째 레시피 사진' })
  expect(getRecipePhotoUrl).toHaveBeenCalledTimes(3)
  fireEvent.load(third)
})

it('IntersectionObserver를 지원하지 않아도 사진을 조회한다', async () => {
  vi.stubGlobal('IntersectionObserver', undefined)
  render(
    <QueryClientProvider client={client}>
      <RecipePhoto id="fallback" name="쌀죽" lazy queue={createPhotoLoadQueue()} />
    </QueryClientProvider>,
  )
  await waitFor(() =>
    expect(screen.getByRole('img', { name: '쌀죽 사진' })).toHaveAttribute(
      'src',
      'https://example.test/fallback.jpg',
    ),
  )
})
