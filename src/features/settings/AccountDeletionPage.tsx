import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { ErrorBanner } from '@/components/ErrorBanner'
import { FullScreenLoading } from '@/components/FullScreenLoading'
import { Page } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { sendLoginCode, verifyLoginCode } from '@/features/auth/authApi'
import { signOut, useAuth } from '@/lib/auth'
import { clearBoundChild, setChildPreference } from '@/lib/childSelection'
import { formatMmSs, useCountdown } from '@/lib/useCountdown'
import { notifyDone } from '@/lib/notify'
import { withdrawAccount, WithdrawalReauthError } from '@/lib/withdrawalApi'
import { PrivacyLinks } from './PrivacyLinks'

const PATH = '/account-deletion'

export function AccountDeletionPage() {
  const auth = useAuth()
  if (auth.status === 'loading') return <FullScreenLoading />

  return (
    <Page title="회원 탈퇴">
      <div className="rounded-card border bg-surface p-4 text-sm leading-relaxed">
        <p>
          탈퇴하면 모든 아이의 기록, 공용 레시피·준비 목록, 사진과 로그인 계정이 삭제돼요. 되돌릴 수
          없으니 필요한 기록은 설정에서 먼저 백업해 주세요.
        </p>
      </div>
      {auth.status === 'signedIn' && auth.session.user.email ? (
        <WithdrawalForm
          key={auth.session.user.id}
          ownerId={auth.session.user.id}
          email={auth.session.user.email}
        />
      ) : (
        <Button asChild>
          <Link to="/login" state={{ from: PATH }}>
            로그인하고 탈퇴하기
          </Link>
        </Button>
      )}
      <PrivacyLinks />
    </Page>
  )
}

function WithdrawalForm({ ownerId, email }: { ownerId: string; email: string }) {
  const client = useQueryClient()
  const navigate = useNavigate()
  const busy = useRef(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sentAt, setSentAt] = useState(0)
  const [verifiedAt, setVerifiedAt] = useState(0)
  const [code, setCode] = useState('')
  const [confirm, setConfirm] = useState(false)
  const resendWait = useCountdown(sentAt ? sentAt + 60_000 : null)
  const proofTime = useCountdown(verifiedAt ? verifiedAt + 300_000 : null)
  const proofIsCurrent = verifiedAt > 0 && proofTime > 0

  const run = async (work: () => Promise<void>) => {
    if (busy.current) return
    busy.current = true
    setPending(true)
    setError(null)
    try {
      await work()
    } catch (reason) {
      if (reason instanceof WithdrawalReauthError) {
        setVerifiedAt(0)
        setSentAt(0)
        setCode('')
      }
      setError(
        reason instanceof Error ? reason.message : '요청을 마치지 못했어요. 다시 시도해 주세요.',
      )
    } finally {
      busy.current = false
      setPending(false)
    }
  }
  const send = () =>
    run(async () => {
      const result = await sendLoginCode(email, 'withdrawal')
      if (!result.ok)
        throw new Error(
          result.reason === 'rateLimited'
            ? '잠시 후 인증 코드를 다시 받아 주세요.'
            : '인증 코드를 보내지 못했어요.',
        )
      setCode('')
      setVerifiedAt(0)
      setSentAt(Date.now())
    })
  const verify = () =>
    run(async () => {
      const result = await verifyLoginCode(email, code)
      if (!result.ok)
        throw new Error(
          result.reason === 'invalid'
            ? '코드가 맞지 않거나 만료됐어요.'
            : '코드를 확인하지 못했어요. 다시 시도해 주세요.',
        )
      setCode('')
      setVerifiedAt(Date.now())
    })
  const remove = () =>
    run(async () => {
      await withdrawAccount(ownerId)
      await client.cancelQueries()
      client.clear()
      clearBoundChild()
      setChildPreference(ownerId, null)
      await signOut()
      notifyDone('회원 탈퇴를 완료했어요')
      void navigate('/login', { replace: true })
    })

  return (
    <section
      aria-label="탈퇴 본인 확인"
      className="flex flex-col gap-3 rounded-card border bg-surface p-4"
    >
      <h2 className="font-bold">이메일로 본인 확인</h2>
      <p className="break-all text-sm text-muted-foreground">{email}</p>
      {error && <ErrorBanner message={error} />}
      {proofIsCurrent ? (
        <>
          <p role="status" className="text-sm text-muted-foreground">
            본인 확인 완료 · 남은 시간 {formatMmSs(proofTime)}
          </p>
          <Button
            type="button"
            variant="destructive"
            disabled={pending}
            onClick={() => setConfirm(true)}
          >
            {pending ? '탈퇴 처리 중…' : '회원 탈퇴 계속하기'}
          </Button>
        </>
      ) : (
        <>
          {sentAt > 0 && verifiedAt === 0 && (
            <form
              className="flex flex-col gap-2"
              onSubmit={(event) => {
                event.preventDefault()
                if (/^\d{6}$/.test(code)) void verify()
              }}
            >
              <label htmlFor="withdrawal-code" className="text-sm font-bold">
                인증 코드 6자리
              </label>
              <Input
                id="withdrawal-code"
                value={code}
                inputMode="numeric"
                autoComplete="one-time-code"
                disabled={pending}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
              />
              <Button type="submit" disabled={pending || !/^\d{6}$/.test(code)}>
                코드 확인
              </Button>
            </form>
          )}
          {verifiedAt > 0 && (
            <p role="status" className="text-sm text-muted-foreground">
              인증 시간이 지났어요. 코드를 다시 받아 주세요.
            </p>
          )}
          <Button
            type="button"
            variant="soft"
            disabled={pending || resendWait > 0}
            onClick={() => void send()}
          >
            {resendWait > 0
              ? `코드 다시 받기 (${resendWait}초)`
              : sentAt
                ? '코드 다시 받기'
                : '탈퇴 인증 코드 받기'}
          </Button>
        </>
      )}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="MyBabyLog 계정을 삭제할까요?"
        description="모든 아이의 기록과 사진이 삭제되고 이 계정으로 사용하던 기기의 로그인이 해제돼요."
        confirmLabel="지금 탈퇴"
        destructive
        onConfirm={() => void remove()}
      />
    </section>
  )
}
