import type {} from "@u1bot/koishi-plugin-coin";
import { type Context, h, Service } from "koishi";

import { type DB, log, models, now, ranking, room, write } from "./model";
import { reports } from "./report";
import { registerRiver } from "./river";
import { book, dream, goal, greet, land, list, sea } from "./sea";
import { preferences, social, useFish } from "./social";

export const name = "harbor";
declare module "koishi" {
  interface Context {
    harbor: Harbor;
  }
}

async function achievements(db: DB, user: string, group?: string) {
  const rows = await db.get(
    "harbor_log",
    { user, room: group ?? /^milky:/, kind: ["fish", "night", "order", "cook"] },
    ["kind", "item", "variant"]
  );
  const unique = (kind: string) => new Set(rows.filter((x) => x.kind === kind).map((x) => x.item));
  const recipes = [...unique("cook")];
  return `鱼类 ${unique("fish").size} 种 · 梦境碎片 ${unique("night").size}/7 · 印记 ${rows.filter((x) => x.variant).length} · 港口勋章 ${rows.filter((x) => x.kind === "order").length}\n菜谱：${recipes.slice(-5).join("、") || "暂无"}`;
}

export default class Harbor extends Service {
  static inject = {
    database: { required: true },
    coin: { required: true },
    cron: { required: true },
    renderer: { required: false }
  };
  constructor(ctx: Context) {
    super(ctx, "harbor");
    models(ctx);
  }
  today() {
    return now().startOf("day").toDate();
  }
  room = room;
  greet = greet;
  log = log;
  land = land;
  useFish = useFish;
  preferences = preferences;
  ranking = ranking;
  write<T>(keys: string[], action: (db: DB) => Promise<T>) {
    return write(this.ctx.database, keys, action);
  }

  async lookup(platform: string, user: string, tool: string) {
    if (platform !== "milky" || !user) return "";
    const db = this.ctx.database;
    if (tool === "query_wallet") return "你的余额：" + (await this.ctx.coin.getCoin(user)) + " 次元币";
    if (tool === "query_achievements") return achievements(db, user);
    if (tool === "query_events") return "今日委托：交一条" + goal() + "的鱼。群内发「今日海况」查看本群进度。";
    if (tool === "query_sleep") {
      const rows = await db.get(
        "harbor_log",
        { user, room: /^milky:/, kind: ["night", "morning"], at: { $gte: now().subtract(7, "days").toDate() } },
        { sort: { id: "desc" } }
      );
      const last = rows.find((x) => x.kind === "morning" && x.size > 0);
      return `最近七天早安 ${rows.filter((x) => x.kind === "morning").length} 次，晚安 ${rows.filter((x) => x.kind === "night").length} 次。${last ? "最近配对的打卡间隔 " + Math.floor(last.size / 60) + " 分钟。" : "没有可计算的打卡间隔。"}`;
    }
    if (tool === "query_fishing") {
      const rows = await db.get("harbor_log", { user, room: /^milky:/, kind: "fish" }, ["size", "item"]);
      return `图鉴上线后钓获 ${rows.length} 条，${new Set(rows.map((x) => x.item)).size} 种，最长单条 ${rows.reduce((n, x) => Math.max(n, x.size), 0)}cm。`;
    }
    return "";
  }

  start() {
    const ctx = this.ctx;
    const db = ctx.database;
    reports(ctx);
    registerRiver(ctx);
    const commands = {
      群梦境: "看看昨晚全群做的梦拼起来是什么",
      今日海况: "看今天去哪钓、交什么鱼，还差几竿出印记",
      鱼类图鉴: "查鱼的编号、初见和最长纪录，卖掉也算",
      我的成就: "翻翻你的勋章、菜谱、印记和梦境碎片",
      群水族馆: "看全群捐的鱼，不收门票",
      我的水族馆: "看自己收藏的鱼和搭子送的礼物",
      双人纪念馆: "重温你和搭子的合钓战绩",
      榜单展示: "周榜、月榜和群报要不要署名，你说了算",
      本周榜: "从周一起，谁起得勤，谁钓得勤",
      本月榜: "从月初算起，查本群早安和钓鱼排名",
      关系设置: "开关搭子、娶群友和传家鱼接力",
      今日搭子: "找个搭子，两个人都排队才开局",
      群友关系: "翻翻你跟群友的旧账，只算一起玩的那种",
      群友图鉴: "看看谁跟你从初遇玩成了老搭档",
      默契测试: "两个人各选一次，禁止串供",
      约会: "你和搭子各发一次，剩下的交给剧情",
      双人钓鱼: "搭子各甩一竿，纪念鱼只展不卖"
    };
    for (const [cmd, description] of Object.entries(commands)) {
      ctx.command(cmd + " [选项:text]", description).action(async ({ session }, arg) => {
        if (!session?.guildId || !session.userId || session.isDirect) return "这个得在群里玩，去群里发给我吧";
        const group = room(session.platform, session.guildId);
        const user = session.userId;
        if (cmd === "群梦境") return dream(db, group, user);
        if (cmd === "今日海况") return (await sea(db, group)).text + " · 今日委托：" + goal();
        if (cmd === "鱼类图鉴") return book(db, group, user, arg);
        if (cmd === "我的成就") return achievements(db, user, group);
        if (cmd === "榜单展示") {
          if (arg === "关闭") {
            await db.remove("harbor_display", { room: group, user });
            return "关好了，以后这个群的周榜、月榜和群报都不写你的昵称";
          }
          if (arg !== "开启") return "默认不署名。想在这个群的周榜、月榜和群报上用现在的昵称，就发「榜单展示 开启」";
          const nick = (session.event.member?.nick || session.event.user?.name || "").trim().slice(0, 12);
          if (!nick) return "我没读到你的昵称，这次没改";
          await db.upsert("harbor_display", [{ room: group, user, nick }]);
          return "好，这个群的周榜、月榜和群报会写上你的昵称\n不想显示了就发「榜单展示 关闭」";
        }
        if (cmd === "本周榜" || cmd === "本月榜") {
          const start = now()
            .startOf(cmd === "本周榜" ? "isoWeek" : "month")
            .toDate();
          const end = new Date();
          const names = new Map((await db.get("harbor_display", { room: group })).map((x) => [x.user, x.nick]));
          const lines = [];
          for (const kind of ["fish", "morning"] as const) {
            const entries = await ranking(db, kind, start, end, group);
            const rank = entries.findIndex(([id]) => id === user);
            lines.push(
              (kind === "fish" ? "钓鱼" : "早安") +
                "前三：" +
                (entries
                  .slice(0, 3)
                  .map(([id, n]) => (names.has(id) ? h.escape(names.get(id)!) + " " : "") + n)
                  .join(" / ") || "暂无") +
                (rank < 0 ? " · 你还没上榜" : ` · 你第 ${rank + 1} 名（${entries[rank]![1]} 次）`)
            );
          }
          return (
            lines.join("\n") + (names.has(user) ? "\n想隐藏昵称就发「榜单展示 关闭」" : "\n想署名就发「榜单展示 开启」")
          );
        }
        if (cmd === "双人纪念馆") {
          const rows = await db.get(
            "harbor_log",
            { room: group, kind: "duo", state: "done", $or: [{ user }, { peer: user }] },
            { limit: 10, sort: { id: "desc" } }
          );
          return (
            rows.map((x) => x.day + " " + x.item).join("\n") ||
            "馆里目前只有开馆剪彩用的剪刀\n和搭子各发一次「双人钓鱼」试试"
          );
        }
        if (cmd === "群水族馆" || cmd === "我的水族馆") {
          const rows = await db.get(
            "harbor_log",
            {
              room: group,
              kind: "fish",
              ...(cmd === "群水族馆"
                ? { state: "public" }
                : {
                    $or: [
                      { state: "tank", user },
                      { state: "gift", peer: user }
                    ]
                  })
            },
            { sort: { size: "desc" }, limit: 12 }
          );
          if (!rows.length)
            return cmd === "群水族馆"
              ? "目前唯一的展品是水，免门票\n从「鱼类图鉴」挑一条，发「捐鱼 编号」就能添条鱼"
              : "你这缸水养得不错。鱼呢？\n从「鱼类图鉴」挑一条，发「收藏 编号」放进来";
          return cmd + " · 按个头排，最多看 12 条\n" + list(rows);
        }
        if (cmd === "双人钓鱼") {
          const [channel] = await db.get("channel", { platform: session.platform, id: session.channelId });
          if (channel && "fishing_switch" in channel && !channel.fishing_switch)
            return "这个群把钓鱼关了，得找管理员打开";
        }
        return this.write([group], (tx) => social(tx, group, user, cmd, arg));
      });
    }
  }
}
