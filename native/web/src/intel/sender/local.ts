import { nicknameHint, type RoleAssignment, type SenderContext } from "./context";

export type NotificationActor = {
  app: "com.tencent.mm" | "com.tencent.mobileqq" | "com.tencent.tim";
  group: string;
  structuredId?: string;
  nickname?: string;
};
const keyPrefix = "haiz.sender-context.local.v1";
const roles = new Set(["teacher", "representative", "monitor", "peer"]);

export function localSenders(store: Pick<Storage, "getItem" | "setItem">, profileId: string) {
  const profile = keyPrefix + "." + encodeURIComponent(profileId);
  const saltKey = profile + ".salt";
  async function key(actor: NotificationActor, create: boolean) {
    if (!actor.group?.trim() || !actor.structuredId?.trim()) return;
    let salt = store.getItem(saltKey);
    if (!salt) {
      if (!create) return;
      salt = [...globalThis.crypto.getRandomValues(new Uint8Array(32))].map(v => v.toString(16).padStart(2, "0")).join("");
      store.setItem(saltKey, salt);
    }
    const encode = new TextEncoder();
    const hmac = await globalThis.crypto.subtle.importKey("raw", encode.encode(salt), {name:"HMAC",hash:"SHA-256"}, false, ["sign"]);
    const input = JSON.stringify([actor.app, actor.group, actor.structuredId]);
    return [...new Uint8Array(await globalThis.crypto.subtle.sign("HMAC", hmac, encode.encode(input)))]
      .map(v => v.toString(16).padStart(2, "0")).join("");
  }
  function records(): Record<string, RoleAssignment> {
    const value = JSON.parse(store.getItem(profile) ?? "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid local sender records");
    return value;
  }
  return {
    async lookup(actor: NotificationActor): Promise<SenderContext> {
      const id = await key(actor, false);
      const assignment = id ? records()[id] : undefined;
      return assignment && roles.has(assignment.role) ? {state:"confirmed", assignment}
        : {state:"unknown", hint: nicknameHint(actor.nickname ?? "")};
    },
    async confirm(actor: NotificationActor, assignment: RoleAssignment) {
      if (!roles.has(assignment.role)) throw new Error("Unknown sender role");
      const id = await key(actor, true);
      if (!id) throw new Error("Exact group and structured sender identifier required");
      const subject = assignment.subject?.trim() || undefined;
      const audience = assignment.audience?.trim() || undefined;
      store.setItem(profile, JSON.stringify({...records(), [id]: {role:assignment.role, subject, audience}}));
    },
    async revoke(actor: NotificationActor) {
      const id = await key(actor, false);
      if (!id) return;
      const all = records();
      delete all[id];
      store.setItem(profile, JSON.stringify(all));
    },
  };
}
