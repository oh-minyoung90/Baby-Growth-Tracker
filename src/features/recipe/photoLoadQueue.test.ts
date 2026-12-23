import { expect, it, vi } from 'vitest'
import { createPhotoLoadQueue } from './photoLoadQueue'

it('동시에 제한된 수의 사진만 시작하고 종료·취소한 슬롯으로 다음 사진을 시작한다', () => {
  const queue = createPhotoLoadQueue(2)
  const started = vi.fn()
  const cancelFirst = queue.schedule(() => started(1))
  const cancelSecond = queue.schedule(() => started(2))
  const cancelThird = queue.schedule(() => started(3))
  const cancelFourth = queue.schedule(() => started(4))
  expect(started.mock.calls).toEqual([[1], [2]])
  cancelThird()
  cancelFirst()
  expect(started.mock.calls).toEqual([[1], [2], [4]])
  cancelFirst()
  expect(started).toHaveBeenCalledTimes(3)
  cancelSecond()
  cancelFourth()
})

it('응답이 오래 걸려도 다른 사진의 로딩을 계속한다', () => {
  vi.useFakeTimers()
  try {
    const queue = createPhotoLoadQueue(1)
    const first = queue.schedule(() => {})
    const next = vi.fn()
    const second = queue.schedule(next)
    expect(next).not.toHaveBeenCalled()
    vi.advanceTimersByTime(15_000)
    expect(next).toHaveBeenCalledOnce()
    first()
    second()
  } finally {
    vi.useRealTimers()
  }
})
