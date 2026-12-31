#!/usr/bin/env python3
"""Offline fixture test. Pass an unmodified HomeProxy scripts directory.
PATH must contain ucode (fs, math) and sing-box 1.14.0. No router required.
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

source = Path(sys.argv[1]).resolve()
tool = Path(__file__).resolve().parents[1] / 'scripts/homeproxy-singbox.sh'
client = 'generate_client.uc'
baseline = (source / client).read_bytes()
data = {
    'infra': {'ntp_server': 'nil', 'sniff_override': '1'},
    'config': {'main_node': 'test', 'main_udp_node': 'same', 'routing_mode': 'gfwlist',
               'dns_server': '8.8.8.8', 'ipv6_support': '1'},
    'test': {'type': 'socks', 'address': 'proxy.example.com', 'port': '8443'},
    'other': {'type': 'shadowsocks', 'address': '192.0.2.2', 'port': '9080',
              'shadowsocks_encrypt_method': 'aes-128-gcm', 'password': 'fixture'},
    'dns': {'default_server': 'local-dns', 'independent_cache': '1'},
    'routing': {'default_outbound': 'direct-out', 'domain_strategy': 'prefer_ipv4'},
    'routing_rule': [{'enabled': '1', 'domain_suffix': ['example.org'], 'action': 'reject'}],
    'server': [{'.name': 'example', 'enabled': '1', 'type': 'socks', 'port': '9900'}]
}


def run(*cmd, fail=False):
    out = subprocess.run(cmd, cwd=root, env=dict(os.environ, FIXTURE=json.dumps(data)),
                         text=True, capture_output=True, timeout=15)
    assert (out.returncode != 0) == fail, (cmd, out.stdout, out.stderr)
    return out.stdout + out.stderr


def generate(name=client):
    run('ucode', '-L', root, '-S', name)


def check():
    generate()
    run('sing-box', 'check', '-c', 'sing-box-c.json')
    obj = json.loads((root / 'sing-box-c.json').read_text())
    tags = [item['tag'] for item in obj['inbounds']]
    assert not any({'sniff', 'sniff_override_destination'} & item.keys() for item in obj['inbounds'])
    rules = obj['route']['rules']
    assert rules[0] == {'inbound': 'dns-in', 'action': 'hijack-dns'}
    assert rules[1] == {'inbound': tags[1:], 'action': 'sniff'}
    assert tags[:2] == ['dns-in', 'mixed-in']
    return obj


with tempfile.TemporaryDirectory(prefix='hp-test-') as tmp:
    root = Path(tmp)
    assert run('sing-box', 'version').splitlines()[0] == 'sing-box version 1.14.0'
    for name in (client, 'generate_server.uc'):
        shutil.copy(source / name, root)
    (root / 'resources').mkdir()
    for key in ('direct', 'proxy'):
        (root / 'resources' / (key + '_list.txt')).write_text(key + '.example.org\n')
    # Redirect all paths to the fixture. No system UCI, ubus, DNS or URLs are queried.
    lib = (source / 'homeproxy.uc').read_text()
    lib = lib.replace('/etc/homeproxy', tmp).replace('/var/run/homeproxy', tmp)
    lib = lib.replace("import { urldecode_params } from 'luci.http';", "const urldecode_params = () => ({});")
    lib = lib[:lib.index('const ret = system(')] + "return datatype != 'ip6addr';\n" + lib[lib.index('};\n/* String helper end'):]
    (root / 'homeproxy.uc').write_text(lib)
    (root / 'ubus.uc').write_text("export function connect(){return {call:()=>({'dns-server':['192.0.2.53']})};};")
    (root / 'uci.uc').write_text("""
export function cursor() {
    const d = json(getenv('FIXTURE'));
    return { load: () => true, get: (c,s,k) => d[s]?.[k], get_all: (c,s) => d[s],
             foreach: (c,s,fn) => map(d[s] || [],fn) };
};
""")
    generate()
    assert 'inbounds[1]: legacy inbound fields' in run('sing-box', 'check', '-c', 'sing-box-c.json', fail=True)
    run('sh', tool, 'bundle', root, 'bundle.tar.gz')
    (root / 'Makefile').write_text('PKG_VERSION:=1.14.0\n')
    for _ in range(2):
        run('sh', tool, 'prepare', root, 'Makefile')
    patched = (root / client).read_bytes()
    assert len(patched) < len(baseline)
    (root / 'Makefile').write_text('PKG_VERSION:=1.15.0\n')
    run('sh', tool, 'prepare', root, 'Makefile', fail=True)
    cfg = data['config']
    for mode in ('gfwlist', 'global', 'proxy_mainland_china', 'bypass_mainland_china', 'custom'):
        cfg['routing_mode'] = mode
        for proxy in ('redirect_tproxy', 'redirect_tun', 'tun'):
            cfg['proxy_mode'] = proxy
            obj = check()
            assert [i['type'] for i in obj['inbounds'][2:]] == proxy.split('_')
            assert obj['route']['final'] == ('direct-out' if mode == 'custom' else 'main-out')
            if mode == 'custom':
                assert obj['dns']['final'] == 'system-dns'
                assert [r['action'] for r in obj['route']['rules'][2:]] == ['resolve', 'reject']
            else:
                assert obj['route']['rules'][2]['outbound'] == 'direct-out'
            if mode == 'bypass_mainland_china':
                a, b = obj['dns']['rules'][-2:]
                assert a['action'] == 'evaluate' and a['invert'] and a['server'] == 'china-dns'
                assert b == {'action': 'respond', 'rule_set': 'geoip-cn', 'match_response': True}
                assert obj['dns']['final'] == 'main-dns'
    cfg.update(routing_mode='bypass_mainland_china', proxy_mode='redirect_tproxy', ipv6_support='0',
               main_udp_node='other', dns_server='https://dns.example.com/dns-query')
    assert check()['route']['rules'][3]['outbound'] == 'main-udp-out'
    cfg.update(main_udp_node='nil')
    assert len(check()['inbounds']) == 3
    cfg.update(main_udp_node='same', main_node='urltest', main_urltest_nodes=['test', 'other'])
    check()
    data['test'].update(type='vless', uuid='11111111-1111-4111-8111-111111111111', tls='1',
                        tls_utls='chrome', tls_sni='example.org', transport='ws', ws_path='/')
    cfg['main_node'] = 'test'
    check()
    generate('generate_server.uc')
    run('sing-box', 'check', '-c', 'sing-box-s.json')
    print('Reproduced original failure. 19 client checks + 1 server check passed.')

    # Exercise the real installer in a temporary router layout.
    (root / 'kit').mkdir()
    run('tar', 'xzf', 'bundle.tar.gz', '-C', 'kit')
    repair = root / 'kit/repair.sh'
    repair.write_text(repair.read_text().replace('dir=/etc/homeproxy/scripts', 'dir=' + tmp))
    target = root / client
    target.write_bytes(baseline + b' ')
    run('sh', repair, 'apply', fail=True)
    assert target.read_bytes() == baseline + b' '
    target.write_bytes(baseline)
    (root / 'sing-box-c.json').write_text('untouched')
    data['test']['type'] = 'invalid-fixture'
    run('sh', repair, 'apply', fail=True)
    assert target.read_bytes() == baseline
    data['test']['type'] = 'vless'
    run('sh', repair, 'check')
    assert target.read_bytes() == baseline
    for _ in range(2):
        run('sh', repair, 'apply')
        assert target.read_bytes() == patched
    backup = root / (client + '.tide-114.bak')
    assert backup.read_bytes() == baseline
    backup.write_bytes(b'bad')
    run('sh', repair, 'rollback', fail=True)
    assert target.read_bytes() == patched
    backup.write_bytes(baseline)
    run('sh', repair, 'rollback')
    assert target.read_bytes() == baseline
    assert (root / 'sing-box-c.json').read_text() == 'untouched'
    print('Version, checksum, preflight, idempotence and rollback checks passed.')


    # Synthetic VLESS/REALITY fixture, never connect or print node values.
    data['test'].update(tls_reality='1', tls_reality_public_key='AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE',
                        tls_reality_short_id='a1b2c3d4', vless_flow='xtls-rprx-vision')
    for key in ('transport', 'ws_path'):
        data['test'].pop(key)
    target.write_bytes(patched)
    node = data['test']
    out = next(o for o in check()['outbounds'] if o['tag'] == 'main-out')
    assert out['flow'] == node['vless_flow']
    assert out['tls']['server_name'] == node['tls_sni']
    assert out['tls']['utls'] == {'enabled': True, 'fingerprint': node['tls_utls']}
    assert out['tls']['reality'] == {'enabled': True, 'public_key': node['tls_reality_public_key'],
                                     'short_id': node['tls_reality_short_id']}
    diag = root / 'diagnose.sh'
    diag.write_text(tool.with_name('homeproxy-dns.sh').read_text().replace('dir=/etc/homeproxy/scripts', 'dir=' + tmp))
    (root / 'sing-box-c.json').write_text('untouched')
    report = run('sh', diag, 'reality')
    assert report.count(': OK') == 7
    data['test']['tls_insecure'] = '1'
    report += run('sh', diag, 'reality', fail=True)
    assert 'tls: CHECK' in report
    assert not any(node[k] in report for k in ('address', 'uuid', 'tls_sni', 'tls_reality_public_key',
                                               'tls_reality_short_id', 'vless_flow'))
    assert (root / 'sing-box-c.json').read_text() == 'untouched'
    print('REALITY fixture, field mapping and redaction checks passed.')
