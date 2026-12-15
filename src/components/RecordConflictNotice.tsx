import { useState } from 'react'
import { ConfirmDialog } from './ConfirmDialog'
import { Button } from './ui/button'
import { RECORD_CONFLICT_MESSAGE } from '@/lib/recordConflict'

export function RecordConflictNotice() {
  const [confirm, setConfirm] = useState(false)
  return (
    <div role="alert" className="rounded-button bg-danger-soft p-3 text-sm text-danger-text">
      <p>{RECORD_CONFLICT_MESSAGE} 이어서 수정하려면 최신 기록을 불러와 주세요.</p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="mt-2"
        onClick={() => setConfirm(true)}
      >
        최신 기록 불러오기
      </Button>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="최신 기록을 불러올까요?"
        description="이 화면에서 아직 저장하지 않은 입력은 지워져요."
        confirmLabel="불러오기"
        onConfirm={() => window.location.reload()}
      />
    </div>
  )
}
