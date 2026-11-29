#!/usr/bin/env bash
# D 版备份检查点脚本 —— 供会话内调用或 Windows 任务计划程序每 10 分钟无人值守调用
# 原则：有可验证改动才提交并推送；无变化只记录，不造空提交；不强推；不改权限；不加协作者
# 只公开本任务 D 内容，排除密钥 / 真实客户证件数据 / 生产配置 / 私有日志 / 任何 A/B/C 文件

set -u
D="C:/Users/YX/Downloads/xuanjun-mini-D-workbuddy-20261129"
BRANCH="${BACKUP_BRANCH:-master}"
cd "$D" || { echo "[BACKUP] CD_FAIL"; exit 1; }

echo "[BACKUP] check time: $(date '+%Y-%m-%d %H:%M:%S')"

# 1) 无改动 → 只记录，不造空提交
if [ -z "$(git status --porcelain)" ]; then
  echo "[BACKUP] NO_CHANGE — 无变化，不造空提交"
  exit 0
fi

# 2) 暂存全部改动
git add -A || { echo "[BACKUP] ADD_FAIL"; exit 1; }

# 3) 暂存内容黑名单：文件名级（排除密钥/凭据/证件/私有日志/生产配置）
BLOCK=0
while IFS= read -r f; do
  [ -z "$f" ] && continue
  case "$f" in
    *.env|*.env.*|*credential*|*secret*|*.pem|*.p12|*.key|*idcard*|*身份证*|*bankcard*|*银行卡*|*.log|*.production*|*prod.*)
      echo "[BACKUP] BLOCK 敏感文件名: $f"; BLOCK=1 ;;
    A/*|B/*|C/*|*/A/*|*/B/*|*/C/*|*AB*/*|*ABC*/*)
      echo "[BACKUP] BLOCK A/B/C 路径: $f"; BLOCK=1 ;;
  esac
done < <(git diff --cached --name-only)
if [ "$BLOCK" -eq 1 ]; then
  git reset -q
  echo "[BACKUP] ABORT — 暂存内容命中黑名单，已全部取消暂存，未提交未推送"
  exit 2
fi

# 4) 暂存内容黑名单：内容级（密钥模式真实命中）
# 逐文件扫描以定位命中源；跳过本脚本自身（其正则字面量会造成自指误报），其余文件严格扫描
KEY_HIT=0
while IFS= read -r f; do
  [ -z "$f" ] && continue
  [ "$f" = "tools/backup-checkpoint.sh" ] && continue
  [ -f "$f" ] || continue
  if grep -iEq 'BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY|AKID[0-9A-Za-z]{16,}|sk-[A-Za-z0-9]{20,}|-----BEGIN CERTIFICATE' "$f"; then
    echo "[BACKUP] BLOCK 密钥模式命中: $f"; KEY_HIT=1
  fi
done < <(git diff --cached --name-only --diff-filter=ACM)
if [ "$KEY_HIT" -eq 1 ]; then
  git reset -q
  echo "[BACKUP] ABORT — 暂存内容命中密钥模式，已取消暂存，未提交未推送"
  exit 3
fi

# 5) 待推历史自检：独立库无 A/B/C 历史，此处仅确保无 merge 外部来源
if git log --all --oneline 2>/dev/null | grep -qiE 'merge.*(A版|B版|C版|upstream|abc)'; then
  echo "[BACKUP] WARN — 历史中出现可疑 merge，请人工复核后再推"
  exit 4
fi

# 6) 本地检查点
TS=$(date '+%Y%m%d-%H%M%S')
git commit -m "D版增量检查点 $TS (自动备份)" || { echo "[BACKUP] COMMIT_FAIL"; exit 5; }
LOCAL=$(git rev-parse HEAD)
echo "[BACKUP] LOCAL_COMMIT=$LOCAL"

# 7) 推送（普通 push，绝不 --force），禁用交互提示；失败即记录实际错误
GIT_TERMINAL_PROMPT=0 git push origin "HEAD:$BRANCH" 2>&1
PUSH_RC=$?
if [ "$PUSH_RC" -ne 0 ]; then
  echo "[BACKUP] PUSH_FAIL rc=$PUSH_RC — 本地检查点 $LOCAL 已保留；请查实际错误（权限/网络），未强推"
  exit 6
fi

# 8) 核对远端提交哈希
REMOTE=$(git ls-remote origin "refs/heads/$BRANCH" 2>/dev/null | awk '{print $1}')
if [ "$LOCAL" = "$REMOTE" ]; then
  echo "[BACKUP] BACKUP_OK local=$LOCAL remote=$REMOTE branch=$BRANCH"
  exit 0
else
  echo "[BACKUP] HASH_MISMATCH local=$LOCAL remote=$REMOTE — 推送后哈希不一致，请人工核对"
  exit 7
fi
