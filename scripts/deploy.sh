#!/usr/bin/env bash
# 部署：本地打包 → 作为新版本传上去 → 切换 current → 重启 → 检查。检查不过自动切回上一个版本。只保留最近 5 个版本。
# 第一次部署前，服务器上要先建好服务账号、/etc/sdc-search.env 和 systemd 服务（见 deploy/）。
set -euo pipefail

HOST=${DEPLOY_HOST:?要设 DEPLOY_HOST，比如服务器的 SSH 别名}
SITE=${DEPLOY_SITE:?要设 DEPLOY_SITE，比如 https://search.example.com}
ROOT=/opt/sdc-search
REL=$(date +%Y%m%d-%H%M%S)
cd "$(dirname "$0")/.."

pnpm check
pnpm test
pnpm build
echo "→ 上传版本 $REL"
# 产物结构：releases/<版本>/server/src、releases/<版本>/web
tar -czf - -s '#^web/dist#web#' server/src web/dist | ssh "$HOST" "
  set -e
  sudo -n mkdir -p $ROOT/releases/$REL
  sudo -n tar -xzf - -C $ROOT/releases/$REL
  sudo -n chmod -R a+rX $ROOT/releases/$REL
  readlink -f $ROOT/current > /tmp/sdc-search-prev 2>/dev/null || : > /tmp/sdc-search-prev
  sudo -n ln -sfn $ROOT/releases/$REL $ROOT/current
  sudo -n systemctl restart sdc-search
"
sleep 2

# 中间层在服务器本机要能答话；公网没登录应该被网关挡下、跳去登录
health=$(ssh "$HOST" "curl -s -m 10 http://127.0.0.1:\$(sudo -n grep -oP '^PORT=\K.*' /etc/sdc-search.env)/api/health" || true)
code=$(curl -s -o /dev/null -m 15 -w '%{http_code}' -H 'Accept: text/html' "$SITE/" || echo 000)
if [[ "$health" != *'"ok":true'* ]] || [ "$code" != 302 ]; then
  echo "✗ 检查没过（中间层：${health:-没有回应}，公网：$code），切回上一个版本"
  ssh "$HOST" "prev=\$(cat /tmp/sdc-search-prev); if [ -n \"\$prev\" ]; then sudo -n ln -sfn \"\$prev\" $ROOT/current; sudo -n systemctl restart sdc-search; echo 已切回 \$prev; else echo 没有上一个版本，需要手动处理; fi"
  exit 1
fi
ssh "$HOST" "cd $ROOT/releases && ls -1t | tail -n +6 | xargs -r sudo -n rm -rf"
echo "→ 已上线 $REL：$SITE"
