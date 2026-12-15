import type { PostgrestError } from '@supabase/supabase-js'
import { DeleteAllDataError, removeRecipePhotos } from './deleteAllData'
import { supabase } from './supabase'

export class WithdrawalReauthError extends Error {
  constructor() {
    super('본인 확인 시간이 지났어요. 인증 코드를 다시 받아 주세요.')
  }
}

function withdrawalError(error: PostgrestError) {
  if (error.message === 'withdrawal_reauth') return new WithdrawalReauthError()
  if (error.message === 'delete_auth') return new DeleteAllDataError('auth')
  if (error.message === 'delete_photos_remaining') return new DeleteAllDataError('photos')
  return new DeleteAllDataError('records')
}

/** Verify the original account before removing photos and again before deleting its Auth user. */
export async function withdrawAccount(ownerId: string): Promise<void> {
  const proof = await supabase.rpc('require_withdrawal_otp', { expected_owner_id: ownerId })
  if (proof.error?.message === 'withdrawal_completed') return
  if (proof.error) throw withdrawalError(proof.error)

  await removeRecipePhotos(supabase, ownerId)
  const result = await supabase.rpc('withdraw_account', { expected_owner_id: ownerId })
  if (result.error) throw withdrawalError(result.error)
}
