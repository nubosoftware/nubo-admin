import { defineAdminPlugin } from '@/plugin-api'

/** Fixture: descriptor id differs from the folder name. */
export default defineAdminPlugin({ id: 'something-else' })
