import { readFileSync } from "fs";
import { join } from "path";

import type { Config } from "./config";
import {} from "@koishijs/plugin-adapter-qq";
import {} from "@u1bot/koishi-plugin-coin";
import type {} from "@u1bot/koishi-plugin-harbor";
import type { Context } from "koishi";
import { h } from "koishi";
import {} from "koishi-plugin-rate-limit";

import { getTop } from "./crud";
import { getFishingRodDisplay, getFishingRodProgress } from "./fishing_rod";
import { applyModel } from "./model";
import {
  choice,
  get_backpack,
  get_display_quality,
  get_fish_info,
  get_fish_price,
  get_quality_display,
  save_fish
} from "./services";
import { FishingRodLevel } from "./types";
export { Config } from "./config";
export const name = "fishing";
export const inject = {
  database: { required: true },
  coin: { required: true },
  redis: { required: true },
  harbor: { required: true },
  fortune: { required: false }
};

const fishingImageBase64 = `data:image/png;base64,${readFileSync(join(__dirname, "assets", "fishing.png")).toString("base64")}`;

export async function apply(ctx: Context, config: Config) {
  applyModel(ctx);
  ctx
    .command("fishing", "钓鱼，鱼上不上钩另说", {
      minInterval: config.fishing_cooldown * 1000
    })
    .channelFields(["fishing_switch"])
    .alias("钓鱼")
    .action(async ({ session }) => {
      if (!session || !session.messageId) {
        throw new Error("无法获取会话信息");
      }
      if (session.channel && !session.channel.fishing_switch) {
        await session.send("这个群把钓鱼关了，得找管理员打开");
        return;
      }

      if (session.isDirect) {
        await session.send([h.quote(session.messageId), h.image(fishingImageBase64)]);
      } else {
        try {
          if (session.channelId) {
            await session.bot.createReaction(session.channelId, session.messageId, "emoji|128051");
          }
        } catch {}
      }
      const fish = await choice(ctx, session, config);
      const waitTime = Math.floor(Math.random() * 6 + 1) * 1000;
      await new Promise((resolve) => setTimeout(resolve, waitTime));

      const fishingResult = await save_fish(
        ctx,
        session,
        fish.fish,
        config,
        fish.consumeLuckyBait,
        fish.consumeSuperBait
      );

      const fishInfo = get_fish_info(fish.fish.name, fish.fish.quality);

      const catchLine = `${fish.fish.name} · ${get_quality_display(fish.fish.quality)} · ${fish.fish.length}cm`;
      const result = fishInfo?.prompt_only ? fishInfo.prompt : [catchLine, fishInfo?.prompt].filter(Boolean).join("\n");
      let fullResult = (result || catchLine) + fishingResult.hint;

      if (fishingResult.protectionUsed) {
        fullResult += "\n好险，掉的是保护绳，不是鱼竿等级。用掉 1 根";
      }

      if (fishingResult.upgraded) {
        fullResult += `\n升了！你现在用的是「${getFishingRodDisplay(fishingResult.newLevel!, config)}」竿`;
      } else if (fishingResult.downgraded) {
        fullResult += `\n${fishingResult.downgradeReason}，鱼竿掉到了「${getFishingRodDisplay(fishingResult.newLevel!, config)}」级`;
      }

      if (!session.isDirect && session.channelId) {
        try {
          await session.bot.deleteReaction(session.channelId, session.messageId, "emoji|128051");
          await session.bot.createReaction(session.channelId, session.messageId, "emoji|127881");
        } catch {}
      }

      await session.send(h.quote(session.messageId) + fullResult);
    });

  ctx.command("背包", "看看今天是满载而归，还是满载空气").action(async ({ session }) => {
    if (!session || !session.userId) {
      throw new Error("无法获取用户信息");
    }
    const backpack = await get_backpack(ctx, session.userId);
    if (Object.values(backpack).every((group) => !group.length)) {
      return h.quote(session.messageId) + "你的背包装满了空气，一条鱼都没有";
    }
    const msgList: h[][] = [];
    msgList.push([h.text("背包里的鱼我按品质分好了，同一组的长度是加起来的")]);
    for (const [quality, fishes] of Object.entries(backpack)) {
      if (fishes.length === 0) {
        continue;
      }
      const qualityDisplay = `${get_quality_display(quality)}：\n${fishes.join("\n")}`;
      msgList.push([h.text(qualityDisplay)]);
    }
    if (session.qq) {
      return msgList.join("\n\n");
    }
    const message = h(
      "message",
      { forward: true },
      ...msgList.map((element) =>
        h(
          "message",
          h("author", {
            id: session.bot.selfId,
            name: session.bot.user?.name || "姚奕"
          }),
          ...element
        )
      )
    );
    await session.send(message);
  });
  ctx.command("统计信息", "查总竿数、鱼竿进度和连续倒霉纪录").action(async ({ session }) => {
    if (!session || !session.userId) {
      throw new Error("无法获取用户信息");
    }
    const record = await ctx.database.get("fishing_record", { user_id: session.userId });
    if (!record[0]) {
      return h.quote(session.messageId) + "还没开张呢，发「钓鱼」试试";
    }
    const progress = getFishingRodProgress(record[0], config);

    const next = progress.next
      ? `${progress.progress}/${progress.nextRequirement}，下一级是「${progress.next}」`
      : "已经满级了";
    const length = record[0].fishes.reduce((sum, fish) => sum + fish.length, 0);
    return `你一共钓了 ${record[0].total_fishing_count} 次，背包里的鱼加起来有 ${length}cm\n鱼竿「${progress.current}」· ${next}\n连续钓到腐烂或发霉的鱼：${record[0].consecutive_bad_count} 次`;
  });

  ctx
    .command("鱼竿", "看看再钓几次能换竿")
    .alias("我的鱼竿")
    .action(async ({ session }) => {
      if (!session || !session.userId) {
        throw new Error("无法获取用户信息");
      }

      const record = await ctx.database.get("fishing_record", {
        user_id: session.userId
      });
      if (!record[0]) {
        return h.quote(session.messageId) + "先发一次「钓鱼」，我再帮你看鱼竿";
      }

      const progress = getFishingRodProgress(record[0], config);

      let progressText = "";
      if (progress.next) {
        const remaining = progress.nextRequirement - progress.progress;
        progressText = ` · ${progress.progress}/${progress.nextRequirement}\n再钓 ${remaining} 次就能升到「${progress.next}」`;
      } else {
        progressText = `，已经满级了。再往上得让闻林现写`;
      }

      const rodConfig = config.fishing_rods[record[0].fishing_rod_level];
      const bonusText = Object.entries(rodConfig.quality_bonus)
        .map(([quality, bonus]) => `${get_quality_display(quality)}: ${(bonus * 100).toFixed(0)}%`)
        .join(", ");

      return (
        h.quote(session.messageId) +
        `你用的是「${getFishingRodDisplay(record[0].fishing_rod_level, config)}」竿${progressText}
品质加成：${bonusText}
特殊鱼加成：${(rodConfig.special_fish_bonus * 100).toFixed(0)}%`
      );
    });
  ctx
    .command("钓鱼开关", "群主或管理员决定今天开不开渔")
    .channelFields(["fishing_switch"])
    .action(async ({ session }) => {
      if (!session || !session.userId) {
        throw new Error("无法获取用户信息");
      }
      if (!session.guildId || !session.channel) {
        return h.quote(session.messageId) + "怎么啦，要管住自己不钓鱼嘛？这个开关只能管群聊";
      }
      if (session.qq) {
        return h.quote(session.messageId) + "这个平台还不能改钓鱼开关";
      }
      const memberRoles = session.event.member?.roles?.map((r) => r.id);
      if (!memberRoles?.includes("admin") && !memberRoles?.includes("owner")) {
        return h.quote(session.messageId) + "只有群主和管理员能改钓鱼开关";
      }
      session.channel.fishing_switch = !session.channel.fishing_switch;
      return (
        h.quote(session.messageId) +
        (session.channel.fishing_switch ? "开好了，大家可以钓鱼了" : "关好了，这个群先不钓了")
      );
    });
  ctx.command("卖鱼 <鱼名或品质>", "按鱼名或品质整组卖，图鉴留着").action(async ({ session }, name: string) => {
    if (!session?.userId) {
      throw new Error("无法获取用户信息");
    }

    if (!name) {
      return h.quote(session.messageId) + "发「卖鱼 鱼名」或「卖鱼 品质」，按整组卖\n想清空背包就发「卖鱼 全部」";
    }

    const user = session.userId;
    return ctx.harbor.write(["bag:" + user], async (db) => {
      const [record] = await db.get("fishing_record", user);
      if (!record?.fishes.length) return "背包里只有空气。鱼商说了，他不收气氛组";
      let sold = record.fishes;
      if (name !== "全部") {
        try {
          const quality = get_display_quality(name);
          sold = record.fishes.filter((fish) => fish.quality === quality);
        } catch {
          sold = record.fishes.filter((fish) => fish.name === name).slice(0, 1);
        }
      }
      if (!sold.length) return "背包里没找着这组鱼，发「背包」看看鱼名和品质";
      const price = Math.round(sold.reduce((sum, fish) => sum + get_fish_price(fish), 0));
      if (price < 1) return "这点鱼还卖不到 1 次元币，我给你留着了";
      if (!(await ctx.coin.adjustCoin(user, price, "卖鱼 " + name, db))) throw new Error("卖鱼入账失败");
      await db.set("fishing_record", user, { fishes: record.fishes.filter((fish) => !sold.includes(fish)) });
      await db.set(
        "harbor_log",
        { user, kind: "fish", state: "bag", $or: sold.map(({ name: item, quality }) => ({ item, quality })) },
        { state: "sold" }
      );
      return (
        h.quote(session.messageId) +
        `卖掉 ${sold.length} 组鱼，拿到 ${price} 次元币\n鱼是卖了，吹牛的证据还在「鱼类图鉴」里`
      );
    });
  });

  const uses = {
    委托: "查今天要什么鱼，交一条换港口勋章",
    捐鱼: "从背包捐一条鱼给群水族馆",
    收藏: "从背包挑一条鱼搬进自己的水族馆",
    料理: "消耗一条鱼，解锁菜谱。鱼的意见暂不采纳",
    送礼: "送一条鱼给今天的搭子，不用再艾特了"
  };
  for (const [command, description] of Object.entries(uses)) {
    ctx.command(command + " [编号]", description).action(async ({ session }, number) => {
      if (!session?.userId || !session.guildId || session.isDirect)
        return "这个得在群里发，鱼的编号也只在钓到它的群里能用";
      const user = session.userId;
      const group = ctx.harbor.room(session.platform, session.guildId);
      return ctx.harbor.write(["bag:" + user, group], (db) =>
        ctx.harbor.useFish(db, group, user, command, Number(number?.replace(/^#/, "")), async (entry) => {
          const [record] = await db.get("fishing_record", user);
          const fish = record?.fishes.find((x) => x.name === entry.item && x.quality === entry.quality);
          if (!record || !fish || fish.length < entry.size) return false;
          fish.length -= entry.size;
          await db.set("fishing_record", user, { fishes: record.fishes.filter((x) => x !== fish || x.length > 0) });
          return true;
        })
      );
    });
  }

  ctx.command("渔具店", "鱼饵、保护绳都有，运气暂时缺货").action(async ({ session }) => {
    if (!session?.userId) {
      throw new Error("无法获取用户信息");
    }

    const record = await ctx.database.get("fishing_record", { user_id: session.userId });
    const items = (record[0]?.items || {}) as Record<string, number>;

    const luckyBaitCount = items["幸运饵料"] || 0;
    const protectionRopeCount = items["保护绳"] || 0;
    const superBaitCount = items["超级鱼饵"] || 0;

    const itemList = [];
    if (luckyBaitCount > 0) itemList.push(`幸运饵料×${luckyBaitCount}`);
    if (protectionRopeCount > 0) itemList.push(`保护绳×${protectionRopeCount}`);
    if (superBaitCount > 0) itemList.push(`超级鱼饵×${superBaitCount}`);

    const backpackText = itemList.length > 0 ? itemList.join(", ") : "空空如也";

    return (
      h.quote(session.messageId) +
      `店里有这三样，买了会自动用\n` +
      `幸运饵料 · ${config.shop_items.lucky_bait} 次元币，下一竿稀有鱼权重 ×1.5\n` +
      `保护绳 · ${config.shop_items.protection_rope} 次元币，挡一次掉级\n` +
      `超级鱼饵 · ${config.shop_items.super_bait} 次元币，下一竿至少是普通品质\n\n` +
      `你的道具：${backpackText}\n想买哪样就发「购买 道具名」`
    );
  });

  ctx.command("购买 <道具名>", "用次元币买渔具，买完自动用").action(async ({ session }, itemName: string) => {
    if (!session?.userId) {
      throw new Error("无法获取用户信息");
    }

    const validItems: Record<string, { price: number; display: string }> = {
      幸运饵料: { price: config.shop_items.lucky_bait, display: "幸运饵料" },
      保护绳: { price: config.shop_items.protection_rope, display: "保护绳" },
      超级鱼饵: { price: config.shop_items.super_bait, display: "超级鱼饵" }
    };

    const item = Object.hasOwn(validItems, itemName) && validItems[itemName];
    if (!item) {
      return h.quote(session.messageId) + `店里没有这个，只有幸运饵料、保护绳和超级鱼饵`;
    }

    const user = session.userId;
    return ctx.harbor.write(["bag:" + user], async (db) => {
      if (!(await ctx.coin.adjustCoin(user, -item.price, "购买" + item.display, db)))
        return `${item.display} 要 ${item.price} 次元币，你的余额还不够`;
      const record = await db.get("fishing_record", { user_id: user });
      if (!record[0]) {
        // 没有钓鱼记录，先创建一个空记录
        await db.create("fishing_record", {
          user_id: user,
          frequency: 0,
          fishes: [],
          fishing_rod_level: FishingRodLevel.normal,
          fishing_rod_experience: 0,
          total_fishing_count: 0,
          last_fishing_time: new Date(),
          consecutive_bad_count: 0,
          items: { [itemName]: 1 }
        });
      } else {
        const items = (record[0].items || {}) as Record<string, number>;
        items[itemName] = (items[itemName] || 0) + 1;
        await db.set("fishing_record", { user_id: user }, { items });
      }

      const updatedRecord = await db.get("fishing_record", { user_id: user });
      const updatedItems = (updatedRecord[0]?.items || {}) as Record<string, number>;

      const itemList = [];
      if (updatedItems["幸运饵料"]) itemList.push(`幸运饵料×${updatedItems["幸运饵料"]}`);
      if (updatedItems["保护绳"]) itemList.push(`保护绳×${updatedItems["保护绳"]}`);
      if (updatedItems["超级鱼饵"]) itemList.push(`超级鱼饵×${updatedItems["超级鱼饵"]}`);

      const newBalance = (await db.get("coin", user))[0]!.coin;

      return (
        h.quote(session.messageId) +
        `${item.display} 买好了，扣了 ${item.price} 次元币，还剩 ${newBalance} 次元币\n你的道具：${itemList.join("、")}`
      );
    });
  });

  ctx
    .command("fish_leaderboard", "钓鱼日榜，欧皇和非酋都有席位")
    .alias("钓鱼排行榜")
    .action(async ({ session }) => {
      if (!session || !session.userId) {
        throw new Error("无法获取用户信息");
      }
      if (!session.guildId) {
        return h.quote(session.messageId) + "想看哪个群的榜，就去那个群发「钓鱼排行榜」";
      }

      const { guildId } = session;

      const types = ["count", "lucky", "unlucky", "streak", "exp"] as const;
      const typeMap: Record<string, string> = {
        count: "钓鱼次数榜",
        lucky: "欧皇榜",
        unlucky: "非酋榜",
        streak: "连续倒霉榜",
        exp: "经验榜"
      };
      let msg = [];
      const members = await session.bot.getGuildMemberList(guildId);
      for (const type of types) {
        const result = await getTop(ctx, guildId, type, undefined, 3);
        if (result.length === 0) {
          continue;
        }
        msg.push(`\n${typeMap[type]}\n`);
        result.forEach((item, idx) => {
          const member = members.data.find((m) => m.user?.id === item.value);
          if (!member || !member.user) {
            return;
          }
          msg.push(`${idx + 1}. ${h.escape(member.user.name || item.value)} · ${item.score} 次\n`);
        });
      }
      if (msg.length === 0) {
        return h.quote(session.messageId) + "今天榜上一个人都没有。现在上鱼，起步就是榜一";
      }
      return h.quote(session.messageId) + msg.join("").trim();
    });
}
