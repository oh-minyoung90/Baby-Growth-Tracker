/** 목록 가까이에 있는 사진만 순서대로 시작한다. 취소하면 대기 또는 실행 슬롯을 비운다. */
export function createPhotoLoadQueue(limit = 3) {
  let active = 0
  const waiting: (() => void)[] = []

  return {
    schedule(onStart: () => void) {
      let started = false
      let released = false
      let timeout: ReturnType<typeof setTimeout> | undefined
      const start = () => {
        started = true
        active++
        timeout = setTimeout(release, 15_000)
        onStart()
      }
      const release = () => {
        if (released) return
        released = true
        clearTimeout(timeout)
        if (started) {
          active--
          waiting.shift()?.()
        } else {
          const index = waiting.indexOf(start)
          if (index >= 0) waiting.splice(index, 1)
        }
      }
      if (active < limit) start()
      else waiting.push(start)
      return release
    },
  }
}

export type PhotoLoadQueue = ReturnType<typeof createPhotoLoadQueue>
