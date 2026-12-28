/**
 * How often an open page reads again what the change feed (`/api/events/user`) keeps current: the computers and the
 * commands that run. The feed has both read again within two seconds of a change, a computer going offline included, so
 * this is only for a page whose feed is interrupted.
 */
export const FEED_BACKUP_MS = 10_000;
