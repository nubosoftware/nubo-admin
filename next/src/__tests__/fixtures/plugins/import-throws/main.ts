import { defineAdminPlugin } from '@/plugin-api'

/** Fixture: evaluating the module throws. */
if (typeof window !== 'undefined') throw new Error('boom at import')

export default defineAdminPlugin({ id: 'import-throws' })
