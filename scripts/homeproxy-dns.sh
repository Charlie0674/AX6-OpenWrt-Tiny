#!/bin/sh
# Build: prepare INIT_FILE | bundle INIT_FILE OUT.tar.gz
# Device: check | apply | rollback | reality. Never change UCI or start services.
set -eu
old=47e624476a7a409209496de47cd64f73fed7dc86698cf6d6ec2b286c25c88340
new=b918f65322cf50f06d64eb58393f4ded11a7c118a0da0ff3940681e7e77b6048
client=9d79d8556e2c611ad896ae4cbc8015539ee830d4cc607bdb466a5fc72eab4352
here=$(cd "$(dirname "$0")" && pwd)
die() { echo "HomeProxy: $*" >&2; exit 1; }
matches() {
    [ -f "$1" ] && [ ! -L "$1" ] || return 1
    sum=$(sha256sum "$1") || return 1
    [ "${sum%% *}" = "$2" ]
}
stage=
work=
cleanup() {
    [ -z "$stage" ] || rm -f "$stage"
    [ -z "$work" ] || rm -rf "$work"
}
trap cleanup EXIT
trap 'exit 1' INT TERM HUP
replace_file() {
    matches "$1" "$2" && sh -n "$1" || die "invalid source"
    stage=$(mktemp "$target.XXXXXX")
    cp -p "$target" "$stage"
    cat "$1" > "$stage"
    matches "$stage" "$2" && matches "$target" "$3" || die "unexpected checksum"
    mv -f "$stage" "$target"
    stage=
}

case ${1:-} in
prepare|bundle)
    target=$2
    work=$(mktemp -d)
    if matches "$target" "$old"; then
        patch --batch --fuzz=0 -s -o "$work/homeproxy" "$target" < "$here/../patches/homeproxy-dns.patch"
    elif matches "$target" "$new"; then
        cp "$target" "$work/homeproxy"
    else
        die "unknown HomeProxy init script, review upstream"
    fi
    matches "$work/homeproxy" "$new" && sh -n "$work/homeproxy" || die "patch failed"
    if [ "$1" = prepare ]; then
        matches "$target" "$new" || replace_file "$work/homeproxy" "$new" "$old"
    else
        cp "$0" "$work/repair.sh"
        tar -czf "$3" -C "$work" homeproxy repair.sh
    fi
    exit 0 ;;
check|apply|rollback|reality) ;;
*) die "usage: sh repair.sh check|apply|rollback|reality" ;;
esac

umask 077
target=/etc/init.d/homeproxy
dir=/etc/homeproxy/scripts
backup=/etc/homeproxy/.tide-original-init
if [ "$1" = reality ]; then
    # Inspect the effective single-node config in memory. No connection,
    # credential output, temporary JSON, or write to the live run directory.
    matches "$dir/generate_client.uc" "$client" || die "expected 1.14.0 client repair"
    work=$(mktemp -d /tmp/tide-reality.XXXXXX)
    sed '/^system(.*mkdir -p /,$d' "$dir/generate_client.uc" > "$work/check.uc"
    cat >> "$work/check.uc" <<'UC'
if (isEmpty(main_node) || main_node === 'urltest') {
    print("Single main node required\n");
    exit(1);
}
const src = uci.get_all(uciconfig, main_node);
const out = filter(removeBlankAttrs(config).outbounds, (o) => o.tag === 'main-out')[0];
const tls = out?.tls;
const reality = tls?.reality;
if (src.tls_reality !== '1') {
    print("Main node has no REALITY flag\n");
    exit(1);
}
const checks = {
    target: out?.server === src.address && out?.server_port === int(src.port),
    tls: tls?.enabled && reality?.enabled && !tls?.insecure,
    sni: !!src.tls_sni && tls?.server_name === src.tls_sni,
    fingerprint: tls?.utls?.enabled && tls.utls.fingerprint === src.tls_utls,
    public_key: !!src.tls_reality_public_key && reality?.public_key === src.tls_reality_public_key,
    short_id: (reality?.short_id || '') === (src.tls_reality_short_id || ''),
    flow: (out?.flow || '') === (src.vless_flow || '')
};
let failed = false;
for (let k in keys(checks)) {
    if (!checks[k]) failed = true;
    printf("%s: %s\n", k, checks[k] ? 'OK' : 'CHECK');
}
if (!src.tls_reality_short_id) print("short_id: empty\n");
if (!src.vless_flow) print("flow: empty\n");
exit(failed ? 1 : 0);
UC
    ucode -L "$dir" -S "$work/check.uc" 2>/dev/null || die "local mapping incomplete"
    exit 0
fi

if [ "$1" = rollback ]; then
    replace_file "$backup" "$old" "$new"
    echo "Original init script restored. Services unchanged."
    exit 0
fi
matches "$target" "$old" || matches "$target" "$new" || die "unknown installed init script"
matches "$here/homeproxy" "$new" || die "bad kit checksum"
if /usr/sbin/dnsmasq --test -C /dev/null '--nftset=/probe.invalid/4#inet#fw4#homeproxy_gfw_list_v4' >/dev/null 2>&1; then
    echo "nftset: supported"
else
    echo "nftset: unavailable. GFWList and proxy-list modes will be blocked."
    [ "$1" = apply ] || exit 2
fi
if [ "$1" = check ] || matches "$target" "$new"; then exit 0; fi
if [ ! -e "$backup" ] && [ ! -L "$backup" ]; then
    stage=$(mktemp "$backup.XXXXXX")
    cat "$target" > "$stage"
    matches "$stage" "$old" || die "backup failed"
    mv "$stage" "$backup"
    stage=
fi
matches "$backup" "$old" || die "backup conflict"
replace_file "$here/homeproxy" "$new" "$old"
echo "DNS guard installed. Services unchanged."
