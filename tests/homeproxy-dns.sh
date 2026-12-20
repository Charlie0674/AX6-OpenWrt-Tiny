#!/usr/bin/env bash
# Run with upstream HomeProxy init, and dnsmasq binaries without / with nftset.
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
init=$(realpath "$1")
basic=$(realpath "$2")
full=$(realpath "$3")
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
tool="$repo/scripts/homeproxy-dns.sh"
cp "$init" original
sh "$tool" bundle original kit.tar.gz
tar xzf kit.tar.gz
cp original live
sh "$tool" prepare live
sh "$tool" prepare live
cmp live homeproxy
cp original live
sed -i -e "s|^target=/etc/init.d/homeproxy|target=$tmp/live|" \
    -e "s|^backup=/etc/homeproxy/.*|backup=$tmp/backup|" \
    -e "s|/usr/sbin/dnsmasq|$basic|" repair.sh
rc=0
sh repair.sh check || rc=$?
[[ $rc == 2 ]]
cmp live original
sh repair.sh apply
sh repair.sh apply
cmp live homeproxy
cmp backup original
sh repair.sh rollback
cmp live original
echo changed >> live
if sh repair.sh apply; then exit 1; fi
# Only exercise start_service through the DNS restart. All system calls except
# real dnsmasq --test are isolated in this directory or replaced by fixtures.
sed -n '/^start_service()/,/^		# Setup routing table/p' homeproxy |
    sed 's|/usr/sbin/dnsmasq|"$parser"|g;s|/etc/init.d/dnsmasq restart|mock_restart|g;s|/tmp/homeproxy-dns|./homeproxy-dns|g' > start.sh
printf '  fi\n}\n' >> start.sh
source start.sh
log() { echo "$*" >> messages; }
config_load() { :; }
config_get() {
    case "$3" in
        routing_mode) printf -v "$1" '%s' "$mode" ;;
        main_node|default_outbound) printf -v "$1" '%s' fixture ;;
        ipv6_support) printf -v "$1" '%s' 1 ;;
        dns_port) printf -v "$1" "%s" "${test_port:-5333}" ;;
        *) printf -v "$1" '%s' "$4" ;;
    esac
}
config_get_bool() { config_get "$@"; }
ucode() { touch generated "$RUN_DIR/sing-box-c.json"; }
mock_restart() {
    if [[ ${fail_once:-0} == 1 && ! -f restarted ]]; then
        touch restarted
        return 1
    fi
    touch restarted
}
HP_DIR=$tmp
RUN_DIR=$tmp/run
DNSMASQ_DIR=$tmp/dns/dnsmasq-homeproxy.d
CONF=homeproxy
LOG_PATH=$tmp/log
PROG=true
mkdir resources
test_port=5333; echo example.org > resources/gfw_list.txt
parser=$basic
mode=gfwlist
if start_service; then exit 1; fi
[[ ! -e generated && ! -e dns && ! -e restarted ]]
mode=global
echo example.org > resources/proxy_list.txt
if start_service; then exit 1; fi
[[ ! -e generated && ! -e dns && ! -e restarted ]]
mode=custom
start_service
[[ -f restarted && -s "$DNSMASQ_DIR/redirect-dns.conf" && ! -e "$DNSMASQ_DIR/proxy_list.conf" ]]
rm -rf dns restarted
parser=$full
mode=gfwlist
test_port=invalid
if start_service; then exit 1; fi
[[ ! -e dns && ! -e restarted ]]
test_port=5333
fail_once=1
if start_service; then exit 1; fi
[[ -f restarted && ! -e "$DNSMASQ_DIR" && ! -e dns/dnsmasq-homeproxy.conf ]]
fail_once=0
start_service
[[ -f restarted && -s dns/dnsmasq-homeproxy.conf ]]
grep -q '^nftset=.*6#inet#fw4#homeproxy_gfw_list_v6' "$DNSMASQ_DIR/gfw_list.conf"
grep -q '^nftset=.*homeproxy_wan_proxy_addr_v4' "$DNSMASQ_DIR/proxy_list.conf"
"$full" --test -C dns/dnsmasq-homeproxy.conf
if "$basic" --test -C dns/dnsmasq-homeproxy.conf 2> failure; then exit 1; fi
grep -q 'HAVE_NFTSET' failure
echo 'HomeProxy dnsmasq compatibility and rollback passed.'
