import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { ErrorBanner } from '@/components/ErrorBanner'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/lib/auth'
import { deleteChildRecords, type Child } from '@/lib/childApi'
import { clearBoundChild, setChildPreference } from '@/lib/childSelection'
import { notifyDone } from '@/lib/notify'
import { clearSleepDefaults } from '@/features/sleep/sleepDefaults'

export function ChildDeleteSection({ child }: { child: Child }) {
  const ownerId = useAuth().session?.user.id
  const client = useQueryClient()
  const navigate = useNavigate()
  const [confirmedOwner, setConfirmedOwner] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)

  const remove = async () => {
    if (!confirmedOwner || pending) return
    const expectedOwner = confirmedOwner
    setPending(true)
    setFailed(false)
    try {
      const next = await deleteChildRecords(expectedOwner, child.id)
      await client.cancelQueries()
      client.clear()
      clearSleepDefaults(child.id)
      clearBoundChild()
      setChildPreference(expectedOwner, next)
      notifyDone('아이 기록을 삭제했어요')
      void navigate(next ? '/' : '/setup', { replace: true })
    } catch {
      setFailed(true)
    } finally {
      setPending(false)
    }
  }
  return (
    <section
      aria-label="아이 기록 삭제"
      className="flex flex-col gap-3 rounded-card border bg-surface p-4"
    >
      <p className="text-sm text-muted-foreground">
        {child.nickname}의 프로필·성장·수면·음식·식단을 삭제해요. 형제의 기록과 가족 공용 목록은
        남아요.
      </p>
      {failed && (
        <ErrorBanner message="아이 기록을 삭제하지 못했어요. 계정과 연결을 확인한 뒤 다시 시도해 주세요." />
      )}
      <Button
        type="button"
        variant="destructive"
        disabled={!ownerId || pending}
        onClick={() => setConfirmedOwner(ownerId ?? null)}
      >
        {pending ? '삭제하는 중…' : '이 아이 기록 삭제'}
      </Button>
      <ConfirmDialog
        open={confirmedOwner !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmedOwner(null)
        }}
        title={`${child.nickname}의 기록을 삭제할까요?`}
        description="아이 프로필 사진과 해당 아이의 기록이 함께 삭제돼요. 마지막 아이를 삭제하면 아이 등록 화면으로 이동해요."
        destructive
        confirmLabel="아이 기록 삭제"
        onConfirm={() => void remove()}
      />
    </section>
  )
}
