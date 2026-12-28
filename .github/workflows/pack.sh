#!/usr/bin/env bash
set -euo pipefail

bundle="$RUNNER_TEMP/bundle"
mkdir "$bundle"
cp -R package.json bun.lock bunfig.toml patches locales README.md LICENSE "$bundle/"
for plugin in external/*; do
  [[ "$plugin" != external/aichat && -f "$plugin/package.json" ]] || continue
  mkdir -p "$bundle/$plugin"
  for item in package.json tsconfig.json src templates resource vite.config.ts index.html; do
    if [[ -e "$plugin/$item" ]]; then
      cp -R "$plugin/$item" "$bundle/$plugin/"
    fi
  done
done

bun --no-env-file .github/workflows/prepare.cjs "$bundle"
cd "$bundle"
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 bun install --production --frozen-lockfile
zip_flags=-9qry
if [[ $OSTYPE == msys* ]]; then
  zip_flags=-9qr
fi
zip "$zip_flags" ../bundle.zip .
