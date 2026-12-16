import {} from "@koishijs/plugin-adapter-qq";
import {} from "@u1bot/koishi-plugin-coin";
import type { Context } from "koishi";
import { h, Random, Schema } from "koishi";
import moment from "moment-timezone";

import { applyModel } from "./model";
import { add_cave } from "./service";
export const name = "cave";

export const inject = ["database", "coin"];
export interface Config {
  managers: Array<string>;
}

export const Config: Schema<Config> = Schema.object({
  managers: Schema.array(Schema.string()).description("管理者列表").required().default([])
});

export async function apply(ctx: Context, config: Config) {
  applyModel(ctx);
  ctx
    .command("add_cave <投稿内容:text>", "私聊投稿到回声洞，收 200 次元币")
    .alias("投稿")
    .alias("回声洞投稿")
    .action(async ({ session }, content) => {
      if (!content || !session) {
        return "内容呢？私聊发「投稿 内容」或者「匿名投稿 内容」就行";
      }
      if (session.qq) {
        return "在这个平台还用不了回声洞的这项功能";
      }
      if (session.guildId) {
        return "嘘，投稿私聊我。再大声点就不用匿名了";
      }
      return await add_cave(ctx, session, config, content, false);
    });

  ctx
    .command("add_anonymous_cave <投稿内容:text>", "私聊匿名投稿，收 400 次元币")
    .alias("匿名投稿")
    .alias("匿名回声洞投稿")
    .action(async ({ session }, content) => {
      if (!content || !session) {
        return "内容呢？私聊发「投稿 内容」或者「匿名投稿 内容」就行";
      }
      if (session.qq) {
        return "在这个平台还用不了回声洞的这项功能";
      }
      if (session.guildId) {
        return "嘘，投稿私聊我。再大声点就不用匿名了";
      }
      return await add_cave(ctx, session, config, content, true);
    });

  ctx
    .command("cave [投稿编号:number]", "随机捞一条回声洞投稿，也能按编号翻")
    .alias("回声洞")
    .action(async (_, id) => {
      const idList = await ctx.database.get("cave", {}, ["id"]);
      if (!idList.length) {
        return "我朝洞里喊了声「有人吗」\n它说「人吗……吗……」\n好吧，还没人投稿";
      }
      const targetId: number = id ? Number(id) : Random.pick(idList).id;
      const item = (await ctx.database.get("cave", { id: targetId }))[0];
      if (!item) {
        return "我没找到这条投稿，再看看编号";
      }
      let message = `回声洞 #${item.id}\n${item.content}\n————————————\n`;
      message += item.anonymous ? "匿名投稿\n" : `投稿人：${item.user_id}\n`;
      message += `时间：${new Date(item.createdAt).toLocaleString()}\n`;
      message += "\n想投一条就私聊我\n「投稿 内容」或「匿名投稿 内容」";

      return message;
    });

  ctx
    .command("tip_cave <投稿编号:number> <打赏金额:number> [...留言]", "给回声洞作者打赏次元币，附言随你")
    .alias("打赏")
    .action(async ({ session }, id, amount, ...message) => {
      if (!session || !session.userId) {
        throw new Error("会话信息缺失");
      }
      if (session.qq) {
        return "在这个平台还用不了回声洞的这项功能";
      }

      if (!Number.isInteger(amount) || amount <= 0) {
        return "打赏金额填大于 0 的整数就行";
      }

      const caveItems = await ctx.database.get("cave", { id });
      if (!caveItems[0]) {
        return `回声洞里没找到 #${id}，再看看编号`;
      }
      const cave = caveItems[0];

      if (cave.user_id === session.userId) {
        return "我知道你很欣赏作者，但作者本人不能给自己打赏";
      }

      if (!(await ctx.coin.hasEnoughCoin(session.userId, amount))) {
        return `你还有 ${await ctx.coin.getCoin(session.userId)} 次元币，不够打赏 ${amount} 次元币`;
      }

      const tipMessage = message.join(" ").trim();

      await ctx.coin.adjustCoin(session.userId, -amount, `打赏回声洞 #${id}`);
      await ctx.coin.adjustCoin(cave.user_id, amount, `收到打赏回声洞 #${id}`);

      // 通知投稿人
      const plainContent = cave.content.replace(/<[^>]+>/g, "");
      const contentPreview = plainContent.length > 50 ? plainContent.substring(0, 50) + "..." : plainContent;
      const senderName = session.username || session.userId;

      let authorNotifyMsg = `有人喜欢你投的 #${id}！@${senderName} 给你打赏了 ${amount} 次元币`;
      if (tipMessage) {
        authorNotifyMsg += `\n留言：「${tipMessage}」`;
      }
      authorNotifyMsg += `\n你写的是：${contentPreview}`;
      authorNotifyMsg += `\n当前余额：${await ctx.coin.getCoin(cave.user_id)} 次元币`;

      try {
        await session.bot.sendPrivateMessage(cave.user_id, authorNotifyMsg);
      } catch {
        // 私信通知失败不影响打赏结果
      }

      let replyMsg = `你给 #${id} 的作者打赏了 ${amount} 次元币`;
      if (tipMessage) {
        replyMsg += `\n留言：「${tipMessage}」`;
      }
      replyMsg += `\n余额：${await ctx.coin.getCoin(session.userId)} 次元币`;

      return replyMsg;
    });

  ctx
    .command("remove_cave <投稿编号> [...原因]", "删除回声洞投稿，只有作者和管理员能删")
    .alias("删除回声洞")
    .alias("删除")
    .action(async ({ session }, id, ...reason) => {
      if (!session || !session.userId) {
        throw new Error("会话信息缺失");
      }
      const reason_str = reason.join(" ");
      if (session.qq) {
        return "在这个平台还用不了回声洞的这项功能";
      }
      const cave_query = await ctx.database.get("cave", id);
      if (!cave_query[0]) {
        return "我没找到这条投稿，再看看编号";
      }
      const cave = cave_query[0];
      const isManager = config.managers.includes(session.userId);
      const isAuthor = session.userId === cave.user_id;
      if (!isManager && !isAuthor) {
        return "只有作者和管理员能删这条投稿";
      }
      await ctx.database.remove("cave", id);
      if (isManager && !isAuthor) {
        const deleteReason = reason_str || "管理员删除";
        await session.bot.sendPrivateMessage(
          cave.user_id,
          `管理员删掉了你的回声洞投稿 #${cave.id}\n内容：${cave.content}\n————————————\n原因：${deleteReason}`
        );
        return `删掉了回声洞 #${cave.id}\n${cave.content}\n————————————\n我也通知作者了`;
      }
      return `删掉了回声洞 #${cave.id}\n${cave.content}`;
    });

  ctx
    .command("cave_history", "翻翻你往回声洞里喊过什么")
    .alias("回声洞记录")
    .action(async ({ session }) => {
      if (!session || !session.userId) {
        throw new Error("会话信息缺失");
      }
      if (session.qq) {
        return "在这个平台还用不了回声洞的这项功能";
      }
      const list = await ctx.database.get("cave", {
        user_id: session.userId
      });
      if (!list.length) {
        return "你还没投过稿，嘴是真严\n想写一条就私聊发「投稿 内容」";
      }
      list.sort((a, b) => b.id - a.id);
      const msgList: h[][] = [];
      for (const item of list) {
        msgList.push([
          h.text(`[编号 #${item.id}]\n`),
          ...h.parse(item.content),
          h.text(`\n————————————\n时间：${moment(item.createdAt).format("YYYY-MM-DD HH:mm:ss")}`)
        ]);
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
              name: session.bot.user?.name || "回声洞助手"
            }),
            ...element
          )
        )
      );

      await session.send(message);
    });
}
