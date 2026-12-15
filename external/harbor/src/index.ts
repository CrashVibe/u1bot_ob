import type {} from "@u1bot/koishi-plugin-coin";
import { h, Service, type Context } from "koishi";
import { log, models, now, ranking, room, write, type DB } from "./model";
import { book, dream, goal, greet, land, list, sea } from "./sea";
import { preferences, social, useFish } from "./social";
import { reports } from "./report";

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
    const commands = [
      "群梦境",
      "今日海况",
      "鱼类图鉴",
      "我的成就",
      "群水族馆",
      "我的水族馆",
      "双人纪念馆",
      "榜单展示",
      "本周榜",
      "本月榜",
      "关系设置",
      "今日搭子",
      "群友关系",
      "群友图鉴",
      "默契测试",
      "约会",
      "双人钓鱼"
    ];
    for (const cmd of commands) {
      ctx.command(cmd + " [选项:text]", "渔港 · " + cmd).action(async ({ session }, arg) => {
        if (!session?.guildId || !session.userId || session.isDirect) return "请在群内使用。";
        const group = room(session.platform, session.guildId);
        const user = session.userId;
        if (cmd === "群梦境") return dream(db, group, user);
        if (cmd === "今日海况") return (await sea(db, group)).text + " · 今日委托：" + goal();
        if (cmd === "鱼类图鉴") return book(db, group, user, arg);
        if (cmd === "我的成就") return achievements(db, user, group);
        if (cmd === "榜单展示") {
          if (arg === "关闭") {
            await db.remove("harbor_display", { room: group, user });
            return "本群周期榜和群报不再显示你的昵称。";
          }
          if (arg !== "开启") return "「榜单展示 开启」同意在本群周期榜、群报纪录中显示当前昵称，默认关闭。";
          const nick = (session.event.member?.nick || session.event.user?.name || "").trim().slice(0, 12);
          if (!nick) return "未获取到昵称。";
          await db.upsert("harbor_display", [{ room: group, user, nick }]);
          return "已允许本群周期榜和群报展示昵称，随时可发「榜单展示 关闭」。";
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
                (rank < 0 ? " · 我未上榜" : ` · 我第 ${rank + 1} 名（${entries[rank]![1]} 次）`)
            );
          }
          return lines.join("\n") + "\n昵称默认隐藏 · 榜单展示 开启";
        }
        if (cmd === "双人纪念馆") {
          const rows = await db.get(
            "harbor_log",
            { room: group, kind: "duo", state: "done", $or: [{ user }, { peer: user }] },
            { limit: 10, sort: { id: "desc" } }
          );
          return rows.map((x) => x.day + " " + x.item).join("\n") || "试试「双人钓鱼」。";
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
          return cmd + " · 最长十二尾\n" + list(rows);
        }
        if (cmd === "双人钓鱼") {
          const [channel] = await db.get("channel", { platform: session.platform, id: session.channelId });
          if (channel && "fishing_switch" in channel && !channel.fishing_switch) return "本群已关闭钓鱼。";
        }
        return this.write([group], (tx) => social(tx, group, user, cmd, arg));
      });
    }
  }
}
