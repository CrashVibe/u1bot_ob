import { readFileSync } from "node:fs";
import * as path from "node:path";

import type { Context } from "koishi";
import { h, Schema } from "koishi";

export const name = "menu";

const DEFAULT_TEXT =
  "菜单来了，先说好，「钓鱼」得自己钓\n一个人玩：运势、钓鱼、鱼类图鉴、委托\n和群友玩：传家鱼、群梦境、今日搭子、每周群报\n\n玩法都写在 https://u1.crashvibe.cn/intro\n也可以扫码来我的 QQ 频道";

// 内置二维码随插件一起发，避免依赖外链
let qrcode: Buffer | null = null;
try {
  qrcode = readFileSync(path.resolve(__dirname, "../resource/qrcode.webp"));
} catch {
  qrcode = null;
}

export interface Config {
  text?: string;
  image?: string;
}

export const Config: Schema<Config> = Schema.object({
  text: Schema.string().default(DEFAULT_TEXT).description("菜单回复的文字"),
  image: Schema.string().description("可选：覆盖内置二维码的图片地址")
});

export async function apply(ctx: Context, config: Config) {
  ctx
    .command("菜单", "翻菜单，今天的招牌是钓鱼")
    .alias("menu")
    .action(async () => {
      const text = config.text?.trim() || DEFAULT_TEXT;
      if (config.image) {
        return [text, h.image(config.image)];
      }
      if (qrcode) {
        return [text, h.image(qrcode, "image/webp")];
      }
      return text;
    });
}
