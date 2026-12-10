import { api } from './client'
import type { StatusReply } from './util'

export interface DashboardData extends StatusReply {
  totalUsers?: number
  onlineUsers?: number
  totalDevices?: number
  onlineDevices?: number
  androidDevices?: number
  iPhoneDevices?: number
  deviceNames?: { devicename: string; count: number }[]
  totalSpaceMB?: number
  totalUsedSpaceMB?: number
  availablePlatforms?: number
  runningPlatforms?: number
  lastSessions?: { count: number; time: string }[]
}

/** Parity inventory §1.2. */
export const getDashboard = () => api.get<DashboardData>('api/dashboard')
