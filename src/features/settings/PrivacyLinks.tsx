import { Link, useLocation } from 'react-router'

export function PrivacyLinks() {
  const { pathname } = useLocation()
  return (
    <nav
      aria-label="개인정보 및 지원"
      className="flex flex-wrap justify-center gap-x-5 text-sm text-soft-text"
    >
      {pathname !== '/privacy' && (
        <Link
          to="/privacy"
          className="flex min-h-11 items-center underline-offset-4 hover:underline"
        >
          개인정보 안내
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
    </nav>
  )
}
