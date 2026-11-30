#!/bin/bash
# Usage: ./deploy.sh <chemin du HTML de l'appli> <message>
set -e
cd "$(dirname "$0")"
cp "$1" src/app-claude.html
node build.mjs
git add src/app-claude.html site/index.html
git -c user.name=steevycarien -c user.email=steevycarien@users.noreply.github.com commit -qm "$2

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_015FYvqRGdvo6MC3vGQCBr5S"
git push 2>&1 | tail -1
cp src/app-claude.html /mnt/project-files/skullking/site-public/src/app-claude.html
cp site/index.html /mnt/project-files/skullking/site-public/site/index.html
