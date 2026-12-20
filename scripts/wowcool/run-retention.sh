#!/bin/sh
# SPDX-FileCopyrightText: syuilo and misskey-project
# SPDX-License-Identifier: AGPL-3.0-only
set -eu
umask 077
export PATH=/usr/bin:/bin
cd "$HOME/wowcool-prep/rc2/retention"
[ ! -e PAUSE ] || exit 0
exec 9>runner.lock
flock -n 9 || exit 0
log="run-$(date -u +%u).log"
exec >"$log" 2>&1
date -u
if timeout 12m nice -n 19 ionice -c 3 python3 -B retention.py --apply &&
   timeout 12m nice -n 19 ionice -c 3 python3 -B compact.py --apply --limit 6; then
    date -u
    echo OK
else
    rc=$?
    echo "STOP $rc"
    logger -t wowcool-retention "Cleanup stopped ($rc), see $log"
    exit "$rc"
fi
