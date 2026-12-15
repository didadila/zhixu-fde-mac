#!/bin/bash
set -eu
cd "$(dirname "$0")"
umask 077
export PATH="$HOME/.pyenv/shims:/opt/homebrew/bin:/usr/local/bin:$PATH"
py="${PYTHON:-python3}"
if [ -x .venv/bin/python ]; then py=.venv/bin/python; fi
if ! "$py" -B -c 'import sys,cryptography;assert sys.version_info>=(3,10)' 2>/dev/null; then
  echo '需要 Python 3.10+ 与 cryptography。请按 README 安装后再试。'; exit 1
fi
if [ "${1:-}" = capture ]; then
  "$py" -B capture.py
  exit
fi
if [ "${1:-}" = demo ]; then
  port=8765
  flag=--demo
elif [ "${1:-}" = content ]; then
  port=8767
  flag=--content
else
  port=8766
  flag=""
fi
url="http://127.0.0.1:$port"
if curl --noproxy '*' -fsS --max-time 2 "$url/" 2>/dev/null | grep -q '知序 · AI 销售助手'; then
  echo "服务正在运行 $url"
  open "$url"
  exit
fi
echo "访问 ${url}，保持此窗口开启。按 Control+C 停止服务。"
SALES_OPEN="${SALES_OPEN:-1}" "$py" -B server.py $flag
