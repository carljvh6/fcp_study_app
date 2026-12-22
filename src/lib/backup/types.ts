export type BackupPart = "ok" | "failed" | "off";
export type BackupParts = { mail: BackupPart; copy: BackupPart };

/** What the server says about a firm's daily backup, to an admin of it (server.ts). */
export type BackupStatus = {
  on: boolean;
  /** Who gets it: the firm's admins. */
  to: string[];
  /** The latest daily one: whether it was emailed, and saved in the bucket. "off": not set up, switched off, or no patients. */
  last: ({ at: string } & BackupParts) | null;
  /** The address it's sent from, or null while the app's owner hasn't set that up. */
  from: string | null;
};

/** The time in the firm's own country; the server's clock is on UTC. */
export const BACKUP_ZONE = "Africa/Johannesburg";
/** The hour it's sent. */
export const BACKUP_HOUR = 18;
