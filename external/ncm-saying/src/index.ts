import type { Context } from "koishi";
import { Schema } from "koishi";

export const name = "ncm-saying";

export interface Config {}

export const Config: Schema<Config> = Schema.object({});

export function apply(ctx: Context) {
  ctx
    .command("ncm-saying", "捞一条网易云热评，白天也能网抑云")
    .alias("网抑云")
    .alias("网易云热评")
    .action(async ({ session }) => {
      if (!session) {
        throw new Error("无法获取会话信息");
      }
      const response = await fetch("https://v.api.aa1.cn/api/api-wenan-wangyiyunreping/index.php?aa1=json");
      if (!response.ok) {
        return "今天的热评还在输入中，等会儿再来网抑云";
      }
      const data = await response.json();

      return data?.[0]?.wangyiyunreping ?? "今天的热评还在输入中，等会儿再来网抑云";
    });
}
