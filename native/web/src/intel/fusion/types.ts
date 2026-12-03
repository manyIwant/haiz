import type { ItemKind, Span } from "../types";
import type { Field, ViewFrame } from "../fields/decode";

export type FusedField = Field & { from?: string };
export type Graph = Omit<ViewFrame,"fields"> & { fields:FusedField[]; kind?:ItemKind; from?:string };
export type Output = { name:string; frames:Graph[]; starts:number[]; ms:number; notes?:string[]; rawFields?:Field[] };
export type Decision = { owner:number; field?:FusedField; from:string; status:"accepted"|"rejected"; reason:string };
export const overlap=(a:{s:number;e:number},b:{s:number;e:number})=>Math.max(0,Math.min(a.e,b.e)-Math.max(a.s,b.s));
export const similarity=(a:{s:number;e:number},b:{s:number;e:number})=>overlap(a,b)/Math.max(1,Math.max(a.e,b.e)-Math.min(a.s,b.s));
export const valid=(raw:string,s:Span)=>Number.isInteger(s.s)&&Number.isInteger(s.e)&&s.s>=0&&s.e>s.s&&s.e<=raw.length&&raw.slice(s.s,s.e)===s.text;
