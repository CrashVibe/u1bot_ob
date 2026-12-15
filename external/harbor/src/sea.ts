import moment from "moment-timezone";
import { $, Random } from "koishi";
import { day, log, now, room, type DB, type Entry } from "./model";

const pieces = ["生锈的钥匙", "缺角的海图", "铜铃", "一扇蓝门", "鲸骨罗盘", "发光的船票", "灯塔的火种"];
const waters = ["沉钟湾", "星屑礁", "倒影湖"];
const rare = ["钟声鳐", "星砂鲤", "镜月鳗"];
const events = ["巨物拉扯", "漂流瓶", "沉船打捞"];
export const order = (date = day()) => (Number(date.slice(-2)) % 2 === 0 ? "长" : "短");
export const goal = () => (order() === "长" ? "至少 25cm" : "不足 25cm");

export async function sea(db: DB, group: string, date = day()) {
  const rows = await db.get("harbor_log", { room: group, day: date, kind: ["night", "morning"] }, [
    "user",
    "kind",
    "item"
  ]);
  const nights = rows.filter((x) => x.kind === "night");
  const mornings = rows.filter((x) => x.kind === "morning");
  const relay = nights.some((n) => mornings.some((m) => m.user !== n.user));
  const count = await db.eval("harbor_log", (row) => $.count(row.id), { room: group, day: date, kind: "fish" });
  const index = (Number(date.slice(-2)) + group.length) % waters.length;
  const open = nights.length > 0 && mornings.length > 0;
  const water = relay ? "双月遗迹" : open ? waters[index]! : "近岸";
  const event = events[index]!;
  const status = open
    ? (relay ? "接力成功" : "独自开门") + "，" + water + "已开放"
    : nights.length
      ? "等一句早安开门"
      : "晚安留下碎片，次日早安开门";
  return {
    count,
    open,
    relay,
    water,
    event,
    nights,
    special: relay ? "双月鲸" : rare[index]!,
    text: `${status} · ${event} ${count % 5}/5（已完成 ${Math.floor(count / 5)} 轮）`
  };
}

export async function greet(
  db: DB,
  platform: string,
  gid: string,
  user: string,
  kind: "morning" | "night",
  date: string,
  size: number
) {
  const group = room(platform, gid);
  const item = kind === "night" ? Random.pick(pieces) : "";
  await log(db, group, user, kind, { day: date, item, size });
  if (item) return `\n梦里拾到「${item}」，醒来发「早安」开门。`;
  const state = await sea(db, group, date);
  return state.open ? `\n${state.text}，试试「钓鱼」。` : "\n今晚说「晚安」，一起收集群梦境。";
}

export async function dream(db: DB, group: string, user: string) {
  const date = day(now().add(now().hour() >= 18 ? 1 : 0, "day"));
  const state = await sea(db, group, date);
  const history = await db.get("harbor_log", { room: group, user, kind: "night" }, ["item"]);
  const collection = [...new Set(history.map((x) => x.item))];
  const today = [...new Set(state.nights.map((x) => x.item))];
  return `${date} 的梦 · ${today.join("、") || "还没有碎片"}\n${state.text}\n我的碎片 ${collection.length}/${pieces.length}：${collection.join("、") || "无"}`;
}

export async function land(
  db: DB,
  group: string,
  user: string,
  fish: { name: string; length: number; quality: string }
) {
  const state = await sea(db, group);
  const completed = (state.count + 1) % 5 === 0;
  const variant = Math.random() < 0.03 ? "夜光" : "";
  if (state.open && (completed || Math.random() < (state.relay ? 0.25 : 0.12))) fish.name = state.special;
  const query = { room: group, kind: "fish", item: fish.name };
  const previous = await db.get("harbor_log", query, { fields: ["id"], limit: 1 });
  const [personal] = await db.get(
    "harbor_log",
    { ...query, user },
    { fields: ["size"], sort: { size: "desc" }, limit: 1 }
  );
  const result = await log(db, group, user, "fish", {
    item: fish.name,
    quality: fish.quality,
    size: fish.length,
    water: state.water,
    variant,
    state: "bag"
  });
  const tips = [];
  if (!previous.length) tips.push("本群首次发现");
  if (!personal) tips.push("图鉴 +1");
  else if (personal.size < fish.length) tips.push("个人新纪录");
  if (variant) tips.push("夜光变种");
  if (completed) {
    const prize = state.event === "巨物拉扯" ? "巨鳍" : state.event === "漂流瓶" ? "远方来信" : "古船锚";
    await db.set("harbor_log", result.id, { variant: [variant, prize].filter(Boolean).join("·") });
    tips.push(state.event + "完成，获得「" + prize + "」印记");
  }
  return `\n${state.water} · ${tips.join(" · ") || state.event + " " + ((state.count + 1) % 5) + "/5"}\n#${result.id} 「鱼类图鉴」·「委托」·「捐鱼 ${result.id}」`;
}

export async function book(db: DB, group: string, user: string, query?: string) {
  const page = query && /^[1-9]\d{0,4}$/.test(query) ? Number(query) : 1;
  if (page > 1 || query === "1") query = undefined;
  const rows = await db.get(
    "harbor_log",
    { room: group, kind: "fish", ...(query ? { item: query } : { user }) },
    { sort: { id: "desc" } }
  );
  const mine = rows.filter((x) => x.user === user);
  if (!query) {
    const names = [...new Set(mine.map((x) => x.item))];
    const available = mine.filter((x) => x.state === "bag");
    const pages = Math.max(1, Math.ceil(names.length / 24), Math.ceil(available.length / 8));
    if (page > pages) return "图鉴只有 " + pages + " 页。";
    const bag = available.slice((page - 1) * 8, page * 8);
    const species = names.slice((page - 1) * 24, page * 24).join("、");
    const next = page < pages ? " · 鱼类图鉴 " + (page + 1) : "";
    return `本群图鉴 · ${names.length} 种（卖出仍保留）· ${page}/${pages}${next}\n${species || (names.length ? "" : "先去钓鱼吧")}\n可用：${list(bag)}\n鱼类图鉴 鱼名 · 收藏/料理/捐鱼/送礼/委托 编号`;
  }
  if (!rows.length) return "本群尚未发现这种鱼。";
  const first = rows.at(-1)!;
  const marks = [...new Set(mine.map((x) => x.variant).filter(Boolean))];
  const max = (items: Entry[]) => items.reduce((n, x) => Math.max(n, x.size), 0);
  const lore =
    first.water === "近岸" ? "潮水退去时，在礁石间留下银色的尾迹。" : "相传只要有人记得昨夜的梦，它就不会游远。";
  return `${first.item} · ${first.water} · ${lore}\n群首次 ${dayOf(first)} · ${new Set(rows.map((x) => x.user)).size} 人发现 · 最长 ${max(rows)}cm\n${mine.length ? "我首次 " + dayOf(mine.at(-1)!) + " · 最长 " + max(mine) + "cm · " + (marks.join("、") || "普通") : "我还没钓到"}\n可用：${list(mine.filter((x) => x.state === "bag").slice(0, 10))}`;
}

function dayOf(row: Entry) {
  return moment(row.at).tz("Asia/Shanghai").format("YYYY-MM-DD HH:mm");
}

export function list(rows: Entry[]) {
  return rows.map((x) => `#${x.id} ${x.variant}${x.item} ${x.size}cm`).join("、") || "暂无";
}
