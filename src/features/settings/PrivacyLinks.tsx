import { Link, useLocation } from 'react-router'

const SUPPORT_EMAIL = 'mybabylog.help@gmail.com'

export function PrivacyLinks() {
  const { pathname } = useLocation()
  const isPrivacyPage = pathname === '/privacy'
  return (
    <nav
      aria-label="개인정보 및 지원"
      className="flex flex-wrap justify-center gap-x-5 text-sm text-soft-text"
    >
      {!isPrivacyPage && (
        <Link
          to="/privacy"
          className="flex min-h-11 items-center underline-offset-4 hover:underline"
        >
          개인정보 처리방침
        </Link>
      )}
      {pathname !== '/account-deletion' && (
        <Link
          to="/account-deletion"
          className="flex min-h-11 items-center underline-offset-4 hover:underline"
        >
          회원 탈퇴
        </Link>
      )}
      <a
        href={`mailto:${SUPPORT_EMAIL}`}
        className="flex min-h-11 items-center underline-offset-4 hover:underline"
      >
        {isPrivacyPage ? SUPPORT_EMAIL : '이메일 문의'}
      </a>
    </nav>
  )
}
