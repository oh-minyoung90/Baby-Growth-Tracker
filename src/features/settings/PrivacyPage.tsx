import { Link } from 'react-router'
import { Page } from '@/components/Page'
import { useAuth } from '@/lib/auth'
import { PrivacyLinks } from './PrivacyLinks'

export function PrivacyPage() {
  const auth = useAuth()
  return (
    <Page title="개인정보 안내">
      <div className="flex flex-col gap-5 rounded-card border bg-surface p-5 text-sm leading-relaxed">
        <section>
          <h2 className="font-bold">저장하는 정보와 사용 목적</h2>
          <p>
            보호자 이메일은 로그인 인증에 사용해요. 아이 이름·생년월일은 아이를 구분하고 생후 나이를
            표시하는 데 사용해요. 기록과 사진은 보호자가 작성한 내용을 다시 볼 수 있도록 저장해요.
          </p>
        </section>
        <section>
          <h2 className="font-bold">데이터 보관과 백업</h2>
          <p>
            계정과 기록은 Supabase에 저장돼요. 설정에서 기록을 JSON으로 내보낼 수 있어요. 아이
            프로필 사진은 JSON에 포함되고, 레시피 사진은 저장 경로만 포함돼요.
          </p>
        </section>
        <section>
          <h2 className="font-bold">기록과 계정 삭제</h2>
          <p>
            설정에서 아이 한 명의 기록을 삭제하거나 전체 데이터를 초기화할 수 있어요. 회원 탈퇴를
            마치면 로그인 계정, 계정의 기록과 사진, 로그인 세션이 삭제돼요.
          </p>
        </section>
      </div>
      <PrivacyLinks />
      <Link
        to={auth.status === 'signedIn' ? '/' : '/login'}
        className="flex min-h-11 items-center justify-center text-sm text-soft-text"
      >
        {auth.status === 'signedIn' ? '홈으로' : '로그인으로'}
      </Link>
    </Page>
  )
}
