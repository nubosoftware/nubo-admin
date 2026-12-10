import { api } from './client'
import { enc, type StatusReply } from './util'

/** `GET api/longOperations/<token>`: status 50 pending (empty), 2 pending (recordings), 1 ok, other = error. */
export const getLongOperation = (token: string) =>
  api.get<StatusReply & { message?: string }>(`api/longOperations/${enc(token)}`)
