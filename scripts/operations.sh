#!/usr/bin/env bash
# SPDX-FileCopyrightText: syuilo and misskey-project
# SPDX-License-Identifier: AGPL-3.0-only
# Run from the Compose project directory. No automatic deletion of backups or databases.
set -euo pipefail
umask 077

fail() { echo "$*" >&2; exit 1; }
database() { docker compose exec -T db sh -eu -c "$@"; }
digest() {
	if command -v sha256sum >/dev/null; then sha256sum; else shasum -a 256; fi | awk '{print $1}'
}
space() {
	local free
	free=$(df -Pk "$1" | awk 'END {print $4}')
	[[ $free =~ ^[0-9]+$ && $free -ge $2 ]] || fail "Insufficient free space at $1 ($free KiB available, $2 required)"
	echo "$1 available_kib=$free" >&2
}
verify() {
	[[ -s "$1" && -s "$1.sha256" ]] || fail 'Missing dump or checksum'
	local hash
	hash=$(digest <"$1")
	[[ $hash =~ ^[a-f0-9]{64}$ && $hash == "$(cat "$1.sha256")" ]] || fail 'Backup checksum mismatch'
	database 'pg_restore --list >/dev/null' <"$1"
}

minimum=${MIN_FREE_KIB:-2097152}
[[ $minimum =~ ^[1-9][0-9]{0,14}$ ]] || fail 'Invalid MIN_FREE_KIB'
case ${1:-} in
backup)
	dir=${2:?Provide an absolute backup directory outside the checkout}
	[[ $dir == /* ]] || fail 'Use an absolute path'
	mkdir -p "$dir"
	size=$(database 'psql -XAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT pg_database_size(current_database()) / 1024"')
	[[ $size =~ ^[0-9]+$ ]] || fail 'Cannot estimate database size'
	space "$dir" "$((minimum + size))"
	stage=$(mktemp -d "$dir/.partial.XXXXXXXX")
	trap 'rm -f "$stage/site.dump" "$stage/site.dump.sha256"; rmdir "$stage"' EXIT
	file="$stage/site.dump"
	database 'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"' >"$file"
	digest <"$file" >"$file.sha256"
	verify "$file"
	target="$dir/wowcool-$(date -u +%Y%m%dT%H%M%SZ)-${stage##*.}"
	mv "$stage" "$target"
	trap - EXIT
	echo "$target/site.dump"
	;;
verify) verify "${2:?Provide a dump path}" ;;
restore)
	file=${2:?Provide a trusted dump path}
	target=${3:?Provide a fresh wc_restore_ database name}
	[[ $target =~ ^wc_restore_[a-z0-9_]{1,40}$ ]] || fail 'Invalid recovery database name'
	verify "$file"
	space ./db "$minimum"
	database 'test "$POSTGRES_DB" != "$1"; createdb -U "$POSTGRES_USER" -T template0 "$1"' sh "$target"
	database 'pg_restore -U "$POSTGRES_USER" --no-owner --no-privileges --single-transaction --exit-on-error -d "$1"' sh "$target" <"$file"
	database 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$1"' sh "$target" <<'SQL'
SELECT current_database(), (SELECT count(*) FROM migrations) AS migrations,
 (SELECT count(*) FROM "user") AS users, (SELECT count(*) FROM note) AS notes,
 (SELECT count(*) FROM chat_message) AS messages, (SELECT count(*) FROM drive_file) AS media,
 (SELECT count(*) FROM community_work) AS works, (SELECT count(*) FROM work_rating) AS ratings;
SQL
	;;
status)
	shift
	for path in . ./db ./redis ./files "$@"; do
		space "$path" "$minimum"
	done
	docker compose ps
	database 'psql -XAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT pg_database_size(current_database()), count(*) FROM migrations"'
	info=$(docker compose exec -T redis redis-cli --raw INFO persistence | tr -d '\r')
	for key in loading:0 aof_enabled:1 aof_last_write_status:ok aof_last_bgrewrite_status:ok rdb_last_bgsave_status:ok; do
		grep -qx "$key" <<<"$info" || fail "Redis persistence check failed ($key)"
	done
	if [[ -n ${WOWCOOL_HEALTH_URL:-} ]]; then
		code=$(curl --max-time 5 -so /dev/null -w '%{http_code}' "$WOWCOOL_HEALTH_URL")
		[[ $code == 200 ]] || fail "Web readiness failed ($code)"
	else
		docker compose exec -T web bash /misskey/healthcheck.sh
	fi
	echo 'Services ready'
	;;
*) fail 'Usage: operations.sh backup DIR | verify FILE | restore FILE wc_restore_NAME | status [PATH ...]' ;;
esac
