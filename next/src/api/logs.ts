import { api } from './client'
import type { StatusReply } from './util'

export interface LogRow {
  Time: string
  ComponentType: string
  Message: string
}

/** `s` = start time, unix seconds. */
export const getLogs = (params: { u: string; mtype: string; limit: number; s: number }) =>
  api.get<StatusReply & { logs?: LogRow[] }>('api/logs', { params })
