import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, ChevronDown, Plus } from 'lucide-react'
import { ChildAvatar } from '@/components/ChildAvatar'
import { ErrorBanner } from '@/components/ErrorBanner'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { ChildForm } from '@/features/child/ChildForm'
import { useAuth } from '@/lib/auth'
import { fetchChildren, type Child } from '@/lib/childApi'
import { openChildHome } from '@/lib/childSelection'

export function ChildPicker({ child }: { child: Child }) {
  const [panel, setPanel] = useState<'list' | 'add' | null>(null)
  const owner = useAuth().session?.user?.id
  const list = useQuery({
    queryKey: ['family-children', owner],
    queryFn: ({ signal }) => fetchChildren(signal),
    enabled: panel === 'list' && !!owner,
    staleTime: 0,
  })

  function choose(next: Child) {
    if (next.id === child.id) setPanel(null)
    else if (owner) openChildHome(owner, next.id)
  }

  return (
    <>
      <h1 className="max-w-full">
        <button
          type="button"
          aria-label={`${child.nickname}, 아이 선택`}
          aria-haspopup="dialog"
          aria-expanded={panel !== null}
          onClick={() => setPanel('list')}
          className="inline-flex min-h-11 max-w-full items-center justify-center gap-1 rounded-button px-2 text-[17px] font-bold hover:bg-soft-hover"
        >
          <span className="break-all">{child.nickname}</span>
          <ChevronDown aria-hidden className="size-4 shrink-0 text-soft-text" />
        </button>
      </h1>
      <Sheet
        open={panel !== null}
        onOpenChange={(open) => {
          if (!open) setPanel(null)
        }}
      >
        <SheetContent>
          <SheetTitle>{panel === 'add' ? '아이 추가' : '아이 선택'}</SheetTitle>
          <SheetDescription className="sr-only">
            {panel === 'add'
              ? '추가할 아이의 프로필을 입력해 주세요'
              : '이 기기에서 기록할 아이를 선택해 주세요'}
          </SheetDescription>
          {panel === 'add' ? (
            <>
              <ChildForm mode="sibling" existingId={child.id} onSaved={choose} />
              <Button variant="ghost" onClick={() => setPanel('list')}>
                목록으로
              </Button>
            </>
          ) : (
            <>
              {list.isError ? (
                <ErrorBanner onRetry={() => void list.refetch()} />
              ) : list.isPending ? (
                <p>불러오는 중…</p>
              ) : (
                <ul className="space-y-1">
                  {list.data.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        aria-pressed={item.id === child.id}
                        onClick={() => choose(item)}
                        className="flex w-full items-center gap-3 rounded-input p-2 text-left hover:bg-soft-hover aria-pressed:bg-soft"
                      >
                        <ChildAvatar photo={item.profilePhoto} compact />
                        <span className="min-w-0 flex-1">
                          <strong className="block break-all">{item.nickname}</strong>
                          <span className="text-sm text-muted-foreground">
                            {item.birthDate.replaceAll('-', '.')}
                          </span>
                        </span>
                        {item.id === child.id && (
                          <span className="flex items-center gap-1 text-sm font-bold text-soft-text">
                            <Check aria-hidden className="size-4" />
                            선택됨
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <Button variant="soft" onClick={() => setPanel('add')}>
                <Plus aria-hidden />
                아이 추가
              </Button>
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  )
}
