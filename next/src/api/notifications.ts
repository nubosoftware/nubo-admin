import { api } from './client'
import type { StatusReply } from './util'

export const sendTestNotification = (email: string) =>
  api.put<StatusReply>('api/notifications', {
    email,
    titleText: 'Test',
    notifyTime: 'Test Notification',
    notifyLocation: 'Test Notification',
    appName: 'test',
    authKey: 'test',
  })
