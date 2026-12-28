import assert from "node:assert/strict";

import { carry, COLORS, cross, feature, styleName, styleOf, TAILS, wildFor } from "../src/lineage";

assert.deepEqual(COLORS, ["墨", "月白", "青瓷", "朱砂", "琥珀"]);
assert.deepEqual(TAILS, ["圆尾", "扇尾", "燕尾", "凤尾", "蝶尾"]);
assert.equal(styleOf(0), 0);
assert.equal(styleOf(25), 0);
assert.equal(styleName(0), "墨圆尾");
assert.equal(styleName(11), "月白燕尾");
assert.equal(styleName(18), "朱砂凤尾");
assert.deepEqual(cross(11, 18, "color"), { river: 16, mine: 13 });
assert.deepEqual(cross(11, 18, "tail"), { river: 13, mine: 16 });
assert.deepEqual(cross(1, 5, "tail"), { river: 0, mine: 6 });
assert.deepEqual(cross(1, 5, "color"), { river: 6, mine: 0 });

assert.equal(carry("", 1, "color"), 2);
assert.equal(carry("", 1, "tail"), 2);
assert.equal(carry("color", 4, "color"), 5);
assert.equal(carry("tail", 4, "tail"), 5);
assert.equal(carry("color", 4, "tail"), 2);
assert.equal(carry("tail", 4, "color"), 2);

const random = Math.random;
let pairs = 0;
try {
  for (let parent = 0; parent < 25; parent++) {
    assert.equal(styleOf(100 + parent), parent);
    assert.equal(feature(parent, "color"), COLORS[parent % 5]);
    assert.equal(feature(parent, "tail"), TAILS[Math.floor(parent / 5)]);
    const seen = new Set<number>();
    for (let slot = 0; slot < 16; slot++) {
      Math.random = () => (slot + 0.5) / 16;
      const wild = wildFor(parent);
      assert(Number.isInteger(wild) && wild >= 0 && wild < 25);
      assert.notEqual(wild % 5, parent % 5);
      assert.notEqual(Math.floor(wild / 5), Math.floor(parent / 5));
      seen.add(wild);

      const { river, mine } = cross(parent, wild, "color");
      assert.equal(river % 5, parent % 5);
      assert.equal(Math.floor(river / 5), Math.floor(wild / 5));
      assert.equal(mine % 5, wild % 5);
      assert.equal(Math.floor(mine / 5), Math.floor(parent / 5));
      assert.deepEqual(cross(parent, wild, "tail"), { river: mine, mine: river });
    }
    assert.equal(seen.size, 16);
    pairs += seen.size;
  }
} finally {
  Math.random = random;
}
assert.equal(pairs, 400);
console.log("lineage: 400 pairs ok");
