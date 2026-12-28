import moment from "moment-timezone";

import type { Config } from ".";

export function isTimeInMorningRange(tz: string, now_time: moment.Moment, start_time: number, end_time: number) {
  const hour = now_time.clone().tz(tz).hour();
  return start_time < end_time ? hour >= start_time && hour < end_time : hour >= start_time || hour < end_time;
}

export const isTimeInNightRange = isTimeInMorningRange;

interface TimeObj {
  hour: number;
  minute: number;
}

/**
 * 获取调整后的分钟数 - 优化版本
 * @param timeObj 时间对象，包含 hour 和 minute
 * @returns [调整后的分钟数, 是否为凌晨时段]
 */
export function get_adjusted_minutes(config: Config, timeObj: TimeObj = { hour: 0, minute: 0 }): [number, boolean] {
  const totalMinutes = timeObj.hour * 60 + timeObj.minute;
  const afterMidnight = timeObj.hour < config.nightEndHour && config.nightStartHour >= config.nightEndHour;
  return [totalMinutes + (afterMidnight ? 1440 : 0), afterMidnight];
}

/**
 * 更新连续打卡天数
 */
export function updateConsecutiveDays(
  lastMorningTime: Date | null,
  currentTime: moment.Moment,
  currentConsecutiveDays: number,
  tz: string
): number {
  const lastMorning = lastMorningTime ? moment(lastMorningTime).tz(tz) : null;

  if (!lastMorning) return 1;

  // 两次早安相隔1天
  const daysDiff = currentTime.clone().startOf("day").diff(lastMorning.startOf("day"), "days");
  if (daysDiff === 0) return Math.max(1, currentConsecutiveDays);
  return daysDiff === 1 ? Math.max(1, currentConsecutiveDays) + 1 : 1;
}
