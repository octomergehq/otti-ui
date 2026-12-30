/**
 * How often an open page reads again what the change feed (`/api/events/user`) keeps current: the computers and the
 * commands that run. The feed has both read again within two seconds after the server learns of a change, a computer
 * going offline included, so this is only for a page whose feed is interrupted. The server learns of a command's start
 * at once, and of its end when the computer next reports what runs there, up to two seconds later.
 */
export const FEED_BACKUP_MS = 10_000;
