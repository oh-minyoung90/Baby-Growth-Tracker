import { useState } from 'react'
import { ChevronRight, Moon } from 'lucide-react'
import { Link } from 'react-router'
import { Page } from '@/components/Page'
import { DeleteAllSection } from './DeleteAllSection'
import { BackupSection } from './BackupSection'
import { AccountSection } from './AccountSection'
import { ChildSection } from './ChildSection'
import { PrivacyLinks } from './PrivacyLinks'
import { ThemeModeSelector } from './ThemeModeSelector'

export function SettingsPage() {
  const [busy, setBusy] = useState(false)
  return (
    <Page title="설정">
      <fieldset disabled={busy} className="contents">
        <ChildSection />
        <section aria-labelledby="settings-theme" className="flex flex-col gap-2">
          <h2 id="settings-theme" className="text-[13px] font-bold text-muted-foreground">
            화면 모드
          </h2>
          <ThemeModeSelector />
        </section>
        <Link
          to="/settings/sleep-defaults"
          className="flex min-h-14 items-center gap-3 rounded-card border bg-surface px-4 font-bold outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/40"
        >
          <Moon className="size-5 text-soft-text" aria-hidden />
          <span className="flex-1">수면 기본 시간 설정</span>
          <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
        </Link>
        <BackupSection onBusyChange={setBusy} />
        <DeleteAllSection onBusyChange={setBusy} />
        <AccountSection />
        {!busy && <PrivacyLinks />}
      </fieldset>
    </Page>
  )
}
