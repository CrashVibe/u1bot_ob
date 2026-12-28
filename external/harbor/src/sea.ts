import { $, Random } from "koishi";
import moment from "moment-timezone";

import { day, type DB, type Entry, log, now, room } from "./model";
import { collectStyle } from "./river";

const dreams: Record<string, string> = {
  生锈的钥匙: "钥匙上贴了张纸条：打不开的话，推一下",
  缺角的海图: "宝藏就在地图上画叉的地……哦，缺的就是那块",
  铜铃: "上面刻着「请勿设为起床铃」，看来有人试过了",
  一扇蓝门: "别人做梦捡钥匙，你直接把门卸下来了？",
  鲸骨罗盘: "它不指北，指着明天要赖床的那个人。哎，怎么转过来了",
  发光的船票: "票上写着「开船时间：自然醒」",
  灯塔的火种: "你把灯关了，它又给你点上了"
};
const pieces = Object.keys(dreams);
const waters = ["沉钟湾", "星屑礁", "倒影湖"];
const rare = ["钟声鳐", "星砂鲤", "镜月鳗"];
const specialLore = new Map([
  ["钟声鳐", "沉钟湾的钟早就没了。后来才发现，是它每天准点撞一下船底"],
  ["星砂鲤", "别人许愿等流星，它一甩尾巴，整片海都在许愿"],
  ["镜月鳗", "第一次捞它捞了个空。第二次我学聪明了，捞倒影"],
  ["双月鲸", "一声晚安，一声早安。它分不清是谁喊的，干脆把两个月亮都带来了"]
]);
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
    ? (relay ? "你们接上了！" : "门开了，") + "今天能去" + water
    : nights.length
      ? "就差一声「早安」了"
      : "先在近岸钓吧，说过「晚安」再接上「早安」就能开门";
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
  if (item) return `\n梦里捡到「${item}」· ${dreams[item]}\n醒了发「早安」开门`;
  const state = await sea(db, group, date);
  if (!state.open) return "\n今晚说声「晚安」，我给你留个梦";
  return state.relay
    ? "\n两个人的梦串台了，双月遗迹开了！发「钓鱼」找双月鲸"
    : `\n昨晚的你给今天的你开了门。去${state.water}「钓鱼」吧`;
}

export async function dream(db: DB, group: string, user: string) {
  const date = day(now().add(now().hour() >= 18 ? 1 : 0, "day"));
  const state = await sea(db, group, date);
  const history = await db.get("harbor_log", { room: group, user, kind: "night" }, ["item"]);
  const collection = [...new Set(history.map((x) => x.item))];
  const today = [...new Set(state.nights.map((x) => x.item))];
  return `${date} 的梦 · ${today.join("、") || "还没有碎片"}\n${state.text}\n你收集的碎片 ${collection.length}/${pieces.length}：${collection.join("、") || "无"}`;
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
  if (!previous.length) tips.push("群里头一条！这页图鉴是你开的");
  else if (!personal) tips.push("你的图鉴里又多了一种鱼");
  else if (personal.size < fish.length) tips.push(`比你之前的纪录长了 ${fish.length - personal.size}cm`);
  if (variant) tips.push("夜光变种，关灯也能找到它");
  if (completed) {
    const prize = state.event === "巨物拉扯" ? "巨鳍" : state.event === "漂流瓶" ? "远方来信" : "古船锚";
    await db.set("harbor_log", result.id, { variant: [variant, prize].filter(Boolean).join("·") });
    tips.push(`刚好第五竿！${state.event}收工，「${prize}」印记归你了`);
  }
  if (!completed && !personal) tips.push("发「鱼类图鉴」看看");
  else if (!tips.length && state.count % 5 === 3) tips.push("就差一竿了，谁来收尾");
  else if (!tips.length && state.count % 5 === 1) tips.push("发「委托」看看今天要什么鱼");
  const progress = completed ? "" : ` · ${state.event} ${(state.count + 1) % 5}/5`;
  const style = await collectStyle(db, group, user, fish.length);
  return `\n${state.water} · #${result.id}${progress}${style}${tips.length ? "\n" + tips.join("，") : ""}`;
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
    if (!mine.length) return "这本图鉴目前只有封面，作者是你\n在群里发「钓鱼」写第一页";
    const names = [...new Set(mine.map((x) => x.item))];
    const available = mine.filter((x) => x.state === "bag");
    const pages = Math.max(1, Math.ceil(names.length / 24), Math.ceil(available.length / 8));
    if (page > pages) return `这本图鉴只有 ${pages} 页，再翻就到封底了`;
    const bag = available.slice((page - 1) * 8, page * 8);
    const species = names.slice((page - 1) * 24, page * 24).join("、");
    const next = page < pages ? " · 鱼类图鉴 " + (page + 1) : "";
    return `你在这个群钓到过 ${names.length} 种鱼，卖掉也算 · ${page}/${pages}${next}${species ? "\n" + species : ""}\n可用：${list(bag)}\n查详情发「鱼类图鉴 鱼名」\n收藏、料理、捐鱼、送礼或委托，后面加编号，每次用掉一条`;
  }
  if (!rows.length) return "群里还没人钓到过这个名字的鱼，看看鱼名对不对";
  const first = rows.at(-1)!;
  const marks = [...new Set(mine.map((x) => x.variant).filter(Boolean))];
  const max = (items: Entry[]) => items.reduce((n, x) => Math.max(n, x.size), 0);
  const lore =
    specialLore.get(first.item) ??
    (first.water === "近岸" ? "退潮以后，礁石边那道银线就是它留下的" : "听说只要有人记得昨晚的梦，它就游不远");
  return `${first.item} · ${first.water} · ${lore}\n群里第一次钓到它是 ${dayOf(first)} · ${new Set(rows.map((x) => x.user)).size} 人发现 · 最长 ${max(rows)}cm\n${mine.length ? "你第一次钓到它是 " + dayOf(mine.at(-1)!) + " · 最长 " + max(mine) + "cm · " + (marks.join("、") || "普通") : "你还没钓到过它"}\n可用：${list(mine.filter((x) => x.state === "bag").slice(0, 10))}`;
}

function dayOf(row: Entry) {
  return moment(row.at).tz("Asia/Shanghai").format("YYYY-MM-DD HH:mm");
}

export function list(rows: Entry[]) {
  return rows.map((x) => `#${x.id} ${x.variant}${x.item} ${x.size}cm`).join("、") || "暂无";
}
