import { localSenders, type NotificationActor } from "../intel/sender/local";
import type { Role, SenderContext } from "../intel/sender/context";

const packages = {wechat:"com.tencent.mm",qq:"com.tencent.mobileqq",tim:"com.tencent.tim"} as const;
const profileActor = (source: string, group: string, key: string, nickname?: string): NotificationActor | undefined => {
  if (!Object.prototype.hasOwnProperty.call(packages,source) || !/^[0-9a-f]{64}$/.test(key) || !group) return;
  return {app:packages[source as keyof typeof packages],group,structuredId:key,nickname};
};
export async function findSender(profile:string, source:string, group:string, key?:string, nickname?:string): Promise<SenderContext> {
  const actor=key&&profileActor(source,group,key,nickname);
  if (!actor) return {state:"unknown"};
  return localSenders(localStorage,profile).lookup(actor);
}
export async function setNoticeSender(profile:string, source:string, group:string, key:string, role:Role|"", subject:string) {
  const actor=profileActor(source,group,key);
  if (!actor) throw new Error("该通知没有可确认的结构化发信人");
  const store=localSenders(localStorage,profile);
  if (role) await store.confirm(actor,{role,subject});
  else await store.revoke(actor);
}
