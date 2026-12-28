import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";

import Postgres from "@koishijs/plugin-database-postgres";
import { Bot, Context, h, type Session, Universal } from "koishi";
import moment from "moment-timezone";

import Coin from "../../coin/src";
import * as Fishing from "../../fishing/src";
import { save_fish } from "../../fishing/src/services";
import { FishQuality } from "../../fishing/src/types";
import Fortune from "../../fortune/src";
import { get_user_fortune, get_user_luck_star } from "../../fortune/src/services";
import { settle } from "../../leaderboard-reward/src";
import Renderer from "../../renderer/src";
import * as Sleep from "../../sleep/src";
import { get_morning, get_night } from "../../sleep/src/services";
import * as Waifu from "../../waifu/src";
import { select_waifu } from "../../waifu/src/handlers";
import Harbor from "../src";
import { day, now } from "../src/model";
import { card, digest, report } from "../src/report";
import { sea } from "../src/sea";

import { checkRiver } from "./river";

const ctx = new Context();
const group = "milky:100";
const calls: string[] = [];
const crons: [string, () => Promise<void>][] = [];
const session = (userId: string) =>
  ({
    userId,
    platform: "milky",
    guildId: "100",
    channelId: "100",
    messageId: "1",
    event: { member: { roles: [], nick: "测试<用户>" } },
    elements: [h.at("22")],
    bot: { sid: "milky:1", getGuildMember: async () => ({ nick: "乙" }) }
  }) as unknown as Session;
async function run() {
  const password = process.env.HARBOR_TEST_PASSWORD;
  assert(password && process.env.PGPORT && process.env.PGDATABASE === "harbor_check");
  ctx.plugin(Postgres, {
    host: "127.0.0.1",
    port: Number(process.env.PGPORT),
    user: "postgres",
    password,
    database: "harbor_check"
  });
  ctx.provide("cron", (expr: string, action: () => Promise<void>) => {
    crons.push([expr, action]);
  });
  ctx.provide("redis", {
    client: {
      ZINCRBY: async (key: string) => {
        calls.push(key);
      },
      ZADD: async () => {},
      EXPIRE: async () => {}
    }
  });
  ctx.plugin(Coin);
  ctx.plugin(Renderer);
  ctx.plugin(Harbor);
  ctx.plugin(Sleep);
  ctx.plugin(Fishing);
  ctx.plugin(Fortune);
  ctx.plugin(Waifu, { ...Waifu.Config(null), successRate: 100, atSuccessRate: 100, divorceCooldown: 0 });
  await ctx.start();
  const db = ctx.database;
  await db.prepared();
  assert(ctx.harbor && ctx.coin && ctx.renderer && ctx.fortune);
  const cmd = async (user: string, name: string, ...args: string[]) => {
    const command = ctx.$commander.get(name);
    assert(command, name);
    return String(await command.execute({ session: session(user), args }));
  };
  class TestBot extends Bot<Context> {
    override async dispose() {
      // 旧版 Satori 可能比测试机器人先卸载 bots。
      if (this.ctx.bots) await super.dispose();
    }
  }
  const bot = new TestBot(ctx, {}, "milky");
  bot.user = { id: "301" };
  bot.getGuildMember = async (_guild, id) => ({ nick: "群友" + id, user: { id } });
  bot.getGuildMemberList = async () => ({ data: [{ user: { id: "399" } }] });
  let message = 0;
  const receive = async (content: string, user = "303") => {
    const s = bot.session({
      type: "message",
      user: { id: user },
      guild: { id: "302" },
      channel: { id: "302", type: 0 },
      message: { id: String(++message), content }
    });
    s.content = content;
    const output: string[] = [];
    bot.sendMessage = async (_id, value) => {
      output.push((await s.transform(h.normalize(value))).join(""));
      return ["1"];
    };
    const done = new Promise<void>((resolve) => ctx.once("middleware", () => resolve()));
    ctx.emit(s, "message", s);
    await done;
    return output.join("");
  };
  const date = now().format("YYYY-MM-DD");
  const clock = (hour: number, offset = 0) => {
    const stamp = moment.tz(date, "Asia/Shanghai").add(offset, "day").hour(hour).valueOf();
    moment.now = () => stamp;
  };
  const config = Sleep.Config(null);
  clock(23, -1);
  const night = await get_night(ctx, config, "11", "100");
  assert.match(night, /梦里捡到「.+」.+\n.*「早安」/);
  assert.doesNotMatch(night, /undefined/);
  assert.doesNotMatch(await get_night(ctx, config, "11", "100"), /梦里捡到/);
  clock(7);
  assert.match(await get_morning(ctx, config, "11", "100"), /睡了 8小时.*连续打卡 1 天/);
  assert((await sea(db, group)).open);
  assert(!(await sea(db, group)).relay);
  const results = await Promise.all([1, 2].map(() => get_morning(ctx, config, "22", "100")));
  assert.equal(results.filter((x) => x.includes("连续打卡 1 天")).length, 1);
  assert(!results.some((x) => x.includes("睡了")));
  assert((await sea(db, group)).relay);
  assert(!(await sea(db, "milky:200")).open);
  const groupRow = (await db.get("sleep_group", "100"))[0]!;
  assert.equal(groupRow.night_count, 1);
  assert.equal(groupRow.morning_count, 2);
  clock(7, 1);
  assert.match(await get_morning(ctx, config, "11", "100"), /连续打卡 2 天/);
  assert.equal((await db.get("sleep_user", "11"))[0]!.total_sleep_time, 8 * 3600);
  clock(7);
  await db.create("fortune", { user: "11", date: now().subtract(1, "day").toDate(), luckid: "1" });
  assert.equal(await get_user_luck_star(ctx, "11"), null);
  await db.set("fortune", "11", { date: now().toDate() });
  assert.equal(await get_user_luck_star(ctx, "11"), 1);
  const draws = await Promise.all([1, 2].map(() => get_user_fortune(ctx, { timezone: "Asia/Shanghai" }, "77")));
  assert.equal(draws.filter((x) => x.checkin.shouldReward).length, 1);
  assert.deepEqual(draws[0]!.fortune, draws[1]!.fortune);
  assert.equal(await ctx.coin.getCoin("77"), draws[0]!.checkin.reward + draws[1]!.checkin.reward);
  clock(1, 1);
  assert.equal(await get_user_luck_star(ctx, "77"), null);
  clock(7);
  assert.match(await receive("早安！"), /连续打卡 1 天/);
  assert.equal(await receive("早安以外的闲聊"), "");
  assert.match(await receive("今日海况"), /委托/);
  console.log("PASS 跨夜、独立早安、并发防重、连续天数、跨群、梦境与运势");

  const mention = h.at("304", { name: "MrlingXD" });
  const otherMention = h.at("305", { name: "乙" });
  assert.match(await receive("娶群友" + mention), /群友304/);
  assert.match(await receive("娶群友 " + otherMention), /群友305/);
  assert.match(await receive("娶群友@MrlingXD"), /群成员/);
  assert.match(await receive("娶群友 @MrlingXD"), /群成员/);
  assert.match(await receive("娶群友" + h.at("301")), /月老/);
  assert.match(await receive("娶群友" + h("at", { type: "all" })), /群成员/);
  assert.match(await receive(h.at("301") + " 娶群友" + mention), /结婚证/);
  assert.match(await receive("娶群友" + mention + otherMention), /一次/);
  const divorceReply = await receive("离婚" + mention);
  assert(Waifu.Config(null).divorceMessages.some((line) => divorceReply.endsWith(line)));
  assert.match(await receive("离婚@乙"), /群成员/);
  assert.equal(await receive("刚才说娶群友" + otherMention), "");
  const active = await db.get("waifu_relationships", { group_id: "302", is_married: true });
  assert.deepEqual(
    active.map((x) => x.waifu_id),
    ["305"]
  );
  assert.match(await receive("娶群友"), /群友399/);
  console.log("PASS 群内紧贴和空格 @、纯文本、机器人、多目标和离婚");

  assert.match(await cmd("11", "今日搭子"), /自愿[\s\S]*关系设置 开启/);
  assert.match(await cmd("11", "关系设置"), /清除.*礼物.*不退回背包/);
  assert.match(await cmd("11", "我的水族馆"), /收藏 编号/);
  for (const id of ["11", "22"]) await cmd(id, "关系设置", "开启");
  const queue = await Promise.all([1, 2].map(() => cmd("11", "今日搭子")));
  assert(queue.some((line) => line.includes("1/2")));
  assert(queue.some((line) => line.includes("队尾")));
  assert.equal((await db.get("harbor_log", { kind: "queue" })).length, 1);
  await Promise.all(["11", "22"].map((id) => cmd(id, "今日搭子")));
  assert.equal((await db.get("harbor_log", { kind: "pair" })).length, 1);
  assert.match(await cmd("11", "默契测试", "A"), /等搭子/);
  assert.match(await cmd("22", "默契测试", "A"), /满分.*日出/);
  for (const name of ["约会", "双人钓鱼"]) {
    await cmd("11", name);
    const result = await cmd("22", name);
    assert(result && result !== "undefined");
    assert.equal(await cmd("11", name), result);
  }
  const waifu = { ...Waifu.Config(null), successRate: 100, atSuccessRate: 100 };
  await select_waifu(ctx, session("11"), waifu, "22");
  assert.match(await cmd("22", "群友图鉴"), /结缘 1/);
  const cast = async (length: number, user = "11", guildId = "100") => {
    const s = session(user);
    Object.defineProperty(s, "guildId", { value: guildId });
    const { hint } = await save_fish(
      ctx,
      s,
      { name: "鲫鱼", length, quality: FishQuality.common },
      Fishing.Config(null)
    );
    return Number(hint.match(/#(\d+)/)?.[1]);
  };
  const first = await cast(20);
  assert(calls.some((key) => key.includes("rank:100:count")));
  const second = await cast(30);
  const third = await cast(31);
  const fourth = await cast(40);
  const fifth = await cast(50);
  assert.equal((await db.get("harbor_log", fifth))[0]!.item, "双月鲸");
  assert.match(await cmd("11", "送礼", String(first)), /搭子/);
  assert.match(await cmd("22", "我的水族馆"), /20cm/);
  const concurrent = await Promise.all(["捐鱼", "料理"].map((name) => cmd("11", name, String(second))));
  assert.equal(concurrent.filter((x) => x.includes("没找到")).length, 1);
  assert.match(await cmd("11", "收藏", String(third)), /水族馆/);
  assert.match(await cmd("11", "料理", String(fourth)), /菜谱/);
  const sixth = await cast(Number(day().slice(-2)) % 2 ? 20 : 30);
  assert.match(await cmd("11", "委托", String(sixth)), /勋章/);
  assert.match(await cmd("11", "委托", String(fifth)), /已经交过/);
  const sale = await Promise.all([1, 2].map(() => cmd("11", "卖鱼", "全部")));
  assert.equal(sale.filter((x) => x.includes("卖掉")).length, 1);
  assert.equal(await ctx.coin.getCoin("11"), 5);
  assert.match(await cmd("11", "背包"), /一条鱼都没有/);
  assert.match(await cmd("11", "次元币"), /5 次元币/);
  assert.match(await cmd("11", "购买", "保护绳"), /保护绳.*次元币.*不够/);
  assert.equal(await ctx.coin.getCoin("11"), 5);
  assert.match(await cmd("11", "鱼类图鉴", "双月鲸"), /50cm/);
  assert.match(await cmd("11", "捐鱼", String(fifth)), /没找到/);
  await ctx.harbor.log(db, "other:200", "11", "fish", { item: "别的平台", size: 999 });
  assert.match(await ctx.harbor.lookup("milky", "11", "query_wallet"), /5 次元币/);
  assert.match(await ctx.harbor.lookup("milky", "11", "query_achievements"), /港口勋章 1/);
  assert.match(await ctx.harbor.lookup("milky", "11", "query_events"), /委托/);
  assert.match(await ctx.harbor.lookup("milky", "11", "query_sleep"), /打卡间隔 480/);
  assert.match(await ctx.harbor.lookup("milky", "11", "query_fishing"), /6 条/);
  assert.equal(await ctx.harbor.lookup("other", "11", "query_wallet"), "");
  moment.now = () => Date.now();
  assert(!(await cmd("11", "本周榜")).includes("测试"));
  await cmd("11", "榜单展示", "开启");
  assert.match(await cmd("11", "本周榜"), /测试&lt;用户&gt;/);
  await cmd("11", "榜单展示", "关闭");
  assert(!(await cmd("11", "本周榜")).includes("测试"));
  clock(7);
  assert.match(await cmd("11", "关系设置", "关闭"), /清除.*礼物.*不退回背包/);
  assert.match(await cmd("22", "群友图鉴"), /还没有/);
  assert.match(await select_waifu(ctx, session("11"), waifu), /退出/);
  console.log("PASS 首钓日榜、限定鱼、图鉴、双人玩法、送礼、委托、并发消费与卖鱼、隐私退出");
  const x = await cast(100, "66", "100");
  await Promise.all([cmd("66", "捐鱼", String(x)), cmd("66", "卖鱼", "全部")]);
  const status = (await db.get("harbor_log", x))[0]!.state;
  assert(["public", "sold"].includes(status));
  assert.equal(await ctx.coin.getCoin("66"), status === "sold" ? 10 : 0);
  const end = now().startOf("isoWeek");
  const start = end.clone().subtract(1, "week");
  for (const [user, at] of [
    ["33", start],
    ["44", start.clone().subtract(1, "second")],
    ["55", end]
  ] as const) {
    await ctx.harbor.log(db, group, user, "fish", { at: at.toDate() });
  }
  await Promise.all([1, 2].map(() => settle(ctx, "isoWeek")));
  assert.equal(await ctx.coin.getCoin("33"), 500);
  assert.equal(await ctx.coin.getCoin("44"), 0);
  assert.equal(await ctx.coin.getCoin("55"), 0);
  await assert.rejects(
    ctx.harbor.write(["rollback"], async (tx) => {
      await ctx.coin.adjustCoin("33", 25, "rollback", tx);
      throw new Error("rollback");
    })
  );
  assert.equal(await ctx.coin.getCoin("33"), 500);
  const month = now().startOf("month").subtract(3, "months");
  await ctx.harbor.log(db, group, "88", "morning", { at: month.toDate() });
  await settle(ctx, "month", month.clone().add(1, "month"));
  await settle(ctx, "month", month.clone().add(1, "month"));
  assert.equal(await ctx.coin.getCoin("88"), 800);
  console.log("PASS 周期边界、重复结算、事务回滚");
  assert.match(await cmd("11", "每周群报", "开启"), /管理员/);
  assert.equal((await db.get("harbor_report", {})).length, 0);
  moment.now = () => Date.now();
  const image = await report(ctx, group);
  assert(image && typeof image !== "string");
  const png = Buffer.from(String(image.attrs.src).split(",")[1]!, "base64");
  assert.equal(png.subarray(1, 4).toString(), "PNG");
  assert(!card(digest([]), "test", "<script>alert(1)</script>").includes("<script>"));
  if (process.env.HARBOR_CARD) writeFileSync(process.env.HARBOR_CARD, png);
  const admin = session("99");
  Object.assign(admin.event.member!, { roles: [{ id: "admin" }] });
  const send = (arg: string) => ctx.$commander.get("每周群报")!.execute({ session: admin, args: [arg] });
  await send("开启");
  assert.equal((await db.get("harbor_report", {})).length, 1);
  const sunday = now().isoWeekday(7).hour(21).minute(0).valueOf();
  moment.now = () => sunday;
  const pushed: string[] = [];
  const reporter = {
    sid: "milky:1",
    status: Universal.Status.OFFLINE,
    sendMessage: async (channel: string) => pushed.push(channel)
  };
  ctx.bots.push(reporter as unknown as Session["bot"]);
  const tick = crons.find(([expr]) => expr === "0 * * * *")![1];
  const prompts: string[] = [];
  ctx.on("harbor/comment", async (summary) => {
    prompts.push(summary);
    return "测试短评";
  });
  await tick();
  assert.equal(pushed.length, 0);
  reporter.status = Universal.Status.ONLINE;
  await Promise.all([tick(), tick()]);
  assert.deepEqual(pushed, ["100"]);
  assert.equal(prompts.length, 1);
  assert.match(prompts[0]!, /^钓获 \d+ +\/ +腐烂 \d+ +\/ +早安 \d+ +\/ +晚安 \d+ +\/ +搭子 \d+ +\/ +委托 \d+$/);
  ctx.bots.pop();
  await send("关闭");
  assert.equal((await db.get("harbor_report", {})).length, 0);
  console.log("PASS 群报权限、真实 Chromium PNG、匿名短评、模拟定时推送防重", png.length);
  await checkRiver(ctx, clock);

  clock(13);
  await cast(11, "303", "302");
  await receive("关系设置 开启");
  await receive("关系设置 开启", "309");
  assert.match(await receive("放流"), /月白燕尾/);
  assert.match(await receive("传家鱼"), /传尾 1/);
  assert.equal(await receive("今天传色1吗", "309"), "");
  assert.match(await receive("传尾", "309"), /传尾 1/);
  assert.match(await receive("传尾1", "309"), /传尾 2/);
  assert.match(await receive("鱼谱", "309"), /1\/25/);
  const [activeRiver] = await db.get("harbor_river", "milky:302");
  assert.equal(activeRiver?.turn, 2);
  assert.equal(activeRiver?.last, "309");
  await cast(17, "309", "302");
  assert.equal((await db.get("harbor_album", { room: "milky:302", user: "309" }))[0]?.day, day());
  clock(14, 2);
  await crons.find(([expr]) => expr === "15 * * * *")![1]();
  assert.equal((await db.get("harbor_river", "milky:302"))[0]?.last, "");
  console.log("PASS 群消息解析、无号查看、紧贴回合号、旁聊不触发");
}
run()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => ctx.stop());
