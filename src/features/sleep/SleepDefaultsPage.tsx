import { ChevronLeft } from 'lucide-react'
import { Link } from 'react-router'
import { Page } from '@/components/Page'
import { useChild } from '@/lib/useChild'
import { SleepDefaultsForm } from './SleepDefaultsForm'

export function SleepDefaultsPage() {
  const { data: child } = useChild()

  return (
    <div className="mx-auto max-w-144">
      <Page
        title="수면 기본 시간"
        description="이 브라우저에서 자주 쓰는 시간을 저장해 두고 수면 기록에서 불러오세요."
        toolbar={
          <Link
            to="/settings"
            className="mb-2 flex h-11 w-fit items-center gap-1 rounded-input text-sm font-bold text-soft-text outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/40"
          >
            <ChevronLeft className="size-4.5" aria-hidden />
            설정
          </Link>
        }
      >
        {child && <SleepDefaultsForm key={child.id} childId={child.id} />}
      </Page>
    </div>
  )
}
