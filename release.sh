#!/usr/bin/env bash
# titan007-data-unlock 一键发布
# 用法: ./release.sh 1.2.2            （Release 说明自动生成）
#       ./release.sh 1.2.2 notes.md   （用指定文件作为 Release 说明）
set -euo pipefail
cd "$(dirname "$0")"

VER="${1-}"; VER="${VER#v}"
[[ $VER =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "用法: ./release.sh 1.2.2 [说明文件]"; exit 1; }
NOTES="${2-}"
TAG="v$VER"
ZIP="dist/titan007-data-unlock-$TAG.zip"

command -v git >/dev/null || { echo "缺少 git"; exit 1; }
command -v gh  >/dev/null || { echo "缺少 gh"; exit 1; }
[[ -z "$(git status --porcelain -- . ':!release.sh' ':!release.ps1' ':!dist')" ]] || { echo "工作区有未提交改动，先提交或 stash"; exit 1; }
git rev-parse -q --verify "refs/tags/$TAG" >/dev/null && { echo "tag $TAG 已存在"; exit 1; }

OLD=$(sed -n 's/.*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' manifest.json)
[[ -n $OLD ]] || { echo "读不到 manifest.json 的 version"; exit 1; }
[[ $OLD != "$VER" ]] || { echo "版本号已是 $VER"; exit 1; }

echo "==> $OLD -> $VER"

# 1) 改版本号：manifest + README 里的当前版本锚点（历史章节不动）
sed -i "s/\"version\"[[:space:]]*:[[:space:]]*\"$OLD\"/\"version\": \"$VER\"/" manifest.json
sed -i "1s/v$OLD\$/v$VER/" README.md
sed -i "s/titan007-data-unlock-v$OLD/titan007-data-unlock-$TAG/g; s|releases/tag/v$OLD|releases/tag/$TAG|g; s/当前版本 \*\*v$OLD\*\*/当前版本 **$TAG**/" README.md

# 2) 提交
git add -A
git commit -m "release: $TAG"

# 3) 打包（git archive 直接出 zip，Git Bash 不需要 zip 命令）
mkdir -p dist
rm -f "$ZIP"
git archive --format=zip -o "$ZIP" HEAD -- . ":!.gitignore" ":!.gitattributes" ":!release.ps1" ":!release.sh"

# 4) 打 tag 并推送
git tag -a "$TAG" -m "$TAG"
git push origin HEAD
git push origin "$TAG"

# 5) 创建 Release 并上传 zip
if [[ -n $NOTES ]]; then
  gh release create "$TAG" "$ZIP" --title "$TAG" --notes-file "$NOTES"
else
  gh release create "$TAG" "$ZIP" --title "$TAG" --generate-notes
fi
gh release view "$TAG" --json url --jq .url

echo "==> 发布完成 $TAG"
