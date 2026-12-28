#!/usr/bin/env sh
set -eu
ARCH=${TARGETPLATFORM#linux/}
wget -O /boilerplate.zip "${LINK}${ARCH}-bun.zip"
