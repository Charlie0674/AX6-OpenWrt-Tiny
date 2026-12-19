/* Current session only. Stage one AP's MAC filter and leave apply/revert to LuCI. */
(() => {
'use strict'
const valid=mac=>/^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(mac)&&!(parseInt(mac,16)&1)&&mac!=='00:00:00:00:00:00'
const normalize=mac=>String(mac).toUpperCase()
const ips=h=>[h.ipaddrs,h.ipv4,h.ip6addrs,h.ipv6].flat().filter(v=>typeof v==='string'&&v)
const addr=v=>v.toLowerCase().replace(/^::ffff:/,'')
const only=items=>items.length===1?items[0]:null
window.tideWifi=function(rpc,ui,wireless,hosts){
 const peer=addr(document.getElementById('tide').dataset.peer||'')
 const call=(object,method,...params)=>rpc.declare({object,method,params,reject:true})
 const radios=call('luci-rpc','getWirelessDevices'),assoc=call('iwinfo','assoclist','device')
 const get=call('uci','get','config','type'),changes=call('uci','changes')
 const set=call('uci','set','config','section','values')
 const remove=call('uci','delete','config','section','options')
 const canEdit=wireless?.satisfied&&!wireless.readonly&&ui?.changes?.displayChanges&&ui.changes.renderChangeIndicator
 const opt=p=>p.catch(()=>null)
 let saved,expires=0
 async function config(force){
  if(!wireless?.satisfied)return null
  if(!force&&Date.now()<expires)return saved
  const {values}=await get('wireless','wifi-iface')
  // Retain only fields needed to resolve an AP and its list. Never retain keys.
  saved=Object.entries(values).filter(([,s])=>s['.type']==='wifi-iface').map(([id,s])=>{
   const list=Array.isArray(s.maclist)?s.maclist:String(s.maclist||'').split(/\s+/).filter(Boolean)
   const filter=s.macfilter||''
   const restricted=s.macfile||!list.every(v=>valid(normalize(v)))||(!filter&&list.length)||
    !['','deny'].includes(filter)||!/^\w+$/.test(id)
   const network=[s.network].flat().join(' ').trim()
   return {id,network,enabled:s.disabled!=='1',radio:s.device,ssid:s.ssid,ap:['ap','ap-wds'].includes(s.mode),filter,list,restricted:!!restricted}
  })
  expires=Date.now()+60000
  return saved
 }
 function resolve(sections,section,radio,ssid){
  const idx=/^@wifi-iface\[(\d+)\]$/.exec(section)
  const s=idx?sections?.[+idx[1]]:sections?.find(v=>v.id===section)
  return s?.ap&&s.radio===radio&&s.ssid===ssid?s:null
 }
 async function scan(hints,force){
  const [devices,sections,pending]=await Promise.all([opt(radios()),opt(config(force)),canEdit?opt(changes()):null])
  const seen=new Map(),online=[],blocked=[]
  for(const [key,h] of Object.entries(hints||{})){
   const mac=normalize(key)
   if(valid(mac))seen.set(mac,{mac,name:h.name||'',ip:ips(h)[0],self:!!peer&&ips(h).some(ip=>addr(ip)===peer)})
  }
  const self=only([...seen.values()].filter(d=>d.self))
  const make=mac=>seen.get(mac)||{mac,name:''}
  const edited=pending?.changes&&Object.values(pending.changes).some(c=>c.length)
  const locked=!canEdit?'无线设置只读':!pending?.changes?'无法核对待应用配置':edited?'有配置待应用，列表可能包含暂存的更改。请先在 LuCI 核对。':''
  const reason=s=>locked||(!s?'无法核对无线接口':s.filter==='allow'?'使用白名单':s.restricted?'请在无线设置管理':'')
  for(const s of sections||[]){
   if(s.ap&&s.filter==='deny')
    for(const mac of new Set(s.list.map(normalize)))if(valid(mac))
     blocked.push({...make(mac),sid:s.id,ssid:s.ssid,link:s.radio,disabled:reason(s),blocked:true})
  }
  let partial=!devices||!Object.keys(devices).length
  const tasks=[],bands=new Map()
  for(const [radio,r] of Object.entries(devices||{})){
   if(!Array.isArray(r.interfaces)){if(r.up)partial=true;continue}
   for(const w of r.interfaces){
    if(!w.ifname||!(['ap','ap-wds'].includes(w.config?.mode)||w.iwinfo?.mode==='Master'))continue
    const ssid=w.iwinfo?.ssid||w.config?.ssid
    const s=resolve(sections,w.section,radio,ssid)
    const freq=w.iwinfo?.frequency
    const link=freq>0?(freq<3000?'2.4':freq<5925?'5':'6')+' GHz':radio
    if(s)bands.set(s.id,link)
    tasks.push(opt(assoc(w.ifname)).then(data=>{
     if(!Array.isArray(data?.results)){partial=true;return}
     for(const station of data.results){
      const mac=normalize(station.mac)
      if(!valid(mac))continue
      const d=make(mac)
      const disabled=reason(s)||(d.self?'本机':!self?'未识别管理设备':s.list.some(m=>normalize(m)===mac)?'已在黑名单':'')
      online.push({...d,sid:s?.id,ssid,link,signal:station.signal,disabled,wifi:true})
     }
    }))
   }
  }
  await Promise.all(tasks)
  const present=new Set(online.map(d=>d.mac))
  const other=[...seen.values()].filter(d=>!present.has(d.mac))
  const clients=[...online,...other]
  // Pair only the other band of a unique, matching AP on the same LAN.
  const base=name=>String(name).replace(/[-_ ]?(?:2[.]?4|5)g(?:hz)?$/i,'')
  for(const d of [...online,...blocked]){
   const src=sections?.find(v=>v.id===d.sid)
   if(!src)continue
   d.link=bands.get(src.id)||d.link
   if(!src.enabled||!src.network||!/^[\w-]+$/.test(src.network))continue
   const opposite={'5 GHz':'2.4 GHz','2.4 GHz':'5 GHz'}[d.link]
   if(!opposite)continue
   const peers=sections.filter(v=>v.ap&&v.enabled&&v.radio!==src.radio&&v.network===src.network&&bands.get(v.id)===opposite)
   const peer=only(peers.filter(v=>v.ssid===src.ssid))||only(peers.filter(v=>base(v.ssid)===base(src.ssid)))||only(peers)
   if(!peer){
    if(peers.length)d.disabled=d.disabled||'无线接口不唯一'
    continue
   }
   if(reason(peer)){d.disabled=d.disabled||reason(peer);continue}
   if(peer.list.some(m=>normalize(m)===d.mac)!==!!d.blocked)continue
   d.partner={sid:peer.id,ssid:peer.ssid,link:opposite,network:peer.network}
  }
  const notice=[partial?'无线关联表读取不完整，在线数量可能不全。':'',locked||(online.length&&!self?'未识别当前管理设备，已暂停拉黑。':'')].filter(Boolean).join(' ')
  return {clients,blocked,available:!!sections,partial,notice,onlineCount:partial&&!online.length?null:present.size,sections}
 }
 async function read(hints,force){
  const {sections,...list}=await scan(hints,force)
  return list
 }
 async function stage(target){
  const {mac,sid,blocked}=target
  if(!canEdit||!valid(mac)||!sid)throw Error('当前会话无法管理此设备。')
  const fresh=await scan(await hosts(),true)
  const item=only((blocked?fresh.blocked:fresh.clients).filter(d=>d.sid===sid&&d.ssid===target.ssid&&d.mac===mac))
  if(!item||item.disabled||(!blocked&&!item.wifi))throw Error(item?.disabled||'设备或网络已变化，请刷新后重试。')
  const ids=[sid]
  if(item.partner||target.partner){
   const p=item.partner
   if(!p||!target.partner||['sid','ssid','network','link'].some(k=>p[k]!==target.partner[k]))
    throw Error('另一频段已变化，请刷新后重新确认。')
   ids.push(p.sid)
  }
  const edits=ids.map(id=>{
   const s=fresh.sections.find(s=>s.id===id)
   const list=blocked?s.list.filter(v=>normalize(v)!==mac):[...s.list,mac]
   return ()=>list.length?set('wireless',id,{macfilter:'deny',maclist:list}):remove('wireless',id,['maclist','macfilter'])
  })
  const check=await changes()
  if(!check?.changes||Object.values(check.changes).some(c=>c.length))throw Error('请先处理 LuCI 中待应用的更改。')
  expires=0
  try{
   for(const edit of edits)await edit()
   const result=await changes()
   if(!result.changes?.wireless?.length)throw Error()
   ui.changes.renderChangeIndicator(result.changes)
   return ()=>ui.changes.displayChanges()
  }catch{
   const partial=await opt(changes())
   if(partial?.changes)ui.changes.renderChangeIndicator(partial.changes)
   throw Error('暂存未全部确认。请检查 LuCI 待应用更改，若只写入了部分规则，请撤销后再试。')
  }
 }
 return {read,stage}
}
})()
