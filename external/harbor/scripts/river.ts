import assert from "node:assert/strict";

import type { Context, Session } from "koishi";

import * as Fishing from "../../fishing/src";
import { save_fish } from "../../fishing/src/services";
import { FishQuality } from "../../fishing/src/types";
import { cross, feature, styleName } from "../src/lineage";
import { day, now, room } from "../src/model";

export async function checkRiver(ctx: Context, clock: (hour: number, offset?: number) => void) {
  const db = ctx.database;
  const platform = "milky";
  const guild = "700";
  const other = "800";
  const group = room(platform, guild);
  const second = room(platform, other);
  const [angler, a, b, collector, spare] = ["701", "702", "703", "704", "705"] as const;
  const users = [angler, a, b, collector, spare];
  let message = 7000;
  const session = (userId: string, guildId: string, isDirect = false) =>
    ({ userId, platform, guildId, channelId: guildId, isDirect, messageId: String(++message) }) as unknown as Session;
  const commands =
    (guildId: string, direct = false) =>
    async (user: string, name: string, arg?: number | string) => {
      const command = ctx.$commander.get(name);
      assert(command, name);
      const { args, error } = command.parse(String(arg ?? ""));
      assert(!error, error ?? name);
      const reply = await command.execute({ session: session(user, guildId, direct), args });
      assert(reply || direct, name);
      return String(reply);
    };
  const cmd = commands(guild);
  const elsewhere = commands(other);
  const cast = (user: string, length: number, guildId = guild) =>
    save_fish(ctx, session(user, guildId), { name: "鲫鱼", length, quality: FishQuality.common }, Fishing.Config(null));
  const album = async (user: string, room = group) => (await db.get("harbor_album", { room, user }))[0];
  const river = async (room = group) => (await db.get("harbor_river", { room }))[0];
  const state = async () => ({
    river: await river(),
    albums: await db.get("harbor_album", { room: group }, { sort: { user: "asc" } })
  });
  const economy = async () => ({
    bags: await db.get("fishing_record", { user_id: users }, { sort: { user_id: "asc" } }),
    catches: await db.get("harbor_log", { room: [group, second], kind: "fish" }, { sort: { id: "asc" } }),
    coins: await Promise.all(users.map((user) => ctx.coin.getCoin(user)))
  });
  const fishing = (fishing_switch: boolean) => db.upsert("channel", [{ platform, id: guild, fishing_switch }]);
  const current = async (turn: number, used: number) => {
    const r = await river();
    assert(r);
    assert.equal(r.turn, turn);
    assert.equal(r.used, used);
    assert.equal(r.day, day());
    assert.equal((await album(r.last))?.day, day());
    assert.equal(r.until.getTime(), now().add(48, "hours").valueOf());
    for (const key of ["color", "tail"] as const) assert.notEqual(feature(r.fish, key), feature(r.wild, key));
    return r;
  };

  clock(23, -1);
  assert((await cast(angler, 36)).hint.includes(styleName(11)));
  await cast(angler, 25);
  await cast(angler, 50);
  assert.equal((await album(angler))?.styles, (1 << 11) | 1);
  for (let cm = 25; cm < 50; cm++) await cast(collector, cm);
  const full = (1 << 25) - 1;
  assert.equal((await album(collector))?.styles, full);
  assert.match(await cmd(collector, "鱼谱"), /25\s*\/\s*25/);
  await elsewhere(angler, "关系设置", "开启");
  await elsewhere(angler, "放流");
  assert.equal(await river(second), undefined);
  await cast(angler, 43, other);
  assert.equal((await album(angler, second))?.styles, 1 << 18);
  const original = await economy();
  assert.equal(original.bags.length, 2);
  assert.equal(original.catches.length, 29);
  assert(original.catches.every((fish) => fish.state === "bag"));
  assert(original.coins.every((balance) => balance === 0));
  await elsewhere(angler, "放流");
  const remote = await river(second);
  assert.equal(remote?.fish, 18);

  clock(23);
  assert.match(await cmd(angler, "放流"), /关系设置\s*开启/);
  assert(!(await ctx.harbor.preferences(db, group)).get(angler));
  await cmd(angler, "关系设置", "开启");
  await fishing(false);
  await cmd(angler, "放流");
  assert.equal(await river(), undefined);
  await fishing(true);
  await cmd(angler, "放流");
  const first = await current(1, 1);
  assert.equal(first.fish, 0);
  assert.equal(first.last, angler);
  const initial = await state();
  assert.match(await cmd(a, "传色", 1), /关系设置\s*开启/);
  assert(!(await ctx.harbor.preferences(db, group)).get(a));
  for (const user of [a, b, collector, spare]) await cmd(user, "关系设置", "开启");

  const preview = await cmd(a, "传家鱼");
  assert(preview.includes(styleName(first.wild)));
  assert.match(preview, /传色\s*1/);
  assert.match(preview, /传尾\s*1/);
  await cmd(a, "鱼谱");
  for (const action of ["传色", "传尾"]) assert((await cmd(a, action)).includes(styleName(first.wild)));
  await cmd(a, "传尾", 2);
  await cmd(collector, "放流");
  await commands(guild, true)(a, "传色", 1);
  await fishing(false);
  await cmd(a, "传尾", 1);
  await fishing(true);
  assert.deepEqual(await state(), initial);
  assert.deepEqual(await river(second), remote);

  await Promise.all([cmd(a, "传色", 1), cmd(b, "传色", 1)]);
  const secondHand = await current(2, 2);
  const kept = cross(first.fish, first.wild, "color");
  assert.equal(secondHand.fish, kept.river);
  assert.equal(secondHand.streak, 2);
  assert(secondHand.last === a || secondHand.last === b);
  assert.equal((await album(secondHand.last))?.styles, 1 << kept.mine);
  const next = secondHand.last === a ? b : a;
  assert.equal(await album(next), undefined);
  const raced = await state();
  await cmd(next, "传尾", 1);
  await cmd(angler, "传色", 2);
  assert.deepEqual(await state(), raced);
  await cmd(next, "传色", 2);
  const third = await current(3, 3);
  assert.equal(third.streak, 3);
  assert.equal(third.best, 3);
  await cmd(collector, "传尾", 3);
  const fourth = await current(4, 4);
  assert.equal(fourth.fish, cross(third.fish, third.wild, "tail").river);
  assert.equal(fourth.streak, 2);
  assert.equal(fourth.best, 3);
  assert.equal((await album(collector))?.styles, full);
  const capped = await state();
  await cmd(spare, "传尾", 4);
  assert.match(await cmd(spare, "鱼谱"), /3\s*代/);
  assert.deepEqual(await state(), capped);

  clock(0, 1);
  await cmd(collector, "传尾", 4);
  assert.deepEqual(await state(), capped);
  await cmd(spare, "传尾", 4);
  const fifth = await current(5, 1);
  assert.equal((await album(spare))?.styles, 1 << cross(fourth.fish, fourth.wild, "tail").mine);
  assert.equal(fifth.streak, 3);
  await cmd(angler, "传尾", 5);
  const sixth = await current(6, 2);
  assert.equal(sixth.best, 4);
  clock(23, 2);
  assert.match(await cmd(a, "传家鱼"), /传色\s*6/);
  clock(0, 3);
  await cmd(a, "传色", 6);
  assert.equal((await river())?.turn, 6);
  await cmd(angler, "放流");
  const fresh = await current(7, 1);
  assert.equal(fresh.streak, 1);
  assert.equal(fresh.best, 4);
  assert.equal(fresh.fish, 0);
  await cmd(a, "关系设置", "关闭");
  await cmd(a, "传尾", 7);
  assert.deepEqual(await river(), fresh);
  const styles = (await album(angler))?.styles;
  await cmd(angler, "关系设置", "关闭");
  assert(!(await ctx.harbor.preferences(db, group)).get(angler));
  assert.equal((await river())?.last, "");
  assert.equal((await album(angler))?.styles, styles);
  assert.deepEqual(await economy(), original);
  console.log("PASS 传家鱼：单钓集齐、放流、抢同一手、换尾、跨群、限额、过期和退出");
}
