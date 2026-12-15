import "@u1bot/koishi-plugin-coin";

import { createHash } from "crypto";

import type Fortune from ".";
import type { Context } from "koishi";
import moment from "moment-timezone";

import fortuneData from "./fortune_data.json";

export interface FortuneInfo {
  运势: string;
  星级: string;
  签文: string;
  解签: string;
}

// 将 fortuneData 类型断言为支持字符串索引的类型
const fortuneDataMap = fortuneData as Record<string, FortuneInfo>;

export interface CheckinResult {
  shouldReward: boolean;
  stars: number;
  streak: number;
  reward: number;
  baseReward: number;
  streakBonus: number;
}

export async function get_user_luck_star(
  ctx: Context,
  user: string,
  timezone = "Asia/Shanghai"
): Promise<number | null> {
  const [result] = await ctx.database.get("fortune", user);
  if (!result) return null;
  const [checkin] = await ctx.database.get("fortune_checkin", user);
  const date = checkin?.last_date || moment(result.date).tz(timezone).format("YYYY-MM-DD");
  if (date !== moment().tz(timezone).format("YYYY-MM-DD")) return null;
  const fortune = fortuneDataMap[result.luckid];
  return fortune ? fortune.星级.split("★").length - 1 : null;
}

export async function get_user_fortune(
  ctx: Context,
  config: Fortune.Config,
  user: string
): Promise<{ fortune: FortuneInfo; checkin: CheckinResult }> {
  return ctx.database.transact(async (db) => {
    await db.upsert("fortune_checkin", [{ user }]);
    const [record] = await db.get("fortune_checkin", user);
    if (!record) throw new Error("未找到签到记录");
    const today = moment().tz(config.timezone);
    const date = today.format("YYYY-MM-DD");
    const [row] = await db.get("fortune", user);
    const cached = row && date === record.last_date && fortuneDataMap[row.luckid];
    if (cached) {
      const stars = cached.星级.split("★").length - 1;
      return {
        fortune: cached,
        checkin: { shouldReward: false, stars, streak: record.streak, reward: 0, baseReward: 0, streakBonus: 0 }
      };
    }
    const { id, fortune } = random_fortune();
    const stars = fortune.星级.split("★").length - 1;
    await db.upsert("fortune", [{ user, luckid: id, date: today.toDate() }]);
    const shouldReward = date !== record.last_date;
    const consecutive = record.last_date === today.clone().subtract(1, "day").format("YYYY-MM-DD");
    const streak = shouldReward ? (consecutive ? Math.min(record.streak + 1, 30) : 1) : record.streak;
    const baseReward = shouldReward ? stars * 15 : 0;
    const streakBonus = shouldReward ? streak * 5 : 0;
    const reward = baseReward + streakBonus;
    if (shouldReward) {
      const source = `运势签到 (${fortune.运势} ${fortune.星级}, 连续${streak}天)`;
      if (!(await ctx.coin.adjustCoin(user, reward, source, db))) throw new Error("签到入账失败");
      await db.set("fortune_checkin", user, { last_date: date, streak });
    }
    return { fortune, checkin: { shouldReward, stars, streak, reward, baseReward, streakBonus } };
  });
}

/**
 * 随机获取运势信息
 *
 * @param ctx - 包含数据库实例的上下文对象。
 * @returns 包含随机运势信息的对象 object，以及 ID
 */
function random_fortune(): {
  id: string;
  fortune: FortuneInfo;
} {
  const keys = Object.keys(fortuneDataMap);
  const randomKey = keys[Math.floor(Math.random() * keys.length)];
  if (!randomKey) throw new Error("fortuneDataMap has no keys");
  const fortune = fortuneDataMap[randomKey];
  if (!fortune) throw new Error(`fortune data missing for key: ${randomKey}`);
  return { id: randomKey, fortune };
}

/**
 * 获取用户运势的显示信息
 *
 * 如果今天已经获取过运势，则返回之前的运势信息。如果今天还未获取过运势，则随机获取一条运势信息并保存到数据库中。
 *
 * @param ctx - 包含数据库实例的上下文对象。
 * @param user - 需要获取运势信息的用户标识符。
 * @returns 字符串完整的 display 信息
 */
export async function get_user_fortune_display(
  ctx: Context,
  config: Fortune.Config,
  user: string
): Promise<string | null> {
  const today = moment().tz(config.timezone);

  if (
    config.specialUserHash &&
    typeof config.specialMonth === "number" &&
    typeof config.specialDay === "number" &&
    today.month() === config.specialMonth - 1 &&
    today.date() === config.specialDay
  ) {
    const userHash = createHash("sha256").update(user).digest("hex");

    if (userHash === config.specialUserHash) {
      return `📜 今日签文 | 特供版 📜

运势：Plus Pro Pro Max Ultra Extreme Prime Elite Ultimate Supreme
星级：★★★★★★★★★★★★

「签文」
你今天是唯一的主角，
运势极佳，诸事顺遂。
不会被任何傻逼打扰，所求皆如愿。
心想事成，万事大吉。

「解签」
今天运气特别好，做什么都很顺利。适合做自己喜欢的事，想干嘛就干嘛。遇到困难也会有人帮忙，总之就是个各方面都很不错的日子。好好享受今天，放松一下，让自己开心才是最重要的。

——————
https://b23.tv/jUfN6Vk`;
    }
  }

  const result = await get_user_fortune(ctx, config, user);
  if (!result) {
    return null;
  }
  const { fortune, checkin } = result;

  let display = `📜 今日签文 📜

运势：${fortune.运势}
星级：${fortune.星级}

「签文」
${fortune.签文}

「解签」
${fortune.解签}`;

  // 追加签到信息
  if (checkin.streak > 0) {
    const balance = await ctx.coin.getCoin(user);
    display += `\n──────────────`;

    if (checkin.shouldReward) {
      display += `\n[签到奖励] +${checkin.reward} 次元币（运势 ${checkin.stars}★ ×15 + 连续 ${checkin.streak}天 ×5）`;
    } else {
      display += `\n今日已签到，运势保持不变`;
    }

    display += `\n连续签到：第 ${checkin.streak} 天`;
    display += `\n余额：${balance} 次元币`;
  }

  return display;
}
