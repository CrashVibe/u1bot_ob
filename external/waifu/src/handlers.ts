import type { Config } from ".";
import {} from "@u1bot/koishi-plugin-coin";
import type {} from "@u1bot/koishi-plugin-harbor";
import type { Context, Element, Session } from "koishi";
import { h, Random } from "koishi";

import {
  get_active_relationships_for_user,
  get_owner_relationships,
  get_relationship_between,
  get_relationships_involving
} from "./repository";
import { getAtUsers, getAvailableGroupMembers } from "./utils";

/**
 * 给用户分配一个新的对象
 *
 * 一对多关系：同一时间可以持有多个对象，超出免费次数后需要支付聘礼
 */
export async function select_waifu(ctx: Context, session: Session, config: Config) {
  if (!session.guildId) {
    throw new Error("此函数在非群聊环境下被调用");
  }
  if (!session.userId) {
    throw new Error("会话对象缺少 userId");
  }

  const group = ctx.harbor.room(session.platform, session.guildId);
  const prefs = await ctx.harbor.preferences(ctx.database, group);
  if (prefs.get(session.userId) === false) return "你已经退出了，想再玩就发「关系设置 开启」";
  const rate = Math.random() * 100;
  if (rate > config.successRate) {
    await ctx.database.create("waifu_relationships", {
      group_id: session.guildId,
      owner_id: session.userId,
      waifu_id: null,
      married_at: new Date()
    });
    return Random.pick(config.noWaifuMessages);
  }

  // 当前已持有的对象，用于排除重复迎娶
  const owner_relationships = await get_owner_relationships(ctx, session.guildId, session.userId);
  const existing_target_ids = new Set(owner_relationships.map((row) => row.waifu_id));

  /** 构建最终消息用 */
  const msg: Element[] = [];
  let target_id: string | null = null;

  // 看看有没有喜欢的
  const at_users = getAtUsers(session);
  if (at_users.length > 1) {
    return "你这是来结婚还是来拉讨论组的？一次只 @ 一个人";
  } else if (at_users.length === 1) {
    const target = at_users[0];
    if (!target) return "我没看清你选了谁，再 @ 一下吧";
    if (prefs.get(target) === false) return "对方已经退出了，咱们换个人吧";
    if (target === session.userId) {
      return "你俩确实挺般配，连 QQ 号都一样。换个人 @ 吧";
    }
    if (existing_target_ids.has(target)) {
      return "结婚证还要正反面各办一张？你俩已经是一对了";
    }
    // 计算成功率
    const rate = Math.random() * 100;
    if (rate < config.atSuccessRate) {
      target_id = target;
    } else {
      msg.push(h.text("你点的那位没抽中，缘分给你调剂了"));
    }
  }

  if (!target_id) {
    // 能到这里，要么没at，要么没有娶到心上人～
    const candidates = await getAvailableGroupMembers(session);
    /** 最终候选人名单：排除自己和已经娶过的人 */
    const filtered_candidates = candidates.filter(
      (id) => id !== session.userId && !existing_target_ids.has(id) && prefs.get(id) !== false
    );
    if (filtered_candidates.length === 0) {
      return "名单翻到底了，再翻就到群公告了。暂时没别人能配了";
    }

    target_id = Random.pick(filtered_candidates);
  }

  const owner = session.userId;
  const guild = session.guildId;
  const target = target_id;
  const member = await session.bot.getGuildMember(guild, target);
  const result = await ctx.harbor.write([group], async (db) => {
    const current = await ctx.harbor.preferences(db, group);
    if (current.get(owner) === false || current.get(target) === false) return "有人退出了，这次没配成";
    const held = await db.get("waifu_relationships", {
      married_at: { $gte: ctx.harbor.today() },
      group_id: guild,
      owner_id: owner,
      is_married: true
    });
    if (held.some((x) => x.waifu_id === target)) return "你俩已经是一对了，我记着呢";
    const n = held.filter((x) => x.waifu_id !== null).length;
    const cost = n < config.marryFreeCount ? 0 : config.marryFineBase * 2 ** (n - config.marryFreeCount);
    if (cost > 0 && !(await ctx.coin.adjustCoin(owner, -cost, "迎娶第 " + (n + 1) + " 个对象的聘礼", db))) {
      return `这次聘礼要 ${cost} 次元币，你的余额还不够`;
    }
    await db.create("waifu_relationships", {
      group_id: guild,
      owner_id: owner,
      waifu_id: target,
      married_at: new Date()
    });
    if (current.get(owner) && current.get(target)) await ctx.harbor.log(db, group, owner, "marry", { peer: target });
    return cost;
  });
  if (typeof result === "string") return result;
  const cost = result;
  msg.push(h.text("当当当，你今天的对象是"));
  if (member.avatar) {
    msg.push(h.image(member.avatar));
  }
  msg.push(h.text(`「${member.nick || member.user?.name || target}」`));
  msg.push(h.text(Random.pick(config.happyEndMessages)));
  if (cost > 0) {
    msg.push(h.text(`这次聘礼扣了 ${cost} 次元币`));
  }

  return msg.join("\n");
}

/**
 * 离婚
 *
 * @param target_id 指定要离婚的对象。不传时要求用户当前只有一段在婚关系
 */
export async function divorce_waifu(ctx: Context, session: Session, config: Config, target_id?: string) {
  if (!session.guildId) {
    throw new Error("此函数在非群聊环境下被调用");
  }
  if (!session.userId) {
    throw new Error("会话对象缺少 userId");
  }

  let relationship;
  if (target_id) {
    relationship = await get_relationship_between(ctx, session.guildId, session.userId, target_id);
    if (!relationship) {
      return "我把图谱放大了看，你俩中间真没那根线";
    }
  } else {
    const relationships = await get_active_relationships_for_user(ctx, session.guildId, session.userId);
    if (relationships.length === 0) {
      return "你现在是单身呀，难道是想跟被窝分居？";
    }
    if (relationships.length > 1) {
      return "你这儿是道选择题，发「离婚」时得 @ 一位";
    }
    relationship = relationships[0]!;
  }

  const cooldownPassed = Date.now() - relationship.married_at.getTime() >= config.divorceCooldown * 1000;
  let marriedCount = 0;
  let cost = 0;
  let isSuccess = true;

  if (!cooldownPassed) {
    marriedCount = (await get_relationships_involving(ctx, session.guildId, session.userId)).length;
    cost = config.divorceFine * 2 ** marriedCount;
    isSuccess = await ctx.coin.adjustCoin(session.userId, -cost, `第 ${marriedCount} 次离婚罚款`);
    if (!isSuccess) {
      return `还在冷静期，现在离要 ${cost} 次元币，你的余额不够\n等冷静期过了就免费了`;
    }
  }

  await ctx.database.set("waifu_relationships", { id: relationship.id }, { is_married: false });

  if (!cooldownPassed) {
    const coinLeft = await ctx.coin.getCoin(session.userId);
    return `你们这段关系解除了\n还在冷静期，扣了 ${cost} 次元币，还剩 ${coinLeft} 次元币`;
  }

  return Random.pick(config.divorceMessages);
}
