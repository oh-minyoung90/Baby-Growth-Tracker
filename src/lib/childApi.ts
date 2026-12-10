import type { Tables } from './database.types'
import { supabase } from '@/lib/supabase'

/** 아이 정보 (F-01). 계정당 1건 (FR-CHILD-04) */
export interface Child {
  id: string
  nickname: string
  /** 'YYYY-MM-DD' */
  birthDate: string
  profilePhoto?: string | null
}

export interface ChildInput {
  nickname: string
  birthDate: string
  profilePhoto?: string | null
}

/** 저장 실패 이유. 화면은 이 값으로 안내 문구를 고른다 */
export class ChildSaveError extends Error {
  readonly reason: 'futureDate' | 'invalid' | 'network' | 'alreadyRegistered'

  constructor(reason: ChildSaveError['reason']) {
    super(reason)
    this.reason = reason
  }
}

function toChild(row: Tables<'children'>): Child {
  return {
    id: row.id,
    nickname: row.nickname,
    birthDate: row.birth_date,
    profilePhoto: row.profile_photo ?? null,
  }
}

function childSaveError(code: string): ChildSaveError {
  if (code === '22007') return new ChildSaveError('futureDate')
  if (code === '23514') return new ChildSaveError('invalid')
  return new ChildSaveError('network')
}

/** 로그인한 사용자의 아이 정보. 없으면 null (RLS로 본인 것만 조회된다) */
export async function fetchMyChild(): Promise<Child | null> {
  const { data, error } = await supabase.from('children').select('*').maybeSingle()
  if (error) throw error
  return data && toChild(data)
}

/** 아이와 기본 음식을 한 트랜잭션으로 등록한다. 기존 아이는 수정하지 않는다. */
export async function registerFirstChild(input: ChildInput): Promise<Child> {
  const { data, error } = await supabase.rpc('register_first_child', {
    p_nickname: input.nickname.trim(),
    p_birth_date: input.birthDate,
    p_profile_photo: input.profilePhoto ?? undefined,
  })
  if (error) {
    if (error.code === '23505' && error.message === 'first_child_exists') {
      throw new ChildSaveError('alreadyRegistered')
    }
    throw childSaveError(error.code)
  }
  return toChild(data)
}

export async function updateChild(id: string, input: ChildInput): Promise<Child> {
  const { data, error } = await supabase
    .from('children')
    .update({
      nickname: input.nickname.trim(),
      birth_date: input.birthDate,
      ...(input.profilePhoto !== undefined && { profile_photo: input.profilePhoto }),
    })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw childSaveError(error.code)
  return toChild(data)
}
