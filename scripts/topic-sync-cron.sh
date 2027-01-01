#!/bin/bash
# Notion 选题库里「要做」的题 → 制作台话题管理（scripts/topic-sync.mjs --write）。
# claude-user 的 crontab，每 10 分钟（2027-01-01 装）：*/10 * * * * TOPIC_SYNC_NOTIFY=1 bash /home/claude-user/projects/promptcam-web/scripts/topic-sync-cron.sh
# 关掉：从 crontab 里删掉这一行。
# 密钥由 topic-sync.mjs 自己从 ~/.env 读，这里不碰。TOPIC_SYNC_ARGS=--one 可以让它每次只处理一条。
# 日志 ~/logs/topic-sync.log，最近一次的 JSON 在 ~/logs/topic-sync-last.json，失败次数在 ~/logs/topic-sync-state.json。
# 连续失败 3 次或 Notion 没权限会停住（之后每次退出码 3、不连网），留下 ~/logs/topic-sync-HALTED.txt。
# 停住后通知会长：TOPIC_SYNC_NOTIFY=1 才发，只发一次。
# 只试通知、不跑同步：bash scripts/topic-sync-cron.sh notify-test（发一条【测试】，结果打在屏幕上，不写日志）。
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

# 会长（尼特罗会长 · Doesworks 负责人）的 Home Chat。从 cron 里 orca orchestration send 发不了（没有发件身份），用 agent send。
HUIZHANG='orca_session_id:2f9447e0-e7cc-4d05-9a28-5836f9342df2'
tell_huizhang() {
  /home/claude-user/.config/orca/cli/bin/orca agent send "$HUIZHANG" "$1"
}

if [ "${1:-}" = notify-test ]; then
  tell_huizhang '【测试】这是选题同步（Notion 选题库 → 制作台话题管理）停住时会发的通知，现在只是试一下发不发得到，同步没有停住，也没有跑。不用处理，不用回复。'
  exit $?
fi
if [ $# -gt 0 ]; then
  echo "不认识的参数：$*" >&2
  exit 2
fi

mkdir -p ~/logs
{
  echo "== $(TZ=Australia/Sydney date '+%F %T')"
  # shellcheck disable=SC2086
  node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/topic-sync.mjs --write ${TOPIC_SYNC_ARGS:-} > ~/logs/topic-sync-last.json
  echo "exit $?"

  if [ -f ~/logs/topic-sync-HALTED.txt ] && [ ! -f ~/logs/topic-sync-HALTED.sent ] && [ "${TOPIC_SYNC_NOTIFY:-}" = 1 ]; then
    if tell_huizhang "$(cat ~/logs/topic-sync-HALTED.txt)"; then
      touch ~/logs/topic-sync-HALTED.sent
      echo "已通知会长"
    else
      echo "通知会长没发出去，下次再试"
    fi
  fi
} >> ~/logs/topic-sync.log 2>&1
