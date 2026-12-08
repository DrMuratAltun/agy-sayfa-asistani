#!/bin/sh
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
export PYTHONUNBUFFERED=1
exec /usr/bin/python3 -u "$(cd "$(dirname "$0")" && pwd)/agy_native_host.py"
