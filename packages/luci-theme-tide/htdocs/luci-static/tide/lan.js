/* Stage static reservations first and the LAN address last. Leave the native interfaces map intact. */
(() => {
'use strict'
function ip(s){
 const bytes=String(s).split('.')
 if(bytes.length!==4||!bytes.every(v=>/^(0|[1-9]\d{0,2})$/.test(v)&&+v<256))throw Error('请输入完整的 IPv4 地址。')
 return bytes.reduce((n,b)=>n*256+Number(b),0)
}
const format=n=>[24,16,8,0].map(bits=>n>>>bits&255).join('.')
function range(address,prefix){
 if(!Number.isInteger(prefix)||prefix<0||prefix>32)throw Error('无法确认子网掩码。')
 const size=2**(32-prefix),n=ip(address),first=n-n%size
 return {first,last:first+size-1,host:n-first,net:format(first)+'/'+prefix}
}
const overlaps=(a,b)=>a.first<=b.last&&b.first<=a.last
const privateNets=[range('192.168.0.0',16),range('172.16.0.0',12),range('10.0.0.0',8)]
function model(network,interfaces,dhcp){
 const lan=network.lan
 const unsupported='请通过原生接口编辑此网络。快捷切换仅支持单个静态 LAN 地址。'
 const list=Array.isArray(lan?.ipaddr)
 if(lan?.proto!=='static'||lan.gateway||lan.disabled==='1'||list&&lan.ipaddr.length!==1)throw Error(unsupported)
 const raw=list?lan.ipaddr[0]:lan.ipaddr
 const [addr,suffix,...extra]=String(raw).split('/')
 if(extra.length||suffix!=null&&!/^\d{1,2}$/.test(suffix))throw Error(unsupported)
 const prefix=suffix!=null?Number(suffix):32-Math.log2(2**32-ip(lan.netmask))
 if(!Number.isInteger(prefix)||prefix<8||prefix>30||lan.netmask&&ip(lan.netmask)!==2**32-2**(32-prefix))throw Error(unsupported)
 const current=range(addr,prefix)
 const runtime=interfaces.find(i=>i.interface==='lan')?.['ipv4-address']
 if(runtime?.length!==1||runtime[0].address!==addr||Number(runtime[0].mask)!==prefix)
  throw Error('运行地址与配置不一致，请先核对待应用的配置和 LAN 接口。')
 const occupied=[]
 for(const i of interfaces){
  if(i.interface==='lan')continue
  for(const a of i['ipv4-address']||[])occupied.push(range(a.address,Number(a.mask)))
  for(const r of i.route||[])if(Number(r.mask)>0&&!r.target.includes(':'))occupied.push(range(r.target,Number(r.mask)))
 }
 for(const [key,iface] of Object.entries(network)){
  if(key==='lan'||iface.proto!=='static'||!iface.ipaddr)continue
  for(const entry of [iface.ipaddr].flat()){
   const [addr,bits]=entry.split('/')
   const mask=bits!=null?Number(bits):iface.netmask?32-Math.log2(2**32-ip(iface.netmask)):32
   occupied.push(range(addr,mask))
  }
 }
 const leases=Object.entries(dhcp).filter(([,d])=>d['.type']==='host'&&d.ip)
 const pool=Object.values(dhcp).find(d=>d['.type']==='dhcp'&&d.interface==='lan'&&d.ignore!=='1')
 function preview(target,bits=prefix){
  if(!Number.isInteger(bits)||bits<8||bits>30)throw Error('前缀长度应为 8 至 30。')
  const next=range(target,bits)
  if(!privateNets.some(p=>p.first<=next.first&&next.last<=p.last))throw Error('请选择私有 IPv4 网段。')
  if(!next.host||ip(target)===next.last)throw Error('网络地址和广播地址不能用作管理地址。')
  if(next.net===current.net&&target!==addr)throw Error('请选择另一个网段。')
  if(occupied.some(n=>overlaps(n,next)))throw Error('与其他接口或路由重叠，请更换网段。')
  let allocation=''
  if(pool){
   const start=Number(pool.start??100),limit=Number(pool.limit??150)
   if(!Number.isInteger(start)||!Number.isInteger(limit)||start<1||limit<1||start+limit>next.last-next.first||pool.netmask||pool.dhcp_option)
    throw Error('请先通过原生接口核对自定义 DHCP 设置。')
   allocation=format(next.first+start)+' – '+format(next.first+start+limit-1)
   if(next.host>=start&&next.host<start+limit)throw Error('新地址在 DHCP 分配范围内，请换一个地址。')
  }
  const moves=[],used=new Set()
  for(const [id,d] of leases){
   const values=[d.ip].flat()
   for(const v of values){
    if(!String(v).includes('.'))continue
    const n=ip(v)
    const inside=n>=next.first&&n<=next.last
    if(n<current.first||n>current.last){
     if(inside)throw Error('目标网段已有静态租约 '+v+'，请先核对。')
     continue
    }
    if(values.length!==1||d.interface&&d.interface!=='lan'||d.network&&d.network!=='lan')
     throw Error('请先核对多地址或跨接口租约 '+v+'。')
    const mapped=inside?n:next.first+(n-current.first)
    if(mapped<=next.first||mapped>=next.last)throw Error('静态租约 '+v+' 超出新的可用范围。')
    const to=format(mapped)
    if(n===current.first||n===current.last||v===addr||to===target||used.has(to))
     throw Error('静态租约 '+v+' 与其他地址冲突。')
    used.add(to)
    if(to===v)continue
    moves.push({id,name:String(d.name||d.mac||id),mac:String(d.mac||''),from:v,to,value:Array.isArray(d.ip)?[to]:to})
   }
  }
  const value=target+(suffix==null?'':'/'+bits)
  const network={}
  if(value!==raw)network.ipaddr=list?[value]:value
  if(bits!==prefix&&(suffix==null||lan.netmask))network.netmask=format(2**32-2**(32-bits))
  return {moves,net:next.net,network,allocation,usable:format(next.first+1)+' – '+format(next.last-1)}
 }
 return {addr,prefix,net:current.net,preview}
}
window.tideLanAPI=(rpc,ui)=>{
 const call=(object,method,...params)=>rpc.declare({object,method,params,reject:true})
 const get=call('uci','get','config','type'),dump=call('network.interface','dump')
 const revert=call('uci','revert','config')
 const changes=call('uci','changes'),set=call('uci','set','config','section','values')
 async function load(){
  const [n,status,d]=await Promise.all([get('network','interface'),dump(),get('dhcp')])
  return model(n.values,status.interface,d.values)
 }
 async function stage(old,target,bits=old.prefix){
  const current=await load()
  if(current.addr!==old.addr||current.prefix!==old.prefix)throw Error('LAN 已更改，请刷新。')
  const plan=current.preview(target,bits)
  if(!Object.keys(plan.network).length)throw Error('网段未改变。')
  if(JSON.stringify(plan)!==JSON.stringify(old.preview(target,bits)))throw Error('静态租约已更改，请刷新后核对。')
  const pending=(await changes()).changes
  if(Object.values(pending).some(v=>v.length))throw Error('请先处理顶栏待应用的配置。')
  const edits=plan.moves.map(m=>['dhcp',m.id,{ip:m.value}])
  edits.push(['network','lan',plan.network])
  const own=new Map()
  function matches(config,rows,complete){
   const expected=own.get(config)
   if(!expected)return false
   const found=new Set()
   for(const [op,id,key,val] of rows){
    const field=id+'.'+key,value=expected.get(field)
    if(!value)return false
    if(Array.isArray(value)&&op==='remove'&&val==null&&!found.has(field))continue
    if(!['set','list-add'].includes(op)||String(val)!==String(value)||found.has(field))return false
    found.add(field)
   }
   return !complete||found.size===expected.size
  }
  try{
   for(const [config,id,values] of edits){
    if(!own.has(config))own.set(config,new Map())
    for(const [key,value] of Object.entries(values))own.get(config).set(id+'.'+key,value)
    await set(config,id,values)
   }
   const result=(await changes()).changes
   for(const config of own.keys())if(!matches(config,result[config]||[],true))throw Error()
   window.tideLeaseMoves=new Map(plan.moves.map(m=>[m.id,m]))
   ui.changes.renderChangeIndicator(result)
  }catch{
   // rpcd reverts a whole config. Never discard unknown or parallel edits.
   try{
    for(const config of [...own.keys()].reverse()){
     const rows=(await changes()).changes[config]
     if(rows?.length&&matches(config,rows,false))await revert(config)
    }
    const left=(await changes()).changes
    ui.changes.renderChangeIndicator(left)
    if(Object.values(left).some(v=>v.length))throw Error()
   }catch{throw Error('暂存未完成，请刷新后核对并撤销残留的更改，暂勿应用。')}
   throw Error('未能暂存全部设置，已取消本次切换。请检查权限。')
  }
 }
 return {load,stage}
}
window.tideLan=async function(root,api,demo=false){
 root.hidden=false
 let current
 try{current=await api.load()}catch(err){
  root.textContent=err instanceof Error&&/^[\u4e00-\u9fa5]/.test(err.message)?err.message:'无法读取 LAN，请使用原生接口设置。'
  return
 }
 const {addr,net,prefix}=current
 root.innerHTML=`<div class="lan-head"><h2>切换网段</h2><small>${demo?'演示 · ':''}LAN</small></div>
 <form>
  <div class="lan-line">
   <label>管理地址<input id="lan-ip" value="${addr}" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" required></label>
   <label>前缀长度<span>/<input id="lan-prefix" type="number" value="${prefix}" inputmode="numeric" min="8" max="30" required></span></label>
  </div>
  <div class="lan-options"></div>
  <div class="lan-preview">
   <div><small>当前网段</small><strong>${net}</strong></div>
   <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h17m-6-6 6 6-6 6"/></svg>
   <div><small>新网段</small><strong>—</strong></div>
  </div>
  <div class="lan-access">管理入口　<b>—</b></div>
  <div class="lan-ranges"><div>可用地址 <b></b></div><div>DHCP 地址池 <b></b></div></div>
  <details hidden><summary></summary><div></div></details>
  <div class="lan-footer"><p role="status"></p><button type="submit">保存并查看</button></div>
 </form>`
 const form=root.querySelector('form'),input=form.querySelector('input'),options=form.querySelector('.lan-options')
 const note=form.querySelector('p'),save=form.querySelector('[type=submit]')
 const preview=form.querySelector('div:last-child>strong'),address=form.querySelector('b:last-child')
 const leases=form.querySelector('details'),bits=form.querySelector('#lan-prefix')
 const [usable,pool]=form.querySelectorAll('.lan-ranges b')
 let saving=false
 function update(){
  const target=input.value.trim()
  leases.hidden=true
  leases.lastElementChild.replaceChildren()
  for(const b of options.children)b.setAttribute('aria-pressed',String(b.textContent===target))
  try{
   const next=current.preview(target,bits.valueAsNumber)
   usable.textContent=next.usable
   pool.textContent=next.allocation||'—'
   preview.textContent=next.net
   address.textContent=(demo?'http:':location.protocol)+'//'+target+(!demo&&location.port?':'+location.port:'')
   if(next.moves.length){
    leases.hidden=false
    leases.firstElementChild.textContent='同步迁移 '+next.moves.length+' 个静态 IP 绑定'
    for(const m of next.moves){
     const row=document.createElement('div')
     for(const value of [m.name,m.from+' → '+m.to]){
      const span=document.createElement('span')
      span.textContent=value
      row.append(span)
     }
     leases.lastElementChild.append(row)
    }
   }
   note.textContent=next.net===net||target===addr?'':demo?'演示模式，仅模拟跳转。':location.hostname===addr?'应用后将尝试自动跳转。若断线，请重新连接网络。':'应用后请重新连接网络并访问新地址。'
   save.disabled=saving||next.net===net
  }catch(err){
   note.textContent=err.message
   preview.textContent=address.textContent=usable.textContent=pool.textContent='—'
   save.disabled=true
  }
 }
 for(const candidate of new Set([addr,'192.168.1.1','192.168.31.1','192.168.50.1','192.168.123.1','10.0.0.1'])){
  if(candidate!==addr&&range(candidate,prefix).net===net)continue
  const button=document.createElement('button')
  button.type='button'
  button.textContent=candidate
  button.onclick=()=>{input.value=candidate;update()}
  options.append(button)
 }
 input.oninput=bits.oninput=update
 update()
 form.onsubmit=async e=>{
  e.preventDefault()
  if(saving||save.disabled)return
  if(document.getElementById('tide-unsaved')){note.textContent='请先保存或重置下方表单。';return}
  saving=true
  for(const el of form.elements)el.disabled=true
  try{
   await api.stage(current,input.value.trim(),bits.valueAsNumber)
   note.textContent='已暂存，可从顶栏查看、应用或撤销。'
   save.textContent='已暂存'
   if(window.tideOpenChanges)window.tideOpenChanges()
   else document.querySelector('#indicators [data-indicator=uci-changes]')?.click()
  }catch(err){
   note.textContent=err.message
   saving=false
   for(const el of form.elements)el.disabled=false
  }
 }
}
const root=document.getElementById('tide-lan')
if(!root)return
async function boot(){
 if(L.hasViewPermission()!==true)return
 const [rpc,ui]=await Promise.all(['rpc','ui'].map(k=>L.require(k)))
 await window.tideLan(root,window.tideLanAPI(rpc,ui))
}
if(window.L?.loaded)boot().catch(()=>{})
else document.addEventListener('luci-loaded',()=>boot().catch(()=>{}),{once:true})
})()
