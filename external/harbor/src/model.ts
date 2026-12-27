import { $, type Context } from "koishi";
import moment from "moment-timezone";
import type { Keep } from "./lineage";

export type DB = Context["database"];
export const now = () => moment.tz("Asia/Shanghai");
export const day = (time = now()) => time.format("YYYY-MM-DD");
export const room = (platform: string, guild: string) => platform + ":" + guild;

export type Kind =
  | "fish"
  | "morning"
  | "night"
  | "queue"
  | "pair"
  | "marry"
  | "date"
  | "quiz"
  | "duo"
  | "gift"
  | "order"
  | "cook";
export interface Entry {
  id: number;
  room: string;
  user: string;
  kind: string;
  at: Date;
  day: string;
  peer: string;
  item: string;
  quality: string;
  size: number;
  variant: string;
  water: string;
  state: string;
}

export interface River {
  room: string;
  turn: number;
  fish: number;
  wild: number;
  keep: Keep | "";
  streak: number;
  best: number;
  record: string;
  trail: string;
  last: string;
  until: Date;
  day: string;
  used: number;
}

declare module "koishi" {
  interface Tables {
    harbor_log: Entry;
    harbor_river: River;
    harbor_album: { room: string; user: string; styles: number; day: string; receipt: string };
    harbor_lock: { key: string; touched: Date };
    harbor_receipt: { key: string; at: Date };
    harbor_social: { room: string; user: string; enabled: boolean };
    harbor_display: { room: string; user: string; nick: string };
    harbor_report: { room: string; sid: string; channel: string };
  }
}

export function models(ctx: Context) {
  ctx.model.extend(
    "harbor_log",
    {
      id: "unsigned",
      room: "string",
      user: "string",
      kind: "string",
      at: "timestamp",
      day: "string",
      peer: "string",
      item: "string",
      quality: "string",
      size: "unsigned",
      variant: "string",
      water: "string",
      state: "string"
    },
    {
      primary: "id",
      autoInc: true,
      indexes: [
        ["room", "day"],
        ["user", "kind"],
        ["room", "item"],
        ["kind", "at"]
      ]
    }
  );
  ctx.model.extend(
    "harbor_river",
    {
      room: "string",
      turn: "unsigned",
      fish: "unsigned",
      wild: "unsigned",
      keep: "string",
      streak: "unsigned",
      best: "unsigned",
      record: "string",
      trail: "string",
      last: "string",
      until: "timestamp",
      day: "string",
      used: "unsigned"
    },
    { primary: "room" }
  );
  ctx.model.extend(
    "harbor_album",
    { room: "string", user: "string", styles: "unsigned", day: "string", receipt: "string(191)" },
    { primary: ["room", "user"] }
  );
  ctx.model.extend("harbor_lock", { key: "string(191)", touched: "timestamp" }, { primary: "key" });
  ctx.model.extend("harbor_receipt", { key: "string(191)", at: "timestamp" }, { primary: "key" });
  ctx.model.extend(
    "harbor_social",
    { room: "string", user: "string", enabled: "boolean" },
    { primary: ["room", "user"] }
  );
  ctx.model.extend("harbor_display", { room: "string", user: "string", nick: "string" }, { primary: ["room", "user"] });
  ctx.model.extend("harbor_report", { room: "string", sid: "string", channel: "string" }, { primary: "room" });
}

export async function write<T>(db: DB, keys: string[], action: (tx: DB) => Promise<T>): Promise<T> {
  return db.transact(async (tx) => {
    // 冲突更新会持有行锁至提交，跨群共享背包时也按相同顺序取锁。
    for (const key of [...new Set(keys)].sort()) {
      await tx.upsert("harbor_lock", [{ key, touched: new Date() }]);
    }
    return action(tx);
  });
}

export function log(db: DB, room: string, user: string, kind: Kind, fields: Partial<Entry> = {}) {
  return db.create("harbor_log", { room, user, kind, at: new Date(), day: day(), ...fields });
}

export async function ranking(db: DB, kind: "fish" | "morning", start: Date, end: Date, room?: string) {
  const rows = await db
    .select("harbor_log", { kind, at: { $gte: start, $lt: end }, ...(room ? { room } : {}) })
    .groupBy("user", (row) => ({ count: $.count(row.id), first: $.min(row.id) }))
    .orderBy("count", "desc")
    .orderBy("first", "asc")
    .execute();
  return rows.map(({ user, count }): [string, number] => [user, count]);
}
