export type Keep = "color" | "tail";

export const COLORS = ["墨", "月白", "青瓷", "朱砂", "琥珀"] as const;
export const TAILS = ["圆尾", "扇尾", "燕尾", "凤尾", "蝶尾"] as const;

export function styleOf(cm: number): number {
  return cm % 25;
}

export function feature(code: number, keep: Keep): string {
  return keep === "color" ? COLORS[code % 5]! : TAILS[Math.floor(code / 5) % 5]!;
}

export function styleName(code: number): string {
  return feature(code, "color") + feature(code, "tail");
}

export function wildFor(parent: number): number {
  const slot = Math.floor(Math.random() * 16);
  const color = (parent + 1 + (slot % 4)) % 5;
  const tail = (Math.floor(parent / 5) + 1 + Math.floor(slot / 4)) % 5;
  return tail * 5 + color;
}

export function cross(parent: number, wild: number, keep: Keep): { river: number; mine: number } {
  const sameColor = Math.floor(wild / 5) * 5 + (parent % 5);
  const sameTail = Math.floor(parent / 5) * 5 + (wild % 5);
  return keep === "color" ? { river: sameColor, mine: sameTail } : { river: sameTail, mine: sameColor };
}

export function carry(previous: Keep | "", count: number, keep: Keep): number {
  return previous === keep ? count + 1 : 2;
}
