import type { Element, Session } from "koishi";

export function readTarget(elements: Element[] = []) {
  const targets = elements.filter((el) => el.type === "at");
  if (targets.length > 1) return { error: "红线不是网线，一次只 @ 一个人" };
  const id = targets[0]?.attrs.id;
  if (typeof id === "string" && id) return { id };
  if (elements.length) return { error: "名字我看见了，人没点到。输入 @ 后从 QQ 群成员里选一下吧" };
  return {};
}

/**
 * 获取可用的群成员列表
 *
 * 排除：机器人自己、QQ 机器人（自带的那种）
 */
export async function getAvailableGroupMembers(session: Session): Promise<string[]> {
  if (!session.guildId) throw new Error("会话不在群组中");
  const members = await session.bot.getGuildMemberList(session.guildId);
  return members.data
    .filter((member) => {
      if (member.user?.isBot) return false;
      if (member.user?.id === "2854196310") return false;
      return true;
    })
    .map((member) => member.user?.id)
    .filter((id): id is string => typeof id === "string");
}
