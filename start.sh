#!/usr/bin/env bash
cd "$(dirname "$0")"
[ -d node_modules ] || npm install --omit=dev
# OWNER_PASSWORD is only used the FIRST time (to create the owner account). Remove it afterwards.
# export OWNER_PASSWORD='choose-a-strong-password'
export STRICT_INTEGRITY=1
node server.js
