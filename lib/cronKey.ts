/**
 * Key for the nightly backup job. Vercel Cron calls /api/cron/backup?key=<this> (see vercel.json; keep both the same).
 * Kept in code on purpose (no env var). Anyone with the repo can see it, so the route also refuses to back up a
 * company more than once in 20 hours; calling it again can't push good backups out.
 */
export const CRON_KEY = 'm5vO7wUAYZghfwmHCEB7Ki9wFG9C-nVC'
