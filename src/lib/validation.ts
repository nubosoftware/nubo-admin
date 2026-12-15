import { z } from 'zod'

export const requiredMsg = 'Field is required'

/** Old admin UI rules, same regexes and messages. */
export const EMAIL_RE = /^\w+([.-]?\w+)*@\w+([.-]?\w+)*(\.\w{2,10})+$/
export const UID_RE = /^[0-9a-zA-Z\-:]+$/

export const required = () => z.string({ required_error: requiredMsg }).min(1, requiredMsg)
/** Empty → "Field is required" first, then the format message (old admin order, SysAid 13821 GAP-A10). */
export const emailSchema = required().regex(EMAIL_RE, 'Email must be valid')
export const uidSchema = required().regex(UID_RE, 'Invalid ID')
