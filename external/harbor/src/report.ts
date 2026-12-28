import type {} from "@mrlingxd/koishi-plugin-renderer";
import { type Context, h, Universal } from "koishi";
import type {} from "koishi-plugin-cron";

import { day, type Entry, now, room, write } from "./model";

declare module "koishi" {
  interface Events {
    "harbor/comment"(data: string): Promise<string>;
  }
}

export function digest(rows: Entry[], names = new Map<string, string>()) {
  const fish = rows.filter((x) => x.kind === "fish");
  const longest = fish.reduce<Entry | undefined>(
    (best, entry) => (!best || best.size < entry.size ? entry : best),
    undefined
  );
  const count = (kind: Entry["kind"]) => rows.filter((x) => x.kind === kind).length;
  const fragments = new Set(rows.filter((x) => x.kind === "night").map((x) => x.item)).size;
  const ending =
    fragments >= 5
      ? "灯塔复明，鲸群归航"
      : fragments >= 2
        ? "雾里传来一声汽笛"
        : fragments
          ? "第一束光落在海图上"
          : "海图还在等待第一束光";
  const stats = [
    ["钓获", fish.length],
    ["腐烂", fish.filter((x) => x.quality === "rotten").length],
    ["早安", count("morning")],
    ["晚安", count("night")],
    ["搭子", count("pair")],
    ["委托", count("order")]
  ] as const;
  const owner = longest && names.get(longest.user);
  const record = longest
    ? `最长单尾 · ${longest.item} ${longest.size} cm${owner ? " · " + owner : ""}`
    : "本周还没有鱼上钩";
  const summary = stats.map(([key, value]) => key + " " + value).join("  /  ");
  return { stats, record, summary, ending: `${ending} · ${fragments}/7 碎片` };
}

export function card(data: ReturnType<typeof digest>, range: string, comment: string) {
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>
  *{box-sizing:border-box}body{margin:0;color:#113441;background:#fff7df;font:26px "PingFang SC","Noto Sans CJK SC",sans-serif}
  article{width:800px}header{background:#0b3445;color:#fff7df;position:relative;padding:48px 46px 104px;isolation:isolate}
  svg{position:absolute;inset:auto 0 0;z-index:-1}h1{font:700 62px "Songti SC","Noto Serif CJK SC",serif;margin:16px 0}
  small{font:20px monospace;letter-spacing:3px;color:#9ee1dc}dl{display:grid;grid-template-columns:repeat(3,1fr);margin:18px 46px}
  dl div{padding:18px 0;border-bottom:2px solid #ddceaa}dt{font-size:22px}dd{font:bold 50px monospace;margin:4px 0 0}
  p,footer{margin:0 46px;padding:10px 0 24px;line-height:1.6;overflow-wrap:anywhere}b{color:#ad4327}
  footer{font-size:22px;border-top:2px solid #113441;padding-top:20px}
  </style><article><header><small>HARBOR / ${h.escape(range)}</small><h1>本周潮汐信</h1>${h.escape(data.ending)}
  <svg viewBox="0 0 800 285" aria-hidden="true"><circle cx="678" cy="90" r="67" fill="#f7b959"/>
  <path d="M606 100L420 0H535L606 80" fill="#ffe7a1" opacity=".25"/><path fill="#f8e7c8" d="M594 107h37l16 112h-68z"/>
  <path fill="#dc5538" d="M589 145l46-17 4 26-54 20zM581 80l31-27 32 27zm5 22h53v12h-53z"/>
  <path fill="#ffda82" d="M599 81h27v21h-27z"/><path fill="#071e33" d="M480 248l87-54 107 6 89 58z"/>
  <path fill="#166375" d="M0 240Q160 182 366 227T800 209V285H0Z"/><path fill="#69c1bc" d="M0 251Q180 293 392 244T800 255V285H0Z"/>
  <path stroke="#fff7df" stroke-width="3" fill="none" d="M490 90q14-3 25 10 8-13 25-12M464 119q11-2 17 6 9-9 18-7"/></svg></header>
  <dl>${data.stats.map(([name, value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join("")}</dl>
  <p><b>${h.escape(data.record)}</b><br>${h.escape(comment)}</p><footer>下次靠岸　晚安 → 早安 → 钓鱼　 /　群梦境</footer></article></html>`;
}

export async function report(ctx: Context, group: string, auto = false) {
  const time = now();
  const start = time.clone().startOf("isoWeek");
  const rows = await ctx.database.get("harbor_log", { room: group, at: { $gte: start.toDate(), $lt: time.toDate() } });
  if (!rows.length) return auto ? null : "这周的群报我写完了标题，正文还得靠你们打卡、钓鱼";
  const range = start.format("MM.DD") + " — " + time.format("MM.DD HH:mm");
  const names = await ctx.database.get("harbor_display", { room: group });
  const data = digest(rows, new Map(names.map((x) => [x.user, x.nick])));
  const [[, caught], [, rotten], [, mornings], [, nights]] = data.stats;
  let comment = !caught
    ? "本周全群一致通过休渔决议。鱼投的票"
    : rotten > caught / 2
      ? "下周咱换个地方钓吧，这片海可能得先看保质期"
      : nights > mornings
        ? `晚安比早安多了 ${nights - mornings} 次，建议分几根鱼竿去被窝捞人`
        : mornings > nights
          ? "早安比晚安还多，你们是不是偷偷在别的群睡觉"
          : "这周钓上来的鱼里，暂时没有一条自称是自愿的";
  if (auto) {
    try {
      const note = await ctx.serial("harbor/comment", data.summary);
      if (note?.trim()) comment = note.trim().slice(0, 64);
    } catch (error) {
      ctx.logger.warn("群报短评不可用", error);
    }
  }
  if (ctx.renderer) {
    try {
      const buffer = await ctx.renderer.render_html(
        card(data, range, comment),
        process.cwd(),
        { width: 800, height: 680 },
        { type: "png", wait_time: 0, scale: 1 }
      );
      return h.image(buffer, "image/png");
    } catch (error) {
      ctx.logger.warn("群报图片不可用", error);
    }
  }
  return h.escape([range, data.ending, data.summary, data.record, comment].join("\n"));
}

export function reports(ctx: Context) {
  ctx
    .command("每周群报 [操作]", "看看这周的渔获、打卡和梦境结局")
    .alias("群报")
    .action(async ({ session }, arg) => {
      if (!session?.guildId || !session.channelId || session.isDirect) return "想看哪个群的周报，就去那个群发「群报」";
      const group = room(session.platform, session.guildId);
      if (!arg) return (await report(ctx, group)) ?? "";
      if (!["开启", "关闭"].includes(arg))
        return "发「每周群报」就能看\n管理员发「每周群报 开启」或「每周群报 关闭」管推送，周日 21 点发，AI 短评只用匿名统计";
      if (!session.event.member?.roles?.some((role) => ["admin", "owner"].includes(role.id)))
        return "推送得群主或管理员来改，你直接发「群报」就能看";
      if (arg === "关闭") await ctx.database.remove("harbor_report", group);
      else
        await ctx.database.upsert("harbor_report", [{ room: group, sid: session.bot.sid, channel: session.channelId }]);
      return arg === "开启" ? "好，周日 21 点我来发群报，AI 短评只用匿名统计" : "推送关了，想看的时候发「群报」就行";
    });

  ctx.cron("0 * * * *", async () => {
    const time = now();
    if (time.isoWeekday() !== 7 || time.hour() !== 21) return;
    for (const sub of await ctx.database.get("harbor_report", {})) {
      const bot = ctx.bots.find((b) => b.sid === sub.sid && b.status === Universal.Status.ONLINE);
      if (!bot) continue;
      try {
        const key = "weekly:" + day(time) + ":" + sub.room;
        const reserved = await write(ctx.database, [sub.room], async (db) => {
          if ((await db.get("harbor_receipt", key)).length) return false;
          await db.create("harbor_receipt", { key, at: new Date() });
          return true;
        });
        if (!reserved) continue;
        const message = await report(ctx, sub.room, true);
        if (message && (await ctx.database.get("harbor_report", sub)).length)
          await bot.sendMessage(sub.channel, message);
      } catch (error) {
        ctx.logger.warn("每周群报推送失败", error);
      }
    }
  });
}
