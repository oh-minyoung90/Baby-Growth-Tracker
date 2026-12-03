import { useState } from 'react'
import { Settings, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { SleepDefaultsForm } from './SleepDefaultsForm'

export function SleepDefaultsSettings({ childId }: { childId: string }) {
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button type="button" variant="link" className="-my-2 h-11 gap-1 px-0 text-[13px]">
          <Settings className="size-4" aria-hidden />
          기본 시간 설정
        </Button>
      </SheetTrigger>
      <SheetContent>
        <div className="flex items-center justify-between gap-2">
          <SheetTitle>수면 기본 시간 설정</SheetTitle>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="-my-2 -mr-2"
            aria-label="닫기"
            onClick={close}
          >
            <X aria-hidden />
          </Button>
        </div>
        <SheetDescription>평소 시간을 저장하고 기록에 불러올 수 있어요.</SheetDescription>
        <SleepDefaultsForm childId={childId} onSaved={close} />
      </SheetContent>
    </Sheet>
  )
}
