import path from "path";

import {} from "@mrlingxd/koishi-plugin-renderer";
import type { Context } from "koishi";
import { h } from "koishi";

import { Config } from "./config";
import { buildRelationshipGraph } from "./graph";
import { divorce_waifu, select_waifu } from "./handlers";
import { applyModel } from "./models";
import { get_all_active_relationships } from "./repository";
import { applyCron } from "./scheduler";
import { readTarget } from "./utils";

export const name = "waifu";
export const inject = ["database", "cron", "coin", "renderer", "harbor"];
export { Config };

const packageRoot = path.resolve(__dirname, "..");

export async function apply(ctx: Context, config: Config) {
  applyModel(ctx);
  applyCron(ctx);

  // Koishi 按空白分词，紧贴指令的 QQ 提及会被当成指令名的一部分。
  ctx.guild().before("attach", (session) => {
    const { stripped } = session;
    if (stripped.content) {
      stripped.content = stripped.content.replace(/^(\/?(?:娶群友|waifu|离婚|divorce))(?=<at\b|[@＠])/i, "$1 ");
    }
  });

  ctx
    .command("waifu [对象:el]", "娶群友，月老上班到零点", { captureQuote: false })
    .alias("娶群友")
    .action(async ({ session }, elements) => {
      if (!session) throw new Error("会话对象不存在");
      if (!session.userId) {
        throw new Error("会话对象缺少 userId");
      }
      if (!session.guildId) {
        return h.quote(session.messageId) + "得去群里发「娶群友」，我才知道从哪儿挑人";
      }
      const target = readTarget(elements);
      if (target.error) return h.quote(session.messageId) + target.error;
      if (target.id && target.id === session.selfId) return "月老可是编制内的，不参与分配";
      return h.quote(session.messageId) + (await select_waifu(ctx, session, config, target.id));
    });

  // 离婚
  ctx
    .command("divorce [对象:el]", "解除一段关系，冷静期内要付次元币", { captureQuote: false })
    .alias("离婚")
    .action(async ({ session }, elements) => {
      if (!session) throw new Error("会话对象不存在");
      if (!session.guildId) {
        return h.quote(session.messageId) + "去你们结缘的群里发「离婚」就行";
      }
      const target = readTarget(elements);
      if (target.error) return h.quote(session.messageId) + target.error;
      return h.quote(session.messageId) + (await divorce_waifu(ctx, session, config, target.id));
    });

  // 关系图谱
  ctx
    .command("lovemap", "看看本群今天的红线绕成了什么样")
    .alias("婚姻图谱")
    .alias("关系图谱")
    .action(async ({ session }) => {
      if (!session) throw new Error("会话对象不存在");
      if (!session.guildId) {
        return h.quote(session.messageId) + "想看哪个群的图谱，就去那个群发「婚姻图谱」";
      }

      const prefs = await ctx.harbor.preferences(ctx.database, ctx.harbor.room(session.platform, session.guildId));
      const relationships = (await get_all_active_relationships(ctx, session.guildId)).filter(
        (x) => prefs.get(x.owner_id) !== false && prefs.get(x.waifu_id!) !== false
      );
      if (relationships.length === 0) {
        return h.quote(session.messageId) + "这张图我画完了。没错，白纸一张\n还没人成对，发「娶群友」就能开张";
      }

      const member_ids = new Set<string>();
      for (const relationship of relationships) {
        member_ids.add(relationship.owner_id);
        member_ids.add(relationship.waifu_id!);
      }

      const guildId = session.guildId;
      const members = await Promise.all(
        Array.from(member_ids).map(async (id) => {
          const member = await session.bot.getGuildMember(guildId, id);
          return {
            id,
            name: member.nick || member.user?.name || id,
            avatar: member.avatar || member.user?.avatar
          };
        })
      );
      const memberMap = new Map(members.map((member) => [member.id, member]));

      const { nodes, edges } = buildRelationshipGraph(
        relationships.map((relationship) => ({ owner_id: relationship.owner_id, waifu_id: relationship.waifu_id! })),
        memberMap
      );

      const img = await ctx.renderer.render_jsx(
        "/templates/Graph.tsx",
        { nodes, edges },
        { width: 1600, height: 1200 },
        { wait_time: 300, type: "png", scale: 1 },
        {
          root: packageRoot,
          configFile: path.resolve(packageRoot, "vite.config.ts"),
          cssUrls: ["/templates/graph.css"]
        }
      );
      return h.image(img, "image/png");
    });
}
