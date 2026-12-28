import type { Context } from "koishi";
import { $, h, Schema, Service } from "koishi";

import { applyModel } from "./models";
export const name = "coin";
export interface Config {}
export const Config: Schema<Config> = Schema.object({});

// 二倍均值法随机分配红包金额
function splitRedPacket(totalAmount: number, totalCount: number): number[] {
  let remaining = totalAmount;
  const amounts: number[] = [];
  for (let i = 1; i <= totalCount - 1; i++) {
    const remainCount = totalCount - i + 1;
    const avg = Math.floor(remaining / remainCount);
    let maxAmount = Math.max(1, avg * 2);
    const maxAllowed = remaining - (totalCount - i);
    maxAmount = Math.min(maxAmount, maxAllowed);
    const amount = Math.floor(Math.random() * maxAmount) + 1;
    amounts.push(amount);
    remaining -= amount;
  }
  amounts.push(remaining);
  return amounts;
}

declare module "koishi" {
  interface Context {
    coin: Coin;
  }
}

export default class Coin extends Service {
  static inject = ["database"];
  declare ctx: Context;
  constructor(ctx: Context) {
    super(ctx, "coin");
  }

  async start() {
    await applyModel(this.ctx);
    this.ctx.command("次元币", "查余额，数到最后一枚也不收手续费").action(async ({ session }) => {
      if (!session || !session.userId) {
        throw new Error("会话对象不存在");
      }
      const coinnum = await this.getCoin(session.userId);
      return h.quote(session.messageId) + `你还有 ${coinnum} 次元币`;
    });

    // 转账命令
    this.ctx.command("转账", "给群友转次元币，手续费 1%，至少 1 币").action(async ({ session }) => {
      if (!session?.userId) throw new Error("会话对象不存在");

      const elements = session.elements || [];
      const ats = elements.filter((el) => el.type === "at");
      if (ats.length !== 1) return "要转给谁呀？发「转账 @群友 金额」，一次只 @ 一个人";
      const targetId = ats[0]!.attrs.id;
      if (targetId === session.userId) return "左口袋转右口袋，还想让我赚你手续费？不转";

      // 从解析后的元素中提取文本内容（排除 at 元素），避免原始 @mention 文本干扰金额解析
      const atsIndex = elements.findIndex((el) => el.type === "at");
      const amountText = elements
        .slice(atsIndex + 1)
        .filter((el) => el.type === "text")
        .map((el) => (el.attrs as { content: string }).content)
        .join("")
        .trim();
      const amount = parseInt(amountText);
      if (isNaN(amount) || amount <= 0 || !Number.isInteger(amount)) return "金额填大于 0 的整数就行";

      const fee = Math.max(1, Math.ceil(amount * 0.01));
      const totalCost = amount + fee;

      const balance = await this.getCoin(session.userId);
      if (balance < totalCost) {
        return (
          h.quote(session.messageId) +
          `还差 ${totalCost - balance} 次元币，没转出去\n余额 ${balance}，这笔共要 ${totalCost}，含手续费 ${fee}`
        );
      }

      const sender = session.userId;
      const transferred = await this.ctx.database.transact(async (db) => {
        if (!(await this.adjustCoin(sender, -totalCost, `转账给 ${targetId}（含手续费 ${fee}）`, db))) return false;
        if (!(await this.adjustCoin(targetId, amount, `收到来自 ${sender} 的转账`, db)))
          throw new Error("转账入账失败");
        return true;
      });
      if (!transferred) return "余额不够了，这笔没转出去";

      const newBalance = await this.getCoin(session.userId);
      return (
        h.quote(session.messageId) +
        `给 ${h("at", { id: targetId })} 转了 ${amount} 次元币\n手续费 ${fee} 次元币，还剩 ${newBalance} 次元币`
      );
    });

    this.ctx
      .command("发红包 <总金额:number> <份数:number>", "把次元币分给群友，手气我不负责")
      .action(async ({ session }, total, count) => {
        if (!session?.userId) throw new Error("会话对象不存在");
        if (!session.guildId) return "在这儿发就只有我能抢了。去群里发吧";

        if (count < 2 || count > 50) return "一个红包能分 2 到 50 份";
        if (total < count) return `${total} 次元币不够分成 ${count} 份，每份至少得有 1 次元币`;

        const balance = await this.getCoin(session.userId);
        if (balance < total) {
          return h.quote(session.messageId) + `你还有 ${balance} 次元币，不够发 ${total} 次元币的红包`;
        }

        if (!(await this.adjustCoin(session.userId, -total, `发红包（${total}币/${count}份）`)))
          return "余额不够了，红包没发出去";

        const amounts = splitRedPacket(total, count);

        const expiredAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
        await this.ctx.database.create("red_packet", {
          sender: session.userId,
          guild_id: session.guildId,
          total_amount: total,
          total_count: count,
          remaining_amount: total,
          remaining_count: count,
          packages: JSON.stringify(amounts),
          created_at: new Date(),
          expired_at: expiredAt,
          is_active: true
        });

        return (
          h.quote(session.messageId) +
          `${h("at", { id: session.userId })} 发红包了！${total} 次元币分 ${count} 份\n想要就发「抢」`
        );
      });

    this.ctx.command("抢", "抢群红包，拼手速的时候到了").action(async ({ session }) => {
      if (!session?.userId) throw new Error("会话对象不存在");
      if (!session.guildId) return "红包在哪个群发的，就去那个群发「抢」";

      const now = new Date();

      const packets = await this.ctx.database.get("red_packet", {
        guild_id: session.guildId,
        is_active: true
      });

      // 过期红包：退款并停用
      for (const pkt of packets) {
        if (new Date(pkt.expired_at) < now && pkt.remaining_amount > 0) {
          await this.adjustCoin(pkt.sender, pkt.remaining_amount, `红包过期退款（${pkt.remaining_amount}币）`);
          await this.ctx.database.set("red_packet", pkt.id, {
            is_active: false
          });
        }
      }

      const validPackets = packets.filter((p) => p.remaining_count > 0 && new Date(p.expired_at) >= now);

      if (validPackets.length === 0) return "手速是够了，红包还没跟上。现在群里没包可抢";

      const available: typeof validPackets = [];
      for (const pkt of validPackets) {
        const records = await this.ctx.database.get("red_packet_record", {
          packet_id: pkt.id,
          user: session.userId
        });
        if (records.length === 0) available.push(pkt);
      }

      if (available.length === 0) return "你都领过了，换只手也不算新用户";

      const pkt = available[Math.floor(Math.random() * available.length)]!;

      const packages: number[] = JSON.parse(pkt.packages);
      const idx = Math.floor(Math.random() * packages.length);
      const amount = packages.splice(idx, 1)[0]!;

      const newRemaining = pkt.remaining_amount - amount;
      const newCount = pkt.remaining_count - 1;
      const isActive = newCount > 0;

      await this.ctx.database.set("red_packet", pkt.id, {
        remaining_amount: newRemaining,
        remaining_count: newCount,
        packages: JSON.stringify(packages),
        is_active: isActive
      });

      await this.ctx.database.create("red_packet_record", {
        packet_id: pkt.id,
        user: session.userId,
        amount,
        created_at: new Date()
      });

      await this.adjustCoin(session.userId, amount, `抢红包（来自 ${pkt.sender}）`);

      return (
        h.quote(session.messageId) +
        `${h("at", { id: session.userId })} 抢到了 ${amount} 次元币！\n${h("at", { id: pkt.sender })} 的红包${newCount ? "还剩 " + newCount + " 份" : "刚好抢完"}`
      );
    });
  }

  // 获取用户的金币数量
  public async getCoin(user: string): Promise<number> {
    const result = await this.ctx.database.get("coin", user);
    return result[0]?.coin || 0;
  }

  // 设置用户的金币数量
  async setCoin(user: string, coin: number, source: string): Promise<void> {
    await this.ctx.database.set("coin", user, { coin });
    await this.ctx.database.create("coin_source_record", {
      user,
      coin,
      date: new Date(),
      source
    });
  }

  // 加减用户的金币数量
  async adjustCoin(user: string, coin: number, source: string, db?: Context["database"]): Promise<boolean> {
    if (!db) return this.ctx.database.transact((tx) => this.adjustCoin(user, coin, source, tx));
    if (coin >= 0) await db.upsert("coin", [{ user }]);
    const result = await db.set("coin", coin < 0 ? { user, coin: { $gte: -coin } } : { user }, (row) => ({
      coin: $.add(row.coin, coin)
    }));
    if (!result.matched) return false;
    await db.create("coin_source_record", { user, coin, source, date: new Date() });
    return true;
  }

  // 检查用户是否有足够的金币
  async hasEnoughCoin(user: string, coin: number): Promise<boolean> {
    const data = await this.ctx.database.get("coin", user);
    const currentCoin = data[0]?.coin || 0;
    return currentCoin >= coin;
  }
}
