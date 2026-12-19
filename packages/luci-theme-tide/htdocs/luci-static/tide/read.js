/* Read only through the current LuCI session. No additional ACLs. */
(() => {
'use strict'
async function start(){
 const [rpc,fs,poll]=await Promise.all(['rpc','fs','poll'].map(k=>L.require(k)))
 const call=(object,method)=>rpc.declare({object,method,reject:true})
 const system=call('system','info'),hardware=call('system','board')
 const net=call('network.interface','dump'),nics=call('luci-rpc','getNetworkDevices')
 const hosts=call('luci-rpc','getHostHints'),sessions=call('luci','getConntrackList')
 const optional=p=>p.catch(()=>null)
 const raw=path=>optional(fs.trimmed(path))
 const num=s=>s==null||s===''||!Number.isFinite(+s)?null:+s
 const count=key=>raw('/proc/sys/net/netfilter/nf_conntrack_'+key).then(num)
 const board=await optional(hardware())
 const ui=await optional(L.require('ui'))
 const menu=ui&&await optional(ui.menu.load())
 const wifi=window.tideWifi(rpc,ui,menu?.children?.admin?.children?.network?.children?.wireless,hosts)
 const inventory=async force=>wifi.read(await optional(hosts()),force)
 const links=[
  ['无线设置','network/wireless','wifi'],['网络接口','network/network','globe'],
  ['HomeProxy','services/homeproxy','link'],['系统日志','status/logs','list']
 ].filter(([,path])=>('admin/'+path).split('/').reduce((n,k)=>n?.children?.[k],menu)?.satisfied)
  .map(([name,path,ic])=>[name,L.url('admin',path),ic])
 let last
 async function read(){
  const [sys,interfaces,devices,hints,stat,temp,total,max]=await Promise.all([
   system(),net(),optional(nics()),optional(hosts()),raw('/proc/stat'),
   raw('/sys/class/thermal/thermal_zone0/temp').then(num),count('count'),count('max')
  ])
  if(!sys?.memory||!Array.isArray(interfaces?.interface))throw new Error('LuCI state unavailable')
  const iface=name=>interfaces.interface.find(i=>i.interface===name)
  const wan=iface('wan'),lan=iface('lan'),v6=iface('wan6')||iface('wan_6')
  const dev=wan?.l3_device||wan?.device, stats=wan?.up?devices?.[dev]?.stats:null
  const now=performance.now()
  const ticks=stat?.trim().split('\n')[0].split(/\s+/).slice(1,9).map(Number)
  const clock=ticks?.reduce((a,b)=>a+b,0),idle=ticks?ticks[3]+ticks[4]:null
  let cpu=null,down=null,up=null
  if(last){
   const ms=now-last.now
   if(clock>last.clock&&idle!=null&&last.idle!=null)
    cpu=Math.min(100,Math.max(0,Math.round((1-(idle-last.idle)/(clock-last.clock))*100)))
   if(stats&&last.stats&&dev===last.dev&&ms>=300&&ms<30000){
    const rx=stats.rx_bytes-last.stats.rx_bytes,tx=stats.tx_bytes-last.stats.tx_bytes
    if(rx>=0&&tx>=0){down=rx*.008/ms;up=tx*.008/ms}
   }
  }
  last={dev,stats,now,clock,idle}
  const available=sys.memory.available??sys.memory.free
  const clients=hints?Object.entries(hints).map(([mac,h])=>({
    mac,name:h.name||'',ip:[h.ipaddrs,h.ipv4,h.ip6addrs,h.ipv6].flat().find(Boolean)
  })):null
  return {model:board?.model||board?.hostname||'OpenWrt',dev,down,up,cpu,
   uptime:sys.uptime,load:sys.load?.[0]!=null?(sys.load[0]/65536).toFixed(2):null,mem:available!=null?sys.memory.total-available:null,ram:sys.memory.total,
   writable:sys.root?.avail!=null?sys.root.avail*1024:null,tmp:sys.tmp?.avail!=null?sys.tmp.avail*1024:null,available:sys.memory.available,
   used:sys.root?.used!=null?sys.root.used*1024:null,size:sys.root?.total?sys.root.total*1024:null,
   temp:temp!=null?Math.round(temp/1000):null,clients,clientNote:'LuCI 主机记录，含历史设备',
   online:!!wan?.up,transport:wan?.proto?.toUpperCase(),count:total,max,
   wan:wan?.['ipv4-address']?.[0]?.address,lan:lan?.['ipv4-address']?.[0]?.address,
   ipv6:v6?.['ipv6-address']?.[0]?.address||wan?.['ipv6-address']?.[0]?.address,
   gateway:wan?.route?.find(r=>r.target==='0.0.0.0'&&+r.mask===0)?.nexthop,
   dns:wan?.['dns-server']?.join(' · ')||null}
 }
 async function connections(){
  const {result}=await sessions()
  let n=0
  for(const f of result){
   if(!f.src||!f.dst||!f.layer4)continue
   result[n++]={src:f.src,dst:f.dst,sport:f.sport,dport:f.dport,layer4:String(f.layer4).toLowerCase(),bytes:num(f.bytes)}
  }
  result.length=n
  return result
 }
 window.mountTide({read,inventory,stage:wifi.stage,links,connections,every:fn=>poll.add(fn,6)})
}
const init=()=>start().catch(()=>{ /* LuCI's standard overview remains available. */ })
if(window.L?.loaded)init()
else document.addEventListener('luci-loaded',init,{once:true})
})()
