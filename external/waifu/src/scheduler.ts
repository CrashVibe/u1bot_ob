import type { Context } from "koishi";
import {} from "koishi-plugin-cron";

export function applyCron(ctx: Context) {
  // 每天凌晨执行
  ctx.cron("0 0 * * *", async () => {
    await ctx.database.remove("waifu_relationships", { married_at: { $lt: ctx.harbor.today() } });
    ctx.logger.info("每日 娶群友 数据已刷新！");
  });
}
