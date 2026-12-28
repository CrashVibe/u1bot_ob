#!/usr/bin/env bash
set -euo pipefail

variant=$1
name=$(jq -r '.name | split("/") | last' package.json)
if [[ ${GITHUB_REF_TYPE:-} == tag ]]; then
  tag_name=$GITHUB_REF_NAME
else
  tag_name=$(gh release view --json tagName --jq .tagName)
fi
upload_file="$RUNNER_TEMP/$name-$tag_name-$variant.zip"
mv "$RUNNER_TEMP/bundle.zip" "$upload_file"
gh release upload "$tag_name" "$upload_file"
