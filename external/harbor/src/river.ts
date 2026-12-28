import type { Context, Session } from "koishi";

import { carry, COLORS, cross, feature, type Keep, styleName, styleOf, TAILS, wildFor } from "./lineage";
import { day, type DB, now, type River, room, write } from "./model";

const dailyLimit = 4;
const noFish = "河里还没鱼。在这群钓过鱼的话，发「放流」就能起头。原鱼照样能卖。";
const closed = "这群关了钓鱼，暂时不能放流和接手。";

export async function collectStyle(db: DB, group: string, user: string, cm: number): Promise<string> {
  const code = styleOf(cm);
  const [album] = await db.get("harbor_album", { room: group, user }, ["styles"]);
  const styles = album?.styles ?? 0;
  if (styles & (1 << code)) return " · " + styleName(code);
  await db.upsert("harbor_album", [{ room: group, user, styles: styles | (1 << code) }]);
  return styles ? " · 新花色 " + styleName(code) : " · " + styleName(code) + "，记进「鱼谱」了";
}

function trait(fish: number, keep: Keep) {
  return feature(fish, keep) + (keep === "color" ? "色" : "");
}

async function fishingClosed(db: DB, session: Session) {
  const [channel] = await db.get("channel", { platform: session.platform, id: session.channelId });
  return channel && "fishing_switch" in channel && !channel.fishing_switch;
}

function preview(r: River) {
  const option = (keep: Keep) => {
    const next = cross(r.fish, r.wild, keep);
    return `${keep === "color" ? "传色" : "传尾"} ${r.turn}：你拿${styleName(next.mine)}，留下${styleName(next.river)}`;
  };
  const streak = r.keep ? `（${trait(r.fish, r.keep)}第 ${r.streak} 代）` : "";
  return `${styleName(r.fish)}${streak} × ${styleName(r.wild)}\n${option("color")}\n${option("tail")}`;
}

function albumText(styles: number, r?: River) {
  let count = 0;
  const rows = COLORS.map((color, index) => {
    const tails = TAILS.filter((_, i) => styles & (1 << (i * 5 + index)));
    count += tails.length;
    return color + "：" + (tails.join("、") || "—");
  });
  const best = r?.record ? `\n群纪录：${r.record}传了 ${r.best} 代` : "";
  const trail = r?.trail ? "\n最近几代：" + r.trail : "";
  return (
    (count ? `你的鱼谱 ${count}/25\n` + rows.join("\n") : "鱼谱还是空的。发「钓鱼」试试，也能接别人放的鱼。") +
    best +
    trail
  );
}

function status(r?: River) {
  const time = now();
  if (!r || r.until <= time.toDate()) return noFish;
  const remaining = dailyLimit - (r.day === day(time) ? r.used : 0);
  return preview(r) + (remaining ? `\n今天全群还剩 ${remaining} 手，得换个人接。` : "\n今天传满了，明天接着玩。");
}

type Action = "放流" | "传色" | "传尾";

async function play(db: DB, session: Session, group: string, user: string, action: Action, arg: string) {
  if (await fishingClosed(db, session)) return closed;
  const [r] = await db.get("harbor_river", { room: group });
  const time = now();
  const today = day(time);
  const current = r && r.until > time.toDate() ? r : undefined;
  const release = action === "放流";
  if (release && current) return "河里已经有一条啦。\n" + status(current);
  if (release && arg) return "直接发「放流」就行，放的是你在这群最后钓到的花色。";
  if (!release) {
    if (!current) return noFish;
    if (!arg) return status(current);
    if (arg.replace(/^#/, "") !== String(current.turn)) return "这手已经过去了。\n" + status(current);
  }
  const [prefs] = await db.get("harbor_social", { room: group, user });
  if (!prefs?.enabled) return "想接力，先发「关系设置 开启」。这个开关也管搭子和娶群友。单独集鱼谱不用开。";
  const [album] = await db.get("harbor_album", { room: group, user });
  if (current?.last === user) return "上一手就是你，得换个人接。";
  if (album?.day === today) return "今天那手用过了，明天再来。";
  if (album?.receipt && album.receipt === session.messageId) return "这条我收过了。";
  const used = r?.day === today ? r.used : 0;
  if (used >= dailyLimit) return "今天全群的四手都用完了，明天再来。";

  let fish: number;
  let keep: Keep | "" = "";
  let streak = 1;
  let styles = album?.styles ?? 0;
  let result: string;
  if (current) {
    keep = action === "传色" ? "color" : "tail";
    const next = cross(current.fish, current.wild, keep);
    fish = next.river;
    streak = carry(current.keep, current.streak, keep);
    result = `你收下了${styleName(next.mine)}。`;
    styles |= 1 << next.mine;
  } else {
    const [caught] = await db.get(
      "harbor_log",
      { room: group, user, kind: "fish" },
      {
        fields: ["size"],
        sort: { id: "desc" },
        limit: 1
      }
    );
    if (!caught) return "你还没在这群钓过鱼。先发「钓鱼」，等鱼上钩再放流。";
    fish = styleOf(caught.size);
    styles |= 1 << fish;
    result = "放好了，原鱼还在。下一位挑一条：";
  }
  const best = r?.best ?? 0;
  const row: River = {
    room: group,
    turn: (r?.turn ?? 0) + 1,
    fish,
    wild: wildFor(fish),
    keep,
    streak,
    best: Math.max(best, streak),
    record: keep && streak > best ? trait(fish, keep) : (r?.record ?? ""),
    trail: current ? [...current.trail.split(" → ").slice(-3), styleName(fish)].join(" → ") : styleName(fish),
    last: user,
    until: time.clone().add(48, "hours").toDate(),
    day: today,
    used: used + 1
  };
  await db.upsert("harbor_album", [{ room: group, user, styles, day: today, receipt: session.messageId || "" }]);
  await db.upsert("harbor_river", [row]);
  if (keep && streak > best && streak > 2) result += `${trait(fish, keep)}传了 ${streak} 代，破纪录了！`;
  if (row.used === dailyLimit) return `${result}\n河里留下${styleName(row.fish)}，今天四手传完了。`;
  return result + "\n" + preview(row);
}

export function registerRiver(ctx: Context) {
  ctx.cron("15 * * * *", async () => {
    await ctx.database.set("harbor_river", { until: { $lte: now().toDate() }, last: { $ne: "" } }, { last: "" });
  });
  ctx.on("guild-member-removed", async (session) => {
    if (session.guildId && session.userId) {
      await ctx.database.set(
        "harbor_river",
        { room: room(session.platform, session.guildId), last: session.userId },
        { last: "" }
      );
    }
  });
  ctx.guild().before("attach", (session) => {
    const { stripped } = session;
    if (stripped.content) stripped.content = stripped.content.replace(/^(\/?传[色尾])(?=#?\d+$)/, "$1 ");
  });
  for (const [name, description] of [
    ["放流", "把最近钓到的花色放进河里"],
    ["传色", "把颜色留在河里，自己拿另一条"],
    ["传尾", "把尾巴留在河里，自己拿另一条"],
    ["传家鱼", "看看河里是哪条鱼，该怎么接"],
    ["鱼谱", "翻自己的花色和本群传承纪录"]
  ] as const) {
    const args = name === "传尾" || name === "传色" ? " [回合:text]" : "";
    ctx.command(name + args, description, { captureQuote: false }).action(async ({ session }, arg) => {
      if (!session?.userId || !session.guildId || session.isDirect) return "去群里发吧，各群的鱼谱是分开的。";
      const group = room(session.platform, session.guildId);
      const user = session.userId;
      const db = ctx.database;
      if (name === "传家鱼" || name === "鱼谱") {
        const [r] = await db.get("harbor_river", { room: group });
        if (name === "传家鱼") {
          if (await fishingClosed(db, session)) return closed + "「鱼谱」还能看。";
          return (
            status(r) +
            "\n放流和接力先发「关系设置 开启」。一天一人一手，全群四手。两天没人接就散场。\n发「鱼谱」看收藏，自己也能钓齐。"
          );
        }
        const [album] = await db.get("harbor_album", { room: group, user });
        return albumText(album?.styles ?? 0, r);
      }
      return write(db, [group], (tx) => play(tx, session, group, user, name, arg?.trim() ?? ""));
    });
  }
}
