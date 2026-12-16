import type { Context } from "koishi";
import { h, Schema } from "koishi";
import {} from "koishi-plugin-cron";

import { renderDdcheckImage } from "./render";
import { getMedalList, getUserInfo, type UserInfo } from "./services/bilibili";
import { getVtbList, updateVtbList } from "./services/vtb";

export const name = "ddcheck";
export const inject = ["renderer", "BiliBiliLogin", "BiliBiliSearch", "cron"];

export interface Config {}

export const Config: Schema<Config> = Schema.object({});

export function apply(ctx: Context) {
  ctx.cron("0 0 */3 * * *", async () => {
    await updateVtbList(ctx);
  });
  ctx.command("查成分 <昵称或UID:text>", "用 B 站昵称或 UID 查虚拟主播关注情况").action(async (_, name) => {
    if (!name) {
      return "瓜子都备好了，查谁？在「查成分」后面加 B 站昵称或 UID";
    }
    let uid: number | undefined;
    if (/^\d+$/.test(name)) {
      uid = Number(name);
    } else {
      uid = await ctx.BiliBiliSearch.getSearchRequestByType("bili_user", name).then((result) => {
        if (result?.data?.result?.length) {
          return (result.data.result[0] as { mid: number }).mid;
        }
      });
    }
    if (!uid) {
      return `没搜到「${h.escape(name)}」，用 B 站 UID 试试`;
    }
    let fetchedUserInfo: UserInfo;
    try {
      fetchedUserInfo = await getUserInfo(ctx, uid);
    } catch (error) {
      ctx.logger.error(`获取用户信息失败: ${error}`);
      return "我没查到这个账号的资料，看看名字对不对";
    }
    const vtbList = await getVtbList(ctx);
    if (!vtbList.length) {
      return "这次没拿到虚拟主播名单，等会儿再查吧";
    }
    const medalList = await getMedalList(ctx, uid);
    let image;
    try {
      image = await renderDdcheckImage(fetchedUserInfo, vtbList, medalList, ctx);
    } catch (error) {
      ctx.logger.error(`生成图片失败: ${error}`);
      return "资料查到了，图没画出来，等会儿再试试";
    }
    return h.image(image, "image/png");
  });
}
