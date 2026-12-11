export class RecordConflictError extends Error {
  constructor() {
    super('record_changed')
  }
}
export const RECORD_CONFLICT_MESSAGE = '다른 기기에서 이 기록을 변경했어요.'
