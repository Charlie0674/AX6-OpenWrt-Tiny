/* Read only through the current LuCI session. No additional ACLs. */
(() => {
'use strict'
const root=document.getElementById('tide')
if(!root)return
// A slow ubus call must not block the whole dashboard or pile up on every tick.
function limited(load,ms){
 let pending
 return (...args)=>{
  if(!pending)pending=Promise.resolve().then(()=>load(...args)).finally(()=>{pending=null})
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('读取超时')),ms)
   pending.then(resolve,reject).finally(()=>clearTimeout(timer))
  })
 }
}
const optional=p=>p.catch(()=>null)
async function start(){
 const [rpc,fs,poll]=await Promise.all(['rpc','fs','poll'].map(k=>L.require(k)))
 const call=(object,method,nobatch=false)=>rpc.declare({object,method,reject:true,nobatch})
 // The native status view also polls getHostHints. Keep critical data out of that batch.
 const system=limited(call('system','info',true),3200)
 const net=limited(call('network.interface','dump',true),3200)
 const nics=limited(call('luci-rpc','getNetworkDevices'),1200)
 const hosts=call('luci-rpc','getHostHints',true)
 const sessions=limited(call('luci','getConntrackList',true),8000)
 const hostRead=limited(hosts,1200)
 let cachedHints,expires=0
 async function hintsForOverview(force){
  if(!force&&Date.now()<expires)return cachedHints
  const data=await optional(hostRead())
  if(data){cachedHints=data;expires=Date.now()+30000}
  return data
 }
 const file=path=>limited(()=>fs.trimmed(path),1200)
 const cpuStat=file('/proc/stat'),thermal=file('/sys/class/thermal/thermal_zone0/temp')
 const count=file('/proc/sys/net/netfilter/nf_conntrack_count')
 const maximum=file('/proc/sys/net/netfilter/nf_conntrack_max')
 const num=s=>s==null||s===''||!Number.isFinite(+s)?null:+s
 const model=root.dataset.model||'OpenWrt'
 const ui=await optional(L.require('ui'))
 const menu=ui&&await optional(limited(()=>ui.menu.load(),1000)())
 const wifi=window.tideWifi?.(rpc,ui,menu?.children?.admin?.children?.network?.children?.wireless,hosts)
 const inventory=limited(async force=>wifi.read(await optional(hostRead()),force),5000)
 const links=[
  ['信号模式','network/wireless','wifi'],['网络接口','network/network','globe'],
  ['HomeProxy','services/homeproxy','link'],['系统日志','status/logs','list']
 ].filter(([,path])=>('admin/'+path).split('/').reduce((n,k)=>n?.children?.[k],menu)?.satisfied)
  .map(([name,path,ic])=>[name,L.url('admin',path),ic])
 let last
 async function read(force){
  const [sys,interfaces,devices,hints,stat,temp,total,max]=await Promise.all([
   system(),net(),optional(nics()),hintsForOverview(force),optional(cpuStat()),
   optional(thermal()).then(num),optional(count()).then(num),optional(maximum()).then(num)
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
  const clients=hints?Object.entries(hints).filter(([,h])=>h).map(([mac,h])=>({
    mac,name:h.name||'',ip:[h.ipaddrs,h.ipv4,h.ip6addrs,h.ipv6].flat().find(Boolean)
  })):null
  return {model,dev,down,up,cpu,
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
 window.mountTide({read,inventory,stage:wifi?.stage,links,connections,every:fn=>poll.add(fn,6)})
}
const failed=()=>{
 if(!root.querySelector('.decktitle'))root.innerHTML='<div class="fault">网络概览加载较慢。 <a href="">重新加载</a> · <a href="?tide_native=1">仅看 LuCI 原生概览</a></div>'
}
const timer=setTimeout(failed,8000)
const init=()=>start().catch(failed).finally(()=>clearTimeout(timer))
if(window.L?.loaded)init()
else document.addEventListener('luci-loaded',init,{once:true})
})()
