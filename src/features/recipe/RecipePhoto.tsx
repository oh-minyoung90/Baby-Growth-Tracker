import { useEffect, useRef, useState } from 'react'
import { ImageOff, CookingPot } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useRecipePhoto } from '@/lib/useRecipePhoto'
import type { RecipePhoto as PhotoMetadata } from '@/lib/photoTypes'
import type { PhotoLoadQueue } from './photoLoadQueue'

/** 비공개 사진은 만료 전 갱신되는 서명 URL로만 표시한다. */
export function RecipePhoto({
  id,
  name,
  retryable = true,
  lazy = false,
  metadata,
  priority = false,
  queue,
}: {
  id: string | null
  name: string
  retryable?: boolean
  lazy?: boolean
  metadata?: PhotoMetadata
  priority?: boolean
  queue?: PhotoLoadQueue
}) {
  const container = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === 'undefined')
  const [admitted, setAdmitted] = useState<string | null>(null)
  const release = useRef<(() => void) | null>(null)
  const ready = !lazy || !id || (queue ? admitted === id : seen)
  useEffect(() => {
    if (ready || !container.current || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        const nearby = entries.some((entry) => entry.isIntersecting)
        if (queue) setSeen(nearby)
        else if (nearby) {
          setSeen(true)
          observer.disconnect()
        }
      },
      { rootMargin: '200px' },
    )
    observer.observe(container.current)
    return () => observer.disconnect()
  }, [ready, queue])
  useEffect(() => {
    if (!queue || !lazy || !id || !seen) return
    const cancel = queue.schedule(() => setAdmitted(id))
    release.current = cancel
    return () => {
      cancel()
      if (release.current === cancel) release.current = null
    }
  }, [queue, lazy, id, seen])
  // 서명과 다운로드를 함께 제한하여 느린 연결에서 여러 사진이 첫 표시를 지연시키지 않게 한다.
  const photo = useRecipePhoto(ready ? id : null, metadata)
  useEffect(() => {
    if (photo.isError) release.current?.()
  }, [photo.isError, id, ready])
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null)
  const failed = photo.isError || (photo.data && brokenUrl === photo.data.url)
  return (
    <div
      ref={container}
      className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-input bg-muted"
    >
      {!id ? (
        <CookingPot className="size-12 text-muted-foreground" aria-label="사진 없음" />
      ) : !ready && !seen ? (
        <CookingPot className="size-12 text-muted-foreground" aria-label="사진" />
      ) : !ready || photo.isPending ? (
        <span role="status" className="text-sm text-muted-foreground">
          사진 불러오는 중…
        </span>
      ) : failed ? (
        <div className="flex flex-col items-center gap-2 p-3 text-sm text-muted-foreground">
          <ImageOff aria-hidden />
          사진 없음
          {retryable && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
                setBrokenUrl(null)
                void photo.refetch()
              }}
              disabled={photo.isFetching}
            >
              사진 다시 불러오기
            </Button>
          )}
        </div>
      ) : (
        <img
          src={photo.data?.url}
          alt={`${name} 사진`}
          loading={lazy && !queue && !priority ? 'lazy' : undefined}
          fetchPriority={priority ? 'high' : lazy ? 'low' : undefined}
          className="size-full object-cover"
          onLoad={() => release.current?.()}
          onError={() => {
            release.current?.()
            setBrokenUrl(photo.data?.url ?? null)
          }}
        />
      )}
    </div>
  )
}
