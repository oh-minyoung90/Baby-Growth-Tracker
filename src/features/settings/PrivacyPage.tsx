import { Link } from 'react-router'
import { Page } from '@/components/Page'
import { useAuth } from '@/lib/auth'
import { PrivacyLinks } from './PrivacyLinks'

export function PrivacyPage() {
  const auth = useAuth()
  return (
    <Page title="개인정보 처리방침">
      <div className="flex flex-col gap-5 rounded-card border bg-surface p-5 text-sm leading-relaxed [&_section]:space-y-2">
        <section>
          <h2 className="text-base font-bold">처리하는 정보와 목적</h2>
          <dl className="space-y-3">
            <div>
              <dt className="font-semibold">계정과 본인 확인</dt>
              <dd>
                보호자의 이메일 주소와 계정 식별자를 가입, 인증코드 발송, 로그인, 본인 확인에
                사용해요.
              </dd>
            </div>
            <div>
              <dt className="font-semibold">아이 프로필과 육아 기록</dt>
              <dd>
                아이의 이름 또는 별명과 생년월일은 아이를 구분하고 생후 나이를 표시하는 데 사용해요.
                보호자가 입력한 식사·음식 반응과 주의 정보, 성장·키·몸무게, 수면, 레시피와 준비
                목록은 저장한 기록을 조회하고 관리하는 데 사용해요. 프로필 사진과 레시피 사진은
                선택한 경우에만 저장해요.
              </dd>
            </div>
            <div>
              <dt className="font-semibold">문의와 서비스 운영</dt>
              <dd>
                문의에 답변하기 위해 보내주신 이메일 주소와 문의 내용을 사용해요. 서비스 운영과
                보안을 위해 접속·인증 기록이 처리될 수 있어요.
              </dd>
            </div>
          </dl>
        </section>
        <section>
          <h2 className="text-base font-bold">보관과 삭제</h2>
          <p>
            서비스의 계정 정보는 회원 탈퇴까지, 아이 프로필과 기록은 사용자가 해당 정보를 삭제하거나
            회원 탈퇴할 때까지 보관해요.
          </p>
          <ul className="list-disc space-y-1 pl-5">
            <li>아이 정보에서 해당 아이의 프로필과 기록을 삭제할 수 있어요.</li>
            <li>
              설정에서 데이터 전체 삭제를 선택하면 가족의 기록과 사진을 지우고 로그인 계정은
              유지돼요.
            </li>
            <li>회원 탈퇴에서는 이메일로 본인 확인을 마치면 계정과 가족의 기록·사진이 삭제돼요.</li>
          </ul>
          <p>
            장애 복구용 운영 백업은 암호화해 생성일로부터 최대 30일 동안 보관해요. 서비스에서 삭제한
            정보도 이 기간에는 백업에 남아 있을 수 있어요. 보관 기간이 끝나거나 복구에 더 이상
            필요하지 않은 백업은 삭제해요.
          </p>
          <p>
            문의 메일과 첨부파일은 문의 처리에 필요한 동안 보관해요. 처리가 끝나 더 이상 필요하지
            않으면 문의 메일함과 휴지통에서 영구 삭제해요.
          </p>
        </section>
        <section>
          <h2 className="text-base font-bold">기록 내보내기와 기기 저장</h2>
          <p>
            설정에서 기록을 JSON 파일로 내려받을 수 있어요. 아이 프로필 사진은 파일에 포함되고,
            레시피 사진은 저장 경로만 담겨요. 내려받은 파일은 저장한 기기에서 직접 관리해 주세요.
          </p>
          <p>
            로그인 상태, 선택한 아이, 화면 모드, 수면 기본 시간은 브라우저 저장소를 사용해요.
            브라우저 설정에서 MyBabyLog의 사이트 데이터를 지울 수 있어요.
          </p>
        </section>
        <section>
          <h2 className="text-base font-bold">서비스 운영에 사용하는 외부 서비스</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>Supabase는 서울 리전에서 계정 인증과 기록 데이터베이스, 사진 저장소를 운영해요.</li>
            <li>Cloudflare Pages는 웹 화면을 제공해요.</li>
            <li>Google Gmail은 인증코드 메일 발송과 사용자 문의 응대에 사용해요.</li>
          </ul>
          <p>
            계정별 접근 권한을 적용하고 레시피 사진을 비공개 저장소에 보관해요. 메일 전달이나 서비스
            운영 지원에 필요한 정보는 제공업체의 해외 인프라에서 처리될 수 있어요.
          </p>
        </section>
        <section>
          <h2 className="text-base font-bold">아이 정보와 개인정보 문의</h2>
          <p>
            아이의 정보는 법정대리인이 등록해 주세요. 이용자와 법정대리인은 MyBabyLog 운영자에게
            개인정보의 열람, 정정, 삭제 또는 처리정지를 요청할 수 있어요. 아이 프로필의 열람·정정은
            앱의 아이 정보 화면에서도 할 수 있어요.
          </p>
          <PrivacyLinks />
        </section>
      </div>
      <Link
        to={auth.status === 'signedIn' ? '/' : '/login'}
        className="flex min-h-11 items-center justify-center text-sm text-soft-text"
      >
        {auth.status === 'signedIn' ? '홈으로' : '로그인으로'}
      </Link>
    </Page>
  )
}
