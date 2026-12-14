import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, expect, it, vi } from 'vitest'
import { sendLoginCode, verifyLoginCode } from '@/features/auth/authApi'
import { AuthContext, signOut } from '@/lib/auth'
import { withdrawAccount, WithdrawalReauthError } from '@/lib/withdrawalApi'
import { AccountDeletionPage } from './AccountDeletionPage'

vi.mock('@/features/auth/authApi', () => ({ sendLoginCode: vi.fn(), verifyLoginCode: vi.fn() }))
vi.mock('@/lib/auth', async (original) => ({
  ...(await original<typeof import('@/lib/auth')>()),
  signOut: vi.fn(),
}))
vi.mock('@/lib/withdrawalApi', async (original) => ({
  ...(await original<typeof import('@/lib/withdrawalApi')>()),
  withdrawAccount: vi.fn(),
}))

const email = 'parent@example.test'
const ownerId = 'test-owner'

function open(signedIn = true) {
  const router = createMemoryRouter(
    [
      { path: '/account-deletion', element: <AccountDeletionPage /> },
      { path: '/login', element: <h1>로그인</h1> },
    ],
    { initialEntries: ['/account-deletion'] },
  )
  const client = new QueryClient()
  render(
    <QueryClientProvider client={client}>
      <AuthContext
        value={
          signedIn
            ? { status: 'signedIn', session: { user: { id: ownerId, email } } as Session }
            : { status: 'signedOut', session: null }
        }
      >
        <RouterProvider router={router} />
      </AuthContext>
    </QueryClientProvider>,
  )
  return router
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(sendLoginCode).mockResolvedValue({ ok: true })
  vi.mocked(verifyLoginCode).mockResolvedValue({ ok: true })
})

it('로그인 전에도 탈퇴 화면을 열고 인증 후 돌아올 위치를 전달한다', async () => {
  const router = open(false)
  await userEvent.click(screen.getByRole('link', { name: '로그인하고 탈퇴하기' }))
  expect(router.state.location).toMatchObject({
    pathname: '/login',
    state: { from: '/account-deletion' },
  })
  expect(withdrawAccount).not.toHaveBeenCalled()
})

it('이메일 인증과 최종 동의를 모두 받아 같은 계정을 탈퇴시킨다', async () => {
  open()
  expect(screen.queryByRole('button', { name: '회원 탈퇴 계속하기' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: '탈퇴 인증 코드 받기' }))
  expect(sendLoginCode).toHaveBeenCalledWith(email, 'withdrawal')
  const codeInput = screen.getByLabelText('인증 코드 6자리')
  const verify = screen.getByRole('button', { name: '코드 확인' })
  expect(verify).toBeDisabled()
  vi.mocked(verifyLoginCode).mockResolvedValueOnce({ ok: false, reason: 'invalid' })
  await userEvent.type(codeInput, '123456')
  await userEvent.click(verify)
  expect(await screen.findByRole('alert')).toHaveTextContent('코드가 맞지 않거나 만료됐어요')
  expect(withdrawAccount).not.toHaveBeenCalled()
  await userEvent.click(verify)
  expect(verifyLoginCode).toHaveBeenLastCalledWith(email, '123456')
  const proceed = await screen.findByRole('button', { name: '회원 탈퇴 계속하기' })
  await userEvent.click(proceed)
  let dialog = screen.getByRole('alertdialog')
  await userEvent.click(within(dialog).getByRole('button', { name: '취소' }))
  expect(withdrawAccount).not.toHaveBeenCalled()
  await userEvent.click(proceed)
  dialog = screen.getByRole('alertdialog')
  await userEvent.click(within(dialog).getByRole('button', { name: '지금 탈퇴' }))
  expect(await screen.findByRole('heading', { name: '로그인' })).toBeInTheDocument()
  expect(withdrawAccount).toHaveBeenCalledExactlyOnceWith(ownerId)
  expect(signOut).toHaveBeenCalledOnce()
})

it('서버가 만료된 인증을 거부하면 다시 코드를 요청할 수 있다', async () => {
  vi.mocked(withdrawAccount).mockRejectedValueOnce(new WithdrawalReauthError())
  open()
  await userEvent.click(screen.getByRole('button', { name: '탈퇴 인증 코드 받기' }))
  await userEvent.type(screen.getByLabelText('인증 코드 6자리'), '123456{enter}')
  await userEvent.click(await screen.findByRole('button', { name: '회원 탈퇴 계속하기' }))
  await userEvent.click(screen.getByRole('button', { name: '지금 탈퇴' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('본인 확인 시간이 지났어요')
  expect(screen.getByRole('button', { name: '탈퇴 인증 코드 받기' })).toBeEnabled()
  expect(signOut).not.toHaveBeenCalled()
})
