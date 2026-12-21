/** What you can choose to get as a push. */
export type PushChoice = "added" | "items" | "changes" | "work";
export type PushChoices = Record<PushChoice, boolean>;
export const ALL_ON: PushChoices = { added: true, items: true, changes: true, work: true };

/** What the browser tells the server it did in a group or firm, once it's saved. The server looks up the rest. */
export type PushEvent =
  | { list: string; items: Record<string, "added" | "changed"> }
  | { list: string; person: string }
  | { firm: string; work: { patient: string; id: string }[] }
  | { firm: string; person: string };

export type PushStatus = { publicKey: string; choices: PushChoices; /** Whether this device gets them. */ here: boolean };
export type PushSubscriptionKeys = { endpoint: string; keys: { p256dh: string; auth: string } };
