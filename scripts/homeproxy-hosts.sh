#!/bin/sh
# Keep the LuCI Hosts instance when the firewall widgets expect its methods.
# Used on a staged package only. No UCI, service, ACL or routing changes.
set -eu
client=$1
fw=$2
net=$3
die(){ echo "$*" >&2; exit 1; }
for f in "$client" "$fw" "$net"; do
 [ -s "$f" ] || die "Missing LuCI component: $f"
done
if ! grep -Fq 'hosts.getIPHints(' "$fw" && ! grep -Fq 'hosts.getMACHints(' "$fw"; then
 echo 'Firewall tools use the legacy host map. No change.' >&2
 exit 0
fi
for fn in getIPHints getMACHints; do
 grep -Fq "$fn(" "$net" || die "Incompatible LuCI network.js: missing $fn"
done
grep -Fq 'network.getHostHints()' "$client" || die 'Review HomeProxy host loading'
pattern='hosts[[:space:]]*=[[:space:]]*data\[2\]\?\.hosts;'
if ! grep -Eq "$pattern" "$client"; then
 grep -Eq 'hosts[[:space:]]*=[[:space:]]*data\[2\];' "$client" || die 'Unrecognized HomeProxy host assignment'
 exit 0
fi
[ "$(grep -Eo "$pattern" "$client" | wc -l)" -eq 1 ] || die 'Ambiguous HomeProxy host assignment'
tmp=$(mktemp "$client.tide.XXXXXX")
trap 'rm -f "$tmp"' EXIT
sed -E "s/$pattern/hosts = data[2];/" "$client" > "$tmp"
grep -Fq 'hosts = data[2];' "$tmp" || die 'Failed to retain the LuCI Hosts object'
chmod 0644 "$tmp"
mv -f "$tmp" "$client"
echo 'HomeProxy now passes the LuCI Hosts instance to firewall widgets.' >&2
