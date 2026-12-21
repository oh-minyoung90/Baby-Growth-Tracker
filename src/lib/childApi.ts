import { bindChild, boundChild, openChildHome, preferredChild } from './childSelection'
import { fetchAllRows } from './fetchAllRows'
import { compareTimestamps } from '@/domain/date'
import type { Tables } from './database.types'
import { supabase } from '@/lib/supabase'

/** 아이 정보 (F-01). 보호자 계정에 속한 프로필 (FR-CHILD-04) */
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

export async function fetchChildren(signal?: AbortSignal): Promise<Child[]> {
  const rows = await fetchAllRows(() => supabase.from('children').select('*'), 'id', signal)
  return rows.sort((a, b) => compareTimestamps(a.created_at, b.created_at)).map(toChild)
}

export async function fetchMyChild(owner: string, signal?: AbortSignal): Promise<Child | null> {
  const url = new URL(window.location.href)
  const linked = url.pathname === '/' ? url.searchParams.get('child') : null
  const wanted = linked || preferredChild(owner)
  const children = await fetchChildren(signal)
  signal?.throwIfAborted()
  const child = children.find((item) => item.id === wanted) ?? children[0]
  if (child && boundChild(owner) && boundChild(owner) !== child.id) {
    openChildHome(owner, child.id)
    return null
  }
  if (child) bindChild(owner, child.id)
  if (linked) {
    url.searchParams.delete('child')
    window.history.replaceState(window.history.state, '', url)
  }
  return child ?? null
}

export async function registerSibling(existingId: string, id: string, input: ChildInput) {
  const { data, error } = await supabase.rpc('register_sibling', {
    p_existing_child: existingId,
    p_id: id,
    p_nickname: input.nickname.trim(),
    p_birth_date: input.birthDate,
    p_profile_photo: input.profilePhoto ?? undefined,
  })
  if (error) throw childSaveError(error.code)
  return toChild(data)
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

/** 확인한 계정의 해당 아이만 제거하고 남은 첫 아이의 ID를 받는다. */
export async function deleteChildRecords(ownerId: string, childId: string): Promise<string | null> {
  const { data, error } = await supabase.rpc('delete_child_records', {
    expected_owner_id: ownerId,
    target_child_id: childId,
  })
  if (error) throw error
  return data
}
