import type { Context } from "koishi";
import { escapeRegExp, h, Schema } from "koishi";
import {} from "koishi-plugin-cron";
import moment from "moment-timezone";

import { applyModel } from "./models";
import { applycron } from "./scheduler";
import { get_all_morning_night_data, get_morning, get_night, get_user_sleep_stats } from "./services";

export const name = "sleep";
export const inject = ["database", "cron", "harbor"];

export interface Config {
  timezone: string;
  morningEnable: boolean;
  morningStartHour: number;
  morningEndHour: number;
  multiGetUpEnable: boolean;
  multiGetUpInterval: number;
  superGetUpEnable: boolean;
  superGetUpInterval: number;
  nightEnable: boolean;
  nightStartHour: number;
  nightEndHour: number;
  goodSleepEnable: boolean;
  goodSleepInterval: number;
  deepSleepEnable: boolean;
  deepSleepInterval: number;
  MORNING_MESSAGES: string[];
  NIGHT_MESSAGES: string[];
  morningPrompts: string[];
  nightPrompts: string[];
}

export const Config: Schema<Config> = Schema.object({
  timezone: Schema.string().default("Asia/Shanghai").description("设置时区，默认为 Asia/Shanghai (上海)"),
  morningEnable: Schema.boolean().default(true).description("早安时段功能开关"),
  morningStartHour: Schema.number().default(6).description("早安时段最早时间 (小时)"),
  morningEndHour: Schema.number().default(15).description("早安时段最晚时间 (小时)"),
  multiGetUpEnable: Schema.boolean().default(false).description("多次起床功能开关"),
  multiGetUpInterval: Schema.number().default(6).description("多次起床间隔 (小时)"),
  superGetUpEnable: Schema.boolean().default(false).description("超级起床功能开关"),
  superGetUpInterval: Schema.number().default(1).description("超级起床间隔 (小时)"),
  nightEnable: Schema.boolean().default(true).description("晚安时段功能开关"),
  nightStartHour: Schema.number().default(18).description("晚安时段最早时间 (小时)"),
  nightEndHour: Schema.number().default(6).description("晚安时段最晚时间 (小时)"),
  goodSleepEnable: Schema.boolean().default(true).description("好梦功能开关"),
  goodSleepInterval: Schema.number().default(6).description("好梦间隔 (小时)"),
  deepSleepEnable: Schema.boolean().default(false).description("深度睡眠功能开关"),
  deepSleepInterval: Schema.number().default(3).description("深度睡眠间隔 (小时)"),
  MORNING_MESSAGES: Schema.array(Schema.string())
    .default(["早安", "早哇", "起床", "早上好", "ohayo", "哦哈哟", "お早う", "good morning"])
    .description("触发早安的关键词"),
  NIGHT_MESSAGES: Schema.array(Schema.string())
    .default(["晚安", "睡觉", "睡了", "晚安哇", "good night", "おやすみ", "お休みなさい"])
    .description("触发晚安的关键词"),
  morningPrompts: Schema.array(Schema.string())
    .default([
      "早呀，是早八的早，还是早知道就再睡五分钟的早",
      "早呀，替我跟被窝说一声，放人",
      "早早，你先醒着，脑子可以晚点到",
      "早安，今天的你比明天的你早起了一整天",
      "人醒了，枕头那边怎么说",
      "早呀，闭着眼打的也算，我不查",
      "早，今天也请多多关照，数学题除外",
      "好，算你起了。至于起没起床，我没问"
    ])
    .description("早安提示语"),
  nightPrompts: Schema.array(Schema.string())
    .default([
      "晚安，今晚的梦记得开自动保存",
      "晚安。「再刷最后一个」这个视频我怎么没搜到过",
      "晚安，今天先存档，明天接着玩",
      "晚安，我把这条消息放轻一点",
      "晚安，闹钟响之前都算自由活动",
      "晚安，祝你梦里抽卡不歪，醒了也不歪",
      "今天辛苦了，晚安。明天的事归明天那个你管",
      "睡吧睡吧，今晚不留作业"
    ])
    .description("晚安提示语")
});

export async function apply(ctx: Context, config: Config) {
  applyModel(ctx);
  applycron(ctx, config);
  for (const [name, desc, checkIn, greetings] of [
    ["morning", "先打早安卡，起床这事可以再商量", get_morning, ["早", ...config.MORNING_MESSAGES]],
    ["night", "说声晚安，给群里留块梦境碎片", get_night, ["晚", ...config.NIGHT_MESSAGES]]
  ] as const) {
    const pattern = greetings
      .filter(Boolean)
      .map((text) => escapeRegExp(text))
      .join("|");
    ctx
      .guild()
      .command(name, desc)
      .shortcut(new RegExp("^(?:" + pattern + ")[~～!！。]*$"))
      .action(async ({ session }) => {
        if (!session?.guildId || session.isDirect || !session.userId || !session.messageId) return;
        return (
          h.quote(session.messageId) + (await checkIn(ctx, config, session.userId, session.guildId, session.platform))
        );
      });
  }

  ctx.command("早晚安统计", "看本群早晚安次数，跟全服比一比").action(async ({ session }) => {
    if (!session) {
      throw new Error("无法获取会话信息");
    }
    const statsGid: string | undefined = session.guildId;
    const statsUid: string | undefined = session.userId;
    const statsMsgId: string | undefined = session.messageId;
    if (!statsGid || !statsUid || !statsMsgId) {
      return h.quote(session.messageId ?? "") + "想看哪个群的打卡，就去那个群发「早晚安统计」";
    }
    const sgid: string = statsGid;
    const smsgId: string = statsMsgId;
    const result = await get_all_morning_night_data(ctx, sgid, config);
    const today = moment().tz(config.timezone).format("YYYY年MM月DD日");
    return (
      h.quote(smsgId) +
      `${today}，这个群里有 ${result.group_morning_count} 声早安、${result.group_night_count} 声晚安\n` +
      `占全服早安的 ${(result.morning_percent * 100).toFixed(2)}%，晚安的 ${(result.night_percent * 100).toFixed(2)}%\n` +
      `全服 · 早安 ${result.morning_count} 次，晚安 ${result.night_count} 次\n` +
      `${result.getting_up_count} 人打了早安卡，还有 ${result.sleeping_count} 人说完晚安没来报到`
    );
  });

  ctx.command("我的作息", "翻翻你说过的早晚安，按打卡算睡了多久").action(async ({ session }) => {
    if (!session || !session.userId) {
      throw new Error("无法获取用户信息");
    }

    const stats = await get_user_sleep_stats(ctx, session.userId);
    if (!stats) {
      return h.quote(session.messageId) + "我还没记到你的作息，起床说「早安」，睡前说「晚安」就行";
    }

    const totalSleepHours = Math.floor(stats.total_sleep_time / 3600);
    const totalSleepMinutes = Math.floor((stats.total_sleep_time % 3600) / 60);
    const weeklySleepHours = Math.floor(stats.weekly_sleep_time / 3600);
    const weeklySleepMinutes = Math.floor((stats.weekly_sleep_time % 3600) / 60);

    const clock = (date: Date | null) => (date ? moment(date).tz(config.timezone).format("HH:mm:ss") : "还没打卡");
    return (
      h.quote(session.messageId) +
      `我记下了你 ${stats.total_morning_count} 次早安、${stats.total_night_count} 次晚安\n` +
      `早安连续打卡 ${stats.consecutive_days} 天，按打卡算一共睡了 ${totalSleepHours} 小时 ${totalSleepMinutes} 分\n\n` +
      `这周 · 早安 ${stats.weekly_morning_count} 次，晚安 ${stats.weekly_night_count} 次\n` +
      `这周睡了 ${weeklySleepHours} 小时 ${weeklySleepMinutes} 分\n` +
      `最早的早安：${clock(stats.weekly_earliest_morning_time)}\n最晚的晚安：${clock(stats.weekly_latest_night_time)}`
    );
  });
}
