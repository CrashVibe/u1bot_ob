import type {} from "@u1bot/koishi-plugin-coin";
import type {} from "@u1bot/koishi-plugin-harbor";
import type { Context } from "koishi";
import type {} from "koishi-plugin-cron";
import moment from "moment-timezone";

export const name = "leaderboard-reward";
export const inject = ["database", "cron", "coin", "harbor"];
const prizes = {
  isoWeek: { fish: [500, 300, 150], morning: [300, 200, 100] },
  month: { fish: [1500, 800, 400], morning: [800, 500, 300] }
};

export async function settle(ctx: Context, period: keyof typeof prizes, time = moment.tz("Asia/Shanghai")) {
  const end = time.clone().startOf(period);
  const start = end.clone().subtract(1, period === "isoWeek" ? "week" : "month");
  const key = "reward:" + period + ":" + start.format("YYYY-MM-DD");
  return ctx.harbor.write(["rewards"], async (db) => {
    if ((await db.get("harbor_receipt", key)).length) return false;
    for (const kind of ["fish", "morning"] as const) {
      const rows = await ctx.harbor.ranking(db, kind, start.toDate(), end.toDate());
      for (const [index, [user]] of rows.slice(0, 3).entries()) {
        const source =
          start.format("YYYY-MM-DD") +
          (period === "isoWeek" ? " 周" : " 月") +
          (kind === "fish" ? "钓鱼" : "早安") +
          "第" +
          (index + 1) +
          "名";
        if (!(await ctx.coin.adjustCoin(user, prizes[period][kind][index]!, source, db)))
          throw new Error("排行榜入账失败");
      }
    }
    await db.create("harbor_receipt", { key, at: new Date() });
    return true;
  });
}

export function apply(ctx: Context) {
  ctx.cron("5 * * * *", async () => {
    const time = moment.tz("Asia/Shanghai");
    if (time.isoWeekday() === 1) await settle(ctx, "isoWeek", time);
    if (time.date() === 1) await settle(ctx, "month", time);
  });
}
