import type {} from "@u1bot/koishi-plugin-harbor";
import type { Context } from "koishi";
import { $, Random } from "koishi";
import moment from "moment-timezone";

import { get_adjusted_minutes, isTimeInMorningRange, isTimeInNightRange, updateConsecutiveDays } from "./utils";

import type { Config } from ".";

const duration = (seconds: number) => moment.utc(seconds * 1000).format("H小时m分钟s秒");

export async function get_morning(ctx: Context, config: Config, uid: string, gid: string, platform = "milky") {
  return ctx.harbor.write(["sleep"], async (db) => {
    const time = moment().tz(config.timezone);
    if (
      config.morningEnable &&
      !isTimeInMorningRange(config.timezone, time, config.morningStartHour, config.morningEndHour)
    ) {
      const reply =
        time.hour() < config.morningStartHour ? "你倒是早，早安还没上班呢" : "这个点说早安，咱俩总有一个时差没倒过来";
      return `${reply}\n${config.morningStartHour} 点起、${config.morningEndHour} 点前才算打卡，这次没记上`;
    }
    const [record] = await db.get("sleep_user", uid);
    const user = record ?? (await db.create("sleep_user", { user_id: uid }));
    const last = user.morning_time && moment(user.morning_time).tz(config.timezone);
    if (
      !config.multiGetUpEnable &&
      last &&
      (last.isSame(time, "day") || time.diff(last, "hours") < config.multiGetUpInterval)
    ) {
      return Random.pick([
        "回笼觉也有早安？今天那次我记着呢",
        "早安可以说两遍，起床人数可不能把你算成俩",
        "这条早安我见过，连发件人都一样",
        "早上好，还是刚才那个早上，算过啦"
      ]);
    }
    const night = user.night_time && moment(user.night_time).tz(config.timezone);
    const start = time.clone().subtract(1, "day").startOf("day").hour(config.nightStartHour);
    const slept = night && night.isBetween(start, time, undefined, "[]") && (!last || night.isAfter(last));
    const seconds = slept ? time.diff(night, "seconds") : 0;
    if (slept && !config.superGetUpEnable && seconds < config.superGetUpInterval * 3600) {
      return "你这哪是睡了一觉，分明是眨了个眼\n晚安后满 " + config.superGetUpInterval + " 小时才能记早安";
    }
    const [group] = await db.get("sleep_group", gid);
    const num = (group?.morning_count ?? 0) + 1;
    const streak = updateConsecutiveDays(user.morning_time, time, user.consecutive_days, config.timezone);
    const earliest = user.weekly_earliest_morning_time;
    const clock = (date: Date) => moment(date).tz(config.timezone).format("HH:mm:ss");
    await db.set("sleep_user", uid, {
      morning_time: time.toDate(),
      consecutive_days: streak,
      weekly_morning_count: user.weekly_morning_count + 1,
      total_morning_count: user.total_morning_count + 1,
      weekly_sleep_time: user.weekly_sleep_time + seconds,
      total_sleep_time: user.total_sleep_time + seconds,
      weekly_earliest_morning_time: !earliest || time.format("HH:mm:ss") < clock(earliest) ? time.toDate() : earliest
    });
    await db.upsert("sleep_group", [{ group_id: gid, morning_count: num }]);
    const rank = await db.eval("sleep_group", (row) => $.sum(row.morning_count));
    const hint = await ctx.harbor.greet(db, platform, gid, uid, "morning", time.format("YYYY-MM-DD"), seconds);
    const broken = last && last.isBefore(time.clone().subtract(1, "day"), "day");
    return `${Random.pick(config.morningPrompts) ?? "早呀"}\n${slept ? "睡了 " + duration(seconds) + "，" : ""}${broken ? "从今天重新算，" : ""}连续打卡 ${streak} 天\n群里第 ${num} 个说早安，全服第 ${rank} 个${hint}`;
  });
}

export async function get_night(ctx: Context, config: Config, uid: string, gid: string, platform = "milky") {
  return ctx.harbor.write(["sleep"], async (db) => {
    const time = moment().tz(config.timezone);
    if (config.nightEnable && !isTimeInNightRange(config.timezone, time, config.nightStartHour, config.nightEndHour)) {
      return `这个点就晚安？那我先把它存草稿箱里\n晚安从 ${config.nightStartHour} 点记到次日 ${config.nightEndHour} 点前，这次没记上`;
    }
    const [record] = await db.get("sleep_user", uid);
    const user = record ?? (await db.create("sleep_user", { user_id: uid }));
    const night = user.night_time && moment(user.night_time).tz(config.timezone);
    const wakeDay = (t: moment.Moment) =>
      t
        .clone()
        .add(t.hour() >= config.nightStartHour ? 1 : 0, "day")
        .format("YYYY-MM-DD");
    if (
      config.goodSleepEnable &&
      night &&
      (wakeDay(time) === wakeDay(night) || time.diff(night, "hours") < config.goodSleepInterval)
    ) {
      return Random.pick([
        "你上次说晚安的时候，我还真信了",
        "晚安²。次数还是一次，祝福可以叠加",
        "原来刚才那句是预告片，这回真睡了？",
        "打卡记过了。这句我就当你在给上一句盖被子了"
      ]);
    }
    const morning = user.morning_time && moment(user.morning_time).tz(config.timezone);
    const active = morning && time.diff(morning, "seconds");
    if (!config.deepSleepEnable && active !== null && active < config.deepSleepInterval * 3600) {
      return "回笼觉呀？说完早安满 " + config.deepSleepInterval + " 小时才能记晚安";
    }
    const [group] = await db.get("sleep_group", gid);
    const num = (group?.night_count ?? 0) + 1;
    const latest = user.weekly_latest_night_time;
    const minutes = (t: moment.Moment) => get_adjusted_minutes(config, { hour: t.hour(), minute: t.minute() })[0];
    await db.set("sleep_user", uid, {
      night_time: time.toDate(),
      total_night_count: user.total_night_count + 1,
      weekly_night_count: user.weekly_night_count + 1,
      weekly_latest_night_time:
        !latest || minutes(time) > minutes(moment(latest).tz(config.timezone)) ? time.toDate() : latest
    });
    await db.upsert("sleep_group", [{ group_id: gid, night_count: num }]);
    const rank = await db.eval("sleep_group", (row) => $.sum(row.night_count));
    const hint = await ctx.harbor.greet(db, platform, gid, uid, "night", wakeDay(time), 0);
    const activity =
      active !== null && active >= 0 && active < 86400 && (!night || morning?.isAfter(night))
        ? "离你那声早安过去了 " + duration(active) + "\n"
        : "";
    return `${Random.pick(config.nightPrompts) ?? "晚安"}\n${activity}群里第 ${num} 个说晚安，全服第 ${rank} 个${hint}`;
  });
}

export interface MorningNightStats {
  /** 全服早安次数 */
  morning_count: number;
  /** 全服晚安次数 */
  night_count: number;
  /** 今日睡觉人数 */
  sleeping_count: number;
  /** 今日起床人数 */
  getting_up_count: number;
  /** 本群在全服的早安占比 */
  morning_percent: number;
  /** 本群在全服的晚安占比 */
  night_percent: number;
  /** 本群早安次数 */
  group_morning_count: number;
  /** 本群晚安次数 */
  group_night_count: number;
}

/**
 * 全服早晚安数据统计
 */
export async function get_all_morning_night_data(
  ctx: Context,
  gid: string,
  config: Config
): Promise<MorningNightStats> {
  // 全服早安/晚安总次数
  const morning_count = await ctx.database.eval("sleep_group", (row) => $.sum(row.morning_count));
  const night_count = await ctx.database.eval("sleep_group", (row) => $.sum(row.night_count));

  // 今日起床人数 = 早安次数
  const getting_up_count = morning_count;
  const time = moment().tz(config.timezone);
  const since = time.clone().startOf("day").hour(config.nightStartHour);
  if (since.isAfter(time)) since.subtract(1, "day");
  const sleepers = await ctx.database.get("sleep_user", { night_time: { $gte: since.toDate() } }, [
    "morning_time",
    "night_time"
  ]);
  const sleeping_count = sleepers.filter(
    (x) => !x.morning_time || (x.night_time && x.night_time > x.morning_time)
  ).length;

  // 获取本群数据
  const group = await ctx.database.get("sleep_group", { group_id: gid });
  const group_morning_count = group[0]?.morning_count || 0;
  const group_night_count = group[0]?.night_count || 0;

  // 计算全服占比
  const morning_percent = morning_count ? group_morning_count / morning_count : 0;
  const night_percent = night_count ? group_night_count / night_count : 0;

  return {
    morning_count,
    night_count,
    sleeping_count,
    getting_up_count,
    morning_percent,
    night_percent,
    group_morning_count,
    group_night_count
  };
}

/**
 * 获取用户个人作息统计
 */
export async function get_user_sleep_stats(ctx: Context, uid: string) {
  const result = await ctx.database.get("sleep_user", { user_id: uid });
  if (result.length === 0) {
    return null;
  }
  return result[0];
}
