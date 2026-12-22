/** What you can choose to get as a push. */
export type PushChoice = "added" | "items" | "changes" | "work" | "workDone";
export type PushChoices = Record<PushChoice, boolean>;
export const ALL_ON: PushChoices = { added: true, items: true, changes: true, work: true, workDone: true };

/** Work someone added in a firm, or ticked off. id: FOLLOW_UP for a discharged patient's follow-up. */
export type WorkDone = { patient: string; id: string; done?: boolean };
export const FOLLOW_UP = "follow-up";

/** What the browser tells the server it did in a group or firm, once it's saved. The server looks up the rest. */
export type PushEvent =
  | { list: string; items: Record<string, "added" | "changed"> }
  | { list: string; person: string }
  | { firm: string; work: WorkDone[] }
  | { firm: string; person: string };

export type PushStatus = { publicKey: string; choices: PushChoices; /** Whether this device gets them. */ here: boolean };
export type PushSubscriptionKeys = { endpoint: string; keys: { p256dh: string; auth: string } };
