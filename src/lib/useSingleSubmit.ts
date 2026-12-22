import { useRef } from 'react'

/** 화면의 pending 상태가 반영되기 전에 발생한 두 번째 제출도 차단한다. */
export function useSingleSubmit() {
  const submitting = useRef(false)
  return <Args extends unknown[]>(submit: (...args: Args) => Promise<void>) =>
    async (...args: Args) => {
      if (submitting.current) return
      submitting.current = true
      try {
        await submit(...args)
      } finally {
        submitting.current = false
      }
    }
}
