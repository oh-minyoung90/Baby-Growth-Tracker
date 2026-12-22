import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { RecordConflictError } from './recordConflict'
import { matchesInput, useRecoverableSave } from './useRecoverableSave'

describe('저장 응답 복구', () => {
  const input = { name: '검증 기록' }
  const saved = { ...input, id: 'id' }
  const network = new Error('offline')
  const uncertain = (error: unknown) => error === network

  it('서버에 이미 저장된 응답 유실은 다시 쓰지 않고 완료한다', async () => {
    const write = vi.fn().mockRejectedValue(network)
    const read = vi.fn().mockResolvedValue(saved)
    const { result } = renderHook(() => useRecoverableSave(write, read, uncertain))
    await expect(result.current(input)).resolves.toEqual(saved)
    expect(write).toHaveBeenCalledTimes(1)
  })

  it('저장 및 확인 조회가 실패하면 재시도 때 확인을 먼저 하고 성공한 기록을 재전송하지 않는다', async () => {
    const write = vi.fn().mockRejectedValue(network)
    const read = vi.fn().mockRejectedValueOnce(network).mockResolvedValue(saved)
    const { result } = renderHook(() => useRecoverableSave(write, read, uncertain))
    await expect(result.current(input)).rejects.toBe(network)
    await expect(result.current(input)).resolves.toEqual(saved)
    expect(write).toHaveBeenCalledTimes(1)
  })

  it('서버에 기록이 없으면 실패한 저장만 재시도한다', async () => {
    const write = vi.fn().mockRejectedValueOnce(network).mockResolvedValue(saved)
    const read = vi.fn().mockResolvedValue(undefined)
    const { result } = renderHook(() => useRecoverableSave(write, read, uncertain))
    await expect(result.current(input)).rejects.toBe(network)
    await expect(result.current(input)).resolves.toEqual(saved)
    expect(write).toHaveBeenCalledTimes(2)
  })

  it('응답 유실 뒤 이미 저장된 내용과 다른 입력을 제출하면 변경을 보호한다', async () => {
    const write = vi.fn().mockRejectedValue(network)
    const read = vi.fn().mockRejectedValueOnce(network).mockResolvedValue(saved)
    const { result } = renderHook(() => useRecoverableSave(write, read, uncertain))
    await expect(result.current(input)).rejects.toBe(network)
    await expect(result.current({ name: '다른 입력' })).rejects.toBeInstanceOf(RecordConflictError)
    expect(write).toHaveBeenCalledTimes(1)
  })

  it('일반 충돌은 저장 성공으로 바꾸지 않고 그대로 반환한다', async () => {
    const conflict = new RecordConflictError()
    const write = vi.fn().mockRejectedValue(conflict)
    const read = vi.fn().mockResolvedValue(saved)
    const { result } = renderHook(() => useRecoverableSave(write, read, uncertain))
    await expect(result.current(input)).rejects.toBe(conflict)
    expect(read).not.toHaveBeenCalled()
  })

  it('서버 ID·갱신 시각은 제외하고 입력 필드를 모두 비교한다', () => {
    expect(matchesInput(saved, input)).toBe(true)
    expect(matchesInput<typeof input>(saved, { name: '다른 입력' })).toBe(false)
    expect(matchesInput({ naps: [{ start: '13:00', end: '14:00' }] }, { naps: [] })).toBe(false)
  })
})
