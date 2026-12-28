import { h, Random } from "koishi";

import { day, type DB, type Entry, log } from "./model";
import { goal, order } from "./sea";

export async function preferences(db: DB, room: string) {
  const rows = await db.get("harbor_social", { room });
  return new Map(rows.map((row) => [row.user, row.enabled]));
}

export async function partner(db: DB, room: string, user: string) {
  const [row] = await db.get("harbor_log", {
    room,
    day: day(),
    kind: "pair",
    state: "active",
    $or: [{ user }, { peer: user }]
  });
  return row && (row.user === user ? row.peer : row.user);
}

export async function social(db: DB, room: string, user: string, command: string, arg?: string) {
  const prefs = await preferences(db, room);
  if (command === "关系设置") {
    if (arg !== "开启" && arg !== "关闭")
      return "「关系设置 开启」：可以找搭子、娶群友，也能接力传鱼\n「关系设置 关闭」：退出这三样，清除本群双人历史，相关礼物也会撤下，不退回背包。鱼谱留着";
    const enabled = arg === "开启";
    await db.upsert("harbor_social", [{ room, user, enabled }]);
    if (!enabled) {
      await db.set("harbor_river", { room, last: user }, { last: "" });
      await db.remove("harbor_log", {
        room,
        kind: ["pair", "queue", "quiz", "date", "marry", "duo", "gift"],
        $or: [{ user }, { peer: user }]
      });
      await db.set("harbor_log", { room, kind: "fish", state: "gift", peer: user }, { state: "archived", peer: "" });
      await db.set("harbor_log", { room, kind: "fish", state: "gift", user }, { state: "archived", peer: "" });
    }
    return enabled
      ? "开好了，发「今日搭子」我就帮你找人"
      : "搭子、娶群友和传鱼接力都关了，鱼谱留着。\n已清除本群的双人记录，相关礼物也撤下了，不退回背包";
  }
  if (!prefs.get(user))
    return "这个得两个人都自愿才行\n愿意让我记下你们的互动，就发「关系设置 开启」\n发「关系设置」可以看退出规则";
  const peer = await partner(db, room, user);
  if (command === "群友关系" || command === "群友图鉴") {
    const rows = await db.get("harbor_log", {
      room,
      kind: ["pair", "marry", "date", "gift", "duo"],
      $or: [{ user }, { peer: user }]
    });
    const friends = new Map<string, Entry[]>();
    for (const row of rows) {
      const id = row.user === user ? row.peer : row.user;
      if (!prefs.get(id) || row.state === "pending") continue;
      if (!friends.has(id)) friends.set(id, []);
      friends.get(id)!.push(row);
    }
    return (
      [...friends]
        .sort((a, b) => b[1].length - a[1].length)
        .slice(0, 8)
        .map(([id, entries]) => {
          const count = (kind: Entry["kind"]) => entries.filter((x) => x.kind === kind).length;
          const title = count("duo") >= 3 ? "远洋船长" : count("pair") >= 3 ? "老搭档" : "初遇";
          return `成员 …${h.escape(id.slice(-4))} · ${title} · 搭子 ${count("pair")} / 结缘 ${count("marry")} / 约会 ${count("date")} / 送礼 ${count("gift")} / 合钓 ${count("duo")}`;
        })
        .join("\n") || "我这儿还没有你的双人记录，先试试「今日搭子」"
    );
  }
  const today = { room, day: day() };
  if (command === "今日搭子") {
    if (peer) return `还是 ${h.at(peer)}，今天不支持摇一摇换人\n能玩「默契测试」「约会」「双人钓鱼」，也能「送礼」`;
    const waiting = await db.get("harbor_log", { ...today, kind: "queue" });
    const candidates = waiting.filter((x) => x.user !== user && prefs.get(x.user));
    if (!candidates.length) {
      if (waiting.some((x) => x.user === user))
        return "好消息，你排第一。坏消息，队尾也是你\n再来个人发「今日搭子」就能开局";
      await log(db, room, user, "queue");
      return "双人模式，准备就绪 1/2\n还差一位群友发「今日搭子」，我就能开局了";
    }
    const other = Random.pick(candidates).user;
    await db.remove("harbor_log", { ...today, kind: "queue", user: [user, other] });
    await log(db, room, user, "pair", { peer: other, state: "active" });
    return `${h.at(other)} 你等的人到了！今天你俩是搭子\n先「默契测试」还是直接「约会」？实在害羞就「双人钓鱼」`;
  }
  if (!peer || !prefs.get(peer)) return "双人玩法不能左右手联机，先发「今日搭子」找个人吧";
  const kind = command === "默契测试" ? "quiz" : command === "约会" ? "date" : "duo";
  const rows = await db.get("harbor_log", { ...today, kind, user: [user, peer] });
  const done = rows.find((x) => x.state === "done");
  if (done) return done.item;
  if (kind === "quiz" && arg !== "A" && arg !== "B")
    return "看日出还是看星空？你俩各选一个\n日出发「默契测试 A」，星空发「默契测试 B」";
  if (rows.some((x) => x.user === user)) return "你发两遍也只能算一个人呀，等搭子来";
  const other = rows.find((x) => x.user === peer);
  if (!other) {
    await log(db, room, user, kind, { peer, item: kind === "quiz" ? arg : "", state: "pending" });
    if (kind === "quiz") return "收到，等搭子交卷。我不说，你也不许报答案";
    if (kind === "date") return "约是约了，人还没到。等搭子也发「约会」";
    return "鱼说两个人才肯上钩，等搭子也发「双人钓鱼」";
  }
  const item =
    kind === "quiz"
      ? other.item === arg
        ? arg === "A"
          ? "默契满分！都选了日出。现在就差解决谁叫谁起床了"
          : "默契满分！都选了星空。说实话，是不是都不想早起"
        : "一个看日出，一个看星空。懂了，谁也没说要回家"
      : kind === "date"
        ? Random.pick([
            "你俩在灯塔顶分了杯热可可，最后一口推来推去，凉了",
            "你们捡到一对海螺，试了半天，听见的都是对方在说「喂」",
            "你们说好去看海。海看了两分钟，对方的黑历史聊了俩小时",
            "你俩去水族馆约会，隔着玻璃跟昨天卖掉的鱼对上了眼",
            "你们在沙滩上写了对方的名字。涨潮了，已读，已撤回",
            "你俩在摩天轮最高点都没说话。下来同时发了句「你刚才是不是有话想说」"
          ])
        : Random.pick([
            "双生蝶鱼，你俩各钓上来一条，放一起才发现是情侣款",
            "并蒂海马，本来只缠了两根鱼线，它过来劝架，缠得更紧了",
            "连星鲈，一口咬了两个钩。鱼说它以为是双拼"
          ]) + "\n收进「双人纪念馆」了，不能卖";
  await db.set("harbor_log", other.id, { item, state: "done" });
  return item;
}

export async function useFish(
  db: DB,
  room: string,
  user: string,
  command: string,
  id: number,
  consume: (fish: Entry) => Promise<boolean>
) {
  const today = { room, user, day: day() };
  if (command === "委托") {
    const [done] = await db.get("harbor_log", { ...today, kind: "order" });
    if (done) return "今天这单你已经交过了，勋章不搞买一送一\n" + done.item;
    if (!id)
      return `今天要一条${goal()}的鱼\n从「鱼类图鉴」挑好，发「委托 编号」就能用它换一枚港口勋章，这个群每天一次`;
  }
  if (!Number.isSafeInteger(id) || id <= 0 || id > 2147483647)
    return `先看「鱼类图鉴」，挑一条还在背包里的鱼\n发「${command} 编号」会用掉这一条，之后就不能卖了`;
  const [fish] = await db.get("harbor_log", { id, user, room, kind: "fish", state: "bag" });
  if (!fish) return "没找到这条鱼，去「鱼类图鉴」看看本群还有哪些编号能用";
  const peer = command === "送礼" ? await partner(db, room, user) : "";
  if (command === "送礼" && !peer) return "这条还在你背包里，只能送给今天的搭子\n先发「今日搭子」找个人吧";
  if (command === "委托" && fish.size >= 25 !== (order() === "长"))
    return `量了两遍，还是 ${fish.size}cm。今天要${goal()}的\n鱼还在你背包里`;
  if (!(await consume(fish))) return "我翻了下背包，这条已经不在了";
  const state =
    command === "送礼"
      ? "gift"
      : command === "收藏"
        ? "tank"
        : command === "捐鱼"
          ? "public"
          : command === "料理"
            ? "cook"
            : "order";
  await db.set("harbor_log", id, { state, peer: peer || "" });
  if (state === "gift") await log(db, room, user, state, { peer, item: fish.item });
  if (state === "order" || state === "cook") {
    const item =
      state === "order" ? "港口勋章 · " + fish.item : "解锁菜谱 · " + (fish.size >= 25 ? "盐焗" : "香煎") + fish.item;
    await log(db, room, user, state, { item });
    return `${item}\n用掉了 #${id}，在「我的成就」里能看到`;
  }
  const place = peer ? "搭子的水族馆" : state === "public" ? "「群水族馆」" : "「我的水族馆」";
  return `#${id} ${fish.item} 放进${place}了\n以后卖鱼就不算它了`;
}
