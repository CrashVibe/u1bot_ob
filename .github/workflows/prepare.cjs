const { readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

const source = JSON.parse(readFileSync("package.json", "utf8"));
for (const [name, range] of Object.entries(source.dependencies)) {
  if (range === "catalog:" && !source.catalog?.[name]) throw new Error(`Missing catalog version for ${name}`);
}

const config = Bun.YAML.parse(readFileSync("koishi.yml", "utf8"));
for (const key of Object.keys(config.plugins)) {
  if (key.startsWith("@u1bot/aichat:")) delete config.plugins[key];
}
writeFileSync(join(process.argv[2], "koishi.yml"), Bun.YAML.stringify(config, null, 2));
