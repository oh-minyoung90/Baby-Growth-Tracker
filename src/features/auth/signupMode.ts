/** 공개 가입은 현재 개발 Supabase에 연결된 빌드에서만 허용한다. */
export function allowsEmailSignup() {
  return import.meta.env.VITE_SUPABASE_URL === 'https://mahhdygzpzqvfklxvqed.supabase.co'
}
