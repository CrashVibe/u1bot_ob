import { h, Random } from "koishi";
import { day, log, type DB, type Entry } from "./model";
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
      return "「关系设置 开启」允许记录双方同意的关系；「关闭」退出搭子、拒绝娶群友，清除本群双人历史。";
    const enabled = arg === "开启";
    await db.upsert("harbor_social", [{ room, user, enabled }]);
    if (!enabled) {
      await db.remove("harbor_log", {
        room,
        kind: ["pair", "queue", "quiz", "date", "marry", "duo", "gift"],
        $or: [{ user }, { peer: user }]
      });
      await db.set("harbor_log", { room, kind: "fish", state: "gift", peer: user }, { state: "archived", peer: "" });
      await db.set("harbor_log", { room, kind: "fish", state: "gift", user }, { state: "archived", peer: "" });
    }
    return enabled ? "已开启，发「今日搭子」加入今天的匹配。" : "已退出并清除本群双人历史。";
  }
  if (!prefs.get(user)) return "双人玩法需双方自愿。发「关系设置 开启」允许记录本群关系，随时可关闭。";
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
        .join("\n") || "还没有共同回忆，试试「今日搭子」。"
    );
  }
  const today = { room, day: day() };
  if (command === "今日搭子") {
    if (peer) return `今日搭子：${h.at(peer)} · 默契测试 / 约会 / 双人钓鱼 / 送礼`;
    const waiting = await db.get("harbor_log", { ...today, kind: "queue" });
    const candidates = waiting.filter((x) => x.user !== user && prefs.get(x.user));
    if (!candidates.length) {
      if (!waiting.some((x) => x.user === user)) await log(db, room, user, "queue");
      return "已加入今天的搭子队列，等另一位群友发「今日搭子」。";
    }
    const other = Random.pick(candidates).user;
    await db.remove("harbor_log", { ...today, kind: "queue", user: [user, other] });
    await log(db, room, user, "pair", { peer: other, state: "active" });
    return `和 ${h.at(other)} 配对成功！试试「默契测试」「约会」或「双人钓鱼」。`;
  }
  if (!peer || !prefs.get(peer)) return "先发「今日搭子」匹配吧。";
  const kind = command === "默契测试" ? "quiz" : command === "约会" ? "date" : "duo";
  const rows = await db.get("harbor_log", { ...today, kind, user: [user, peer] });
  const done = rows.find((x) => x.state === "done");
  if (done) return done.item;
  if (kind === "quiz" && arg !== "A" && arg !== "B")
    return "去看 A 日出 还是 B 星空？两人分别发「默契测试 A」或「默契测试 B」。";
  if (rows.some((x) => x.user === user)) return "已经选好啦，等搭子回应。";
  const other = rows.find((x) => x.user === peer);
  if (!other) {
    await log(db, room, user, kind, { peer, item: kind === "quiz" ? arg : "", state: "pending" });
    return `等搭子也发「${command}」就能揭晓。`;
  }
  const item =
    kind === "quiz"
      ? other.item === arg
        ? "默契满分！你们选了一样的风景。"
        : "一个等日出，一个等星空，刚好看一整天。"
      : kind === "date"
        ? Random.pick(["你们在灯塔顶分了一杯热可可。", "你们捡到一对能听见彼此的海螺。", "你们乘末班渡轮追上了落日。"])
        : Random.pick(["双生蝶鱼", "并蒂海马", "连星鲈"]) + " · 已收入双人纪念馆，不可出售。";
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
    if (done) return "今天的委托已完成 · " + done.item;
    if (!id) return `今日委托：交一条${goal()}的鱼，获得港口勋章。发「委托 编号」，每天一次。`;
  }
  if (!Number.isSafeInteger(id) || id <= 0 || id > 2147483647)
    return `发「${command} 编号」，从「鱼类图鉴」选一条本群新钓的鱼。`;
  const [fish] = await db.get("harbor_log", { id, user, room, kind: "fish", state: "bag" });
  if (!fish) return "没找到这条可用的鱼，看看「鱼类图鉴」吧。";
  const peer = command === "送礼" ? await partner(db, room, user) : "";
  if (command === "送礼" && !peer) return "先匹配「今日搭子」，只能向搭子送礼。";
  if (command === "委托" && fish.size >= 25 !== (order() === "长")) return "这次委托需要" + goal() + "的鱼。";
  if (!(await consume(fish))) return "背包没有这条鱼了。";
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
    return item + "，已收入「我的成就」。";
  }
  return (
    fish.item +
    " 已放入" +
    (peer ? "搭子的水族馆" : state === "public" ? "群水族馆" : "我的水族馆") +
    "，不再参与卖鱼。"
  );
}
