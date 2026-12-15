/** 별도 지정이 없으면 개발 Supabase에서만 공개 가입을 허용한다. */
export function allowsEmailSignup() {
  const configured = import.meta.env.VITE_ALLOW_EMAIL_SIGNUP
  if (configured !== undefined) return configured === 'true'
  return import.meta.env.VITE_SUPABASE_URL === 'https://mahhdygzpzqvfklxvqed.supabase.co'
}
