#!/bin/sh
# Build host: prepare SCRIPT_DIR SING_BOX_MAKEFILE | bundle SCRIPT_DIR OUT.tar.gz
# Router (extracted bundle): check | apply | rollback. Never restart services.
set -eu
old=7545f12f2af648ab09c64bea943257ed5c768f8689d910d3beb9aed15b069812
new=9d79d8556e2c611ad896ae4cbc8015539ee830d4cc607bdb466a5fc72eab4352
here=$(cd "$(dirname "$0")" && pwd)
file=generate_client.uc
die() { echo "HomeProxy: $*" >&2; exit 1; }
matches() {
    [ -f "$1" ] && [ ! -L "$1" ] || return 1
    digest=$(sha256sum "$1") || return 1
    [ "${digest%% *}" = "$2" ]
}
work=
stage=
cleanup() {
    [ -z "$stage" ] || rm -f "$stage"
    [ -z "$work" ] || rm -rf "$work"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM

# Use a sibling file so a failed or partial write cannot truncate the live script.
replace_file() {
    matches "$1" "$2" || die "invalid source checksum"
    stage=$(mktemp "$target.XXXXXX")
    cp -p "$target" "$stage"
    cat "$1" > "$stage"
    matches "$stage" "$2" && matches "$target" "$3" || die "checksum changed"
    mv -f "$stage" "$target"
    stage=
}

case ${1:-} in
prepare|bundle)
    [ "$#" = 3 ] || die "expected script directory and Makefile or bundle path"
    if [ "$1" = prepare ]; then
        version=$(sed -n 's/^PKG_VERSION:=[[:space:]]*//p' "$3")
        case "$version" in
            1.11.*|1.12.*) echo "Keeping original HomeProxy for $version"; exit 0 ;;
            1.14.0) ;;
            *) die "unverified sing-box version '$version', review generator" ;;
        esac
    fi
    target="$2/$file"
    work=$(mktemp -d)
    if matches "$target" "$old"; then
        patch --batch --fuzz=0 -s -o "$work/$file" "$target" < "$here/../patches/homeproxy-singbox-1.14.patch"
    elif matches "$target" "$new"; then
        cp "$target" "$work/$file"
    else
        die "unexpected upstream generator, review before building"
    fi
    matches "$work/$file" "$new" || die "invalid patch result"
    if [ "$1" = prepare ]; then
        matches "$target" "$new" || replace_file "$work/$file" "$new" "$old"
    else
        cp "$0" "$work/repair.sh"
        tar -czf "$3" -C "$work" repair.sh "$file"
    fi
    exit 0 ;;
check|apply|rollback) ;;
*) die "usage: sh repair.sh check|apply|rollback" ;;
esac

umask 077
dir=/etc/homeproxy/scripts
target="$dir/$file"
backup="$target.tide-114.bak"
if [ "$1" = rollback ]; then
    replace_file "$backup" "$old" "$new"
    echo "Original generator restored. No service restarted."
    exit 0
fi
case "$(sing-box version | head -n 1)" in
    "sing-box version 1.14.0") ;;
    *) die "expected sing-box 1.14.0" ;;
esac
matches "$target" "$old" || matches "$target" "$new" || die "unknown installed generator"
matches "$here/$file" "$new" || die "invalid bundle"

# Validate the actual UCI input locally. Keep credentials out of logs, the
# live run directory and the backup. The patched file is hash-pinned above.
work=$(mktemp -d /tmp/tide-hp.XXXXXX)
sed -e "s|RUN_DIR + |'$work' + |g" -e "/^system('mkdir -p '/d" \
    "$here/$file" > "$work/check.uc"
ucode -L "$dir" -S "$work/check.uc" >/dev/null 2>&1 &&
    [ -s "$work/sing-box-c.json" ] || die "client generation failed"
sing-box check -c "$work/sing-box-c.json" >/dev/null 2>&1 ||
    die "client validation failed, inspect locally"
echo "Local client configuration passed sing-box check."
if [ "$1" = check ] || matches "$target" "$new"; then exit 0; fi
if [ ! -e "$backup" ] && [ ! -L "$backup" ]; then
    stage=$(mktemp "$target.XXXXXX")
    cp -p "$target" "$stage"
    matches "$stage" "$old" || die "original changed"
    mv "$stage" "$backup"
    stage=
fi
matches "$backup" "$old" || die "backup conflict"
replace_file "$here/$file" "$new" "$old"
echo "Generator installed. No service restarted."
