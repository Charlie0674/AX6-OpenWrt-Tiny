"""Offline RC3 smoke test. UCODE + fs module, matching HP_SCRIPTS; no real ubus or network."""
import json, os, subprocess, tempfile
from pathlib import Path

hp=Path(os.environ['HP_SCRIPTS']).resolve()
helper=Path('luci-theme-tide/root/usr/libexec/tide-homeproxy')
if not helper.exists(): helper=Path('packages')/helper
with tempfile.TemporaryDirectory() as tmp:
    d=Path(tmp)
    def script(name,data):
        f=d/name
        f.write_text('#!/bin/sh\ncd '+tmp+'\n'+data+'\n')
        f.chmod(0o700)
        return str(f)
    (d/'homeproxy.uc').write_text((hp/'homeproxy.uc').read_text().replace('/var/run/homeproxy',tmp))
    (d/'luci').mkdir()
    (d/'luci/http.uc').write_text('export function urldecode_params(){return {};}\n')
    (d/'fixture.uc').write_text("""
export function cursor(){
 const d=json(getenv("FIXTURE"));
 return {get:(c,s,k)=>d[s]?.[k], get_all:(c,s)=>d[s]};
}
export function connect(){
 return {call:()=>getenv('NO_STATUS') ? null : ({homeproxy:{instances:{'sing-box-c':{running:getenv('RUNNING')=='1'},'sing-box-s':{running:getenv('SERVER')=='1'}}}})};
}
""")
    tcp=script('tcp','read host port; if [ -n "$1" ]; then echo "$1 $host" >> mixed;echo "$CODE";else echo "$port" >> endpoints;echo "${TCP:-140}";fi')
    fake=script('sb','cat > sent.json; echo "PRIVATE $FAKE" >&2; test -z "$FAKE"')
    init=script('init','echo "$1" >> calls; if [ -n "$ERR" ]; then echo "$ERR" >> homeproxy.log;exit 1;fi')
    wget=script('wget','echo "$4" >> sites;echo "$FAKE" >&2;test -z "$FAKE"')
    source=helper.read_text().replace("from 'ubus'","from './fixture.uc'").replace("from 'uci'","from './fixture.uc'")
    source=source.replace('/etc/homeproxy/scripts/homeproxy.uc',tmp+'/homeproxy.uc').replace('/etc/homeproxy/scripts/generate_client.uc',str(hp/'generate_client.uc'))
    source=source.replace('/usr/libexec/tide-tcp',tcp).replace('/usr/bin/sing-box',fake).replace('/etc/init.d/homeproxy',init).replace('/usr/bin/wget',wget).replace('/var/run/',tmp+'/').replace('uci -q changes homeproxy','echo "$STAGED"')
    (d/'check.uc').write_text(source)
    node={'.name':'n1','.type':'node','type':'vless','address':'test.invalid','port':'443','uuid':'fixture','tls':'1','tls_reality':'1','tls_reality_public_key':'PRIVATE','tls_reality_short_id':'aa','tls_utls':'chrome'}
    def call(*args, **env):
        data={'config':{'main_node':'n1'},'n1':node}
        out=subprocess.check_output([os.environ.get('UCODE','ucode'),'-L',tmp,str(d/'check.uc'),*args],
            env=dict(os.environ,FIXTURE=json.dumps(data),**env),timeout=12)
        assert b'PRIVATE' not in out and b'test.invalid' not in out
        return json.loads(out)
    for client in [False,True]:
        for server in [False,True]:
            assert call('status',RUNNING=str(int(client)),SERVER=str(int(server)))=={'running':client,'server':server}
    assert 'running' not in call('status',NO_STATUS='1')
    assert call('tcp','n1')['ms']==140
    assert call('tcp','n1',TCP='timeout')['ms']==140
    assert call('tcp','n1','fresh',TCP='timeout')['error']=='timeout'
    node['port']='8443'
    assert call('tcp','n1',TCP='refused')['error']=='refused'
    node['tls_reality_short_id']='bb'
    assert call('tcp','n1',TCP='150')['ms']==150
    assert (d/'endpoints').read_text().splitlines()==['443','443','8443','8443']
    assert call('probe','n1',FAKE='reality verification failed')['error']=='reality'
    assert call('probe','n1')['error']=='reality'
    assert call('probe','n1','fresh')['ms']>=0
    import fcntl
    with (d/'tide-homeproxy.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX)
        assert call('probe','n1','fresh')['error']=='busy'
        assert call('tcp','n1','fresh')['ms']==140
    for path in [d/'tide-homeproxy-probe',d/'tide-homeproxy-tcp']:
        assert len(path.read_bytes()) < 16000
        assert not any(value in path.read_text() for value in ['PRIVATE','test.invalid','8443'])
    node.update(port='443',tls_reality_short_id='aa')
    assert call('probe','bad;id')['error']=='save'
    assert call('probe','unknown')['error']=='save'
    assert call('probe','n1')['ms']>=0
    conf=json.loads((d/'sent.json').read_text())
    assert list(conf.keys())==['log','outbounds'] and len(conf['outbounds'])==1
    ob=conf['outbounds'][0]
    assert ob['server']=='test.invalid' and ob['tag']=='tide' and ob['tls']['reality']['short_id']=='aa'
    assert call('start',STAGED='x')['error']=='save'
    assert call('start',FAKE='reality verification failed')=={'preflight':True,'error':'reality'}
    assert not (d/'calls').exists()
    (d/'homeproxy.log').write_text('old reality verification failed\n')
    assert call('start',ERR='dnsmasq nftset unavailable')['error']=='nftset'
    assert call('stop',RUNNING='1')['error']=='stop'
    assert (d/'calls').read_text().splitlines()==['start','stop']
    (d/'sing-box-c.json').write_text('{"inbounds":[{"tag":"mixed-in","type":"mixed","listen_port":5330}]}')
    assert call('verify',RUNNING='1',FAKE='connection reset by peer')['error']=='reset'
    assert call('verify',RUNNING='1')['ms']>=0
    assert json.loads((d/'sent.json').read_text())['outbounds'][0]['server_port']==5330
    assert call('site','chatgpt','proxy')['error']=='offline'
    assert call('site','chatgpt','proxy',RUNNING='1',CODE='200')['ms']>=0
    assert call('site','claude','proxy',RUNNING='1',CODE='403')=={'http':403}
    assert call('site','github','proxy',RUNNING='1',CODE='timeout')['error']=='timeout'
    assert call('site','bad;id','proxy',RUNNING='1')['error']=='unsupported'
    assert (d/'mixed').read_text().splitlines()==['chatgpt 5330','claude 5330','github 5330']
    assert not (d/'sites').exists()
    assert call('site','bad;id')['error']=='unsupported'
    assert call('site','claude',FAKE='HTTP error 403')=={'http':403}
    assert call('site','chatgpt',FAKE='HTTP error 429')=={'http':429}
    assert call('site','github',FAKE='Connection timed out')['error']=='timeout'
    for key in ['google','baidu']: assert call('site',key)['ms']>=0
    assert (d/'sites').read_text().splitlines()==['https://claude.ai/','https://chatgpt.com/','https://github.com/','https://www.google.com/generate_204','https://www.baidu.com/']
    print('Offline HomeProxy preflight, log filtering, mixed proxy and 5 HTTPS sites passed')
