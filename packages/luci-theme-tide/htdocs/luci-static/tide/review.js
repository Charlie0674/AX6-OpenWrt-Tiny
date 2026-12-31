(() => {
'use strict'
const verbs={add:'新增',set:'设置',remove:'删除',order:'排序',rename:'重命名','list-add':'添加到列表','list-del':'从列表移除'}
const names={network:'网络接口',wireless:'无线网络',dhcp:'DHCP 与 DNS',system:'系统',firewall:'防火墙',homeproxy:'HomeProxy'}
const fields={ip:'静态 IP',ipaddr:'IPv4 地址',netmask:'子网掩码',ssid:'无线名称',key:'无线密码',password:'密码',channel:'信道',hostname:'主机名',maclist:'设备 MAC',macfilter:'MAC 过滤',txpower:'发射功率',proto:'协议',disabled:'停用',dns:'DNS',gateway:'网关',device:'设备',encryption:'加密方式',preset:'无线模式',htmode:'频宽',mode:'模式',network:'网络',country:'国家或地区',zonename:'时区',description:'描述',band:'频段',main_node:'主节点',routing_mode:'路由模式',proxy_mode:'代理模式',routing_port:'目标端口',dns_server:'代理 DNS',china_dns_server:'国内 DNS',main_udp_node:'UDP 节点',filter:'订阅上限',optimize:'自动选信道'}
const node=(parent,tag,value)=>{
 const el=document.createElement(tag)
 el.textContent=value
 parent.append(el)
 return el
}
const count=c=>Object.values(c).reduce((n,rows)=>n+rows.length,0)
function list(parent,changes,lan){
 for(const [config,rows] of Object.entries(changes)){
  if(!rows.length)continue
  node(parent,'h4',Object.hasOwn(names,config)?names[config]:config)
  for(const row of rows){
   const [op,id,key,val]=row
   const option=row.length===4||op==='remove'&&row.length===3
   const nodeLabel=config==='homeproxy'&&key==='label'&&op==='set'&&option
   const path=[config,id,...(option?[key]:[])].join('.')
   const item=node(parent,'div','')
   const info=node(item,'div','')
   node(info,'strong',nodeLabel?'节点名称':(Object.hasOwn(verbs,op)?verbs[op]:op)+' '+(option&&Object.hasOwn(fields,key)?fields[key]:option?key:id))
   const move=config==='dhcp'&&key==='ip'?window.tideLeaseMoves?.get(id):null
   node(info,'small',move?.to===String(val)?move.name:path)
   const value=option?val:key
   if(op!=='remove'&&value!=null){
    // Only known non-secret values may be shown in clear text.
    const safe=option?Object.hasOwn(fields,key)&&!['key','password'].includes(key)&&op!=='rename':['order','add','rename','set'].includes(op)
    const result=node(item,'b',safe||nodeLabel?String(value):'已隐藏')
    if(move?.to===String(val)){
     const old=document.createElement('small')
     old.textContent=move.from+' →'
     result.prepend(old)
    }
    if(lan&&path==='network.lan.ipaddr'&&['set','list-add'].includes(op)){
     const old=document.createElement('small')
     old.textContent=lan+' →'
     result.prepend(old)
    }
   }
  }
 }
}
window.tideReview=function(api){
 const dialog=document.createElement('dialog')
 dialog.id='tide-review'
 dialog.setAttribute('aria-labelledby','tide-review-title')
 dialog.innerHTML=`<div class="tr-heading"><h3 id="tide-review-title">待应用的配置</h3><button type="button" aria-label="关闭">×</button></div>
 <section></section><p role="status"></p><div class="tr-actions">
 <button type="button" class="tr-revert">撤销全部</button><button type="button" class="tr-apply">保存并应用</button></div>`
 if(!dialog.showModal)return
 document.body.append(dialog)
 const close=dialog.querySelector('button'),body=dialog.querySelector('section'),note=dialog.querySelector('p')
 const revert=dialog.querySelector('.tr-revert'),apply=dialog.querySelector('.tr-apply')
 let snapshot,target,busy=false,confirming=false
 function reset(){
  confirming=false
  revert.textContent='撤销全部'
  apply.textContent='保存并应用'
 }
 function show(changes,warning,activeIP){
  snapshot=JSON.stringify(changes)
  api.indicate(changes)
  reset()
  body.replaceChildren()
  list(body,changes,activeIP)
  if(api.native&&Array.from(body.querySelectorAll('b')).some(b=>b.textContent==='已隐藏')){
   const details=node(body,'button','查看原生明细（可能含密码）')
   details.type='button'
   details.onclick=()=>{dialog.close();api.native()}
  }
  const lan=changes.network?.some(r=>r[1]==='lan'&&r[2]==='ipaddr'&&['set','list-add'].includes(r[0])&&String(r[3]).split('/')[0]!==activeIP)
  target=api.destination?.(changes,activeIP)
  note.textContent=warning||(target?'应用后将尝试自动跳转到 '+target+'。若断线，请重新连接网络。':lan?(api.demo?'演示模式，仅模拟跳转。':'切换后请重新连接网络，并在倒计时内通过新地址登录。'):'')
  if(!count(changes))note.textContent='没有待应用的配置。'
  apply.disabled=revert.disabled=!count(changes)
 }
 async function review(action){
  if(busy)return
  busy=true
  close.disabled=apply.disabled=revert.disabled=true
  if(!action){
   body.replaceChildren()
   note.textContent='正在读取配置…'
   if(!dialog.open)dialog.showModal()
  }
  try{
   const changes=await api.read()
   if(!action||snapshot!==JSON.stringify(changes)||!count(changes)){
    const lan=changes.network?.some(r=>r[1]==='lan'&&r[2]==='ipaddr')
    const activeIP=lan?await api.currentIP?.():null
    show(changes,action?'配置已变动，请重新核对。':'',activeIP)
    return
   }
   api.indicate(changes)
   dialog.close()
   await api[action](target)
  }catch{
   if(!dialog.open)dialog.showModal()
   note.textContent='无法确认更改，请关闭后重新读取。'
  }finally{busy=false;close.disabled=false}
 }
 dialog.oncancel=e=>{if(busy)e.preventDefault()}
 dialog.onclose=()=>{if(!dialog.open){snapshot=null;body.replaceChildren()}}
 close.onclick=()=>dialog.close()
 apply.onclick=()=>confirming?review():review('apply')
 revert.onclick=()=>{
  if(confirming)return review('revert')
  confirming=true
  note.textContent='撤销后，这些更改将全部丢失。'
  revert.textContent='确认撤销'
  apply.textContent='取消'
 }
 return review
}
// Only follow a LAN IPv4 login to a single private IPv4 replacement.
// Never carry the old URL, cookies, or LuCI confirmation token into the new URL.
function destination(changes,activeIP){
 if(!activeIP||location.hostname!==activeIP||!['http:','https:'].includes(location.protocol))return
 const edits=changes.network?.filter(([op,id,key])=>id==='lan'&&key==='ipaddr'&&['set','list-add'].includes(op))
 if(edits?.length!==1)return
 const addr=String(edits[0][3]).split('/')[0],parts=addr.split('.')
 if(parts.length!==4||!parts.every(n=>/^(0|[1-9]\d{0,2})$/.test(n)&&+n<256)||addr===activeIP)return
 const [a,b]=parts.map(Number)
 if(a!==10&&!(a===172&&b>=16&&b<=31)&&!(a===192&&b===168))return
 const next=new URL(location.origin)
 next.hostname=addr
 return next.origin
}
function watchApply(request,target){
 const path=new URL(L.url('admin/uci','apply_rollback'),location.origin).pathname
 function stop(){
  observer.disconnect()
  clearTimeout(expiry)
  request.removeInterceptor(onReply)
 }
 const observer=new MutationObserver(()=>{
  if(!document.body.classList.contains('modal-overlay-active'))stop()
 })
 const expiry=setTimeout(stop,120000)
 function onReply(r){
  if(!r.url)return
  const url=new URL(r.url,location.origin)
  if(url.origin!==location.origin||url.pathname!==path)return
  stop()
  if(r.status!==200)return
  try{if(typeof r.json()?.token!=='string')return}catch{return}
  reconnect(target)
 }
 observer.observe(document.body,{attributes:true,attributeFilter:['class']})
 request.addInterceptor(onReply)
}
function reconnect(target){
 const limit=Date.now()+L.env.apply_rollback*1000
 const banner=node(document.body,'div','请重新连接网络，正在等待新地址 ')
 banner.id='tide-reconnect'
 banner.setAttribute('role','status')
 const link=node(banner,'a',target)
 link.rel='noreferrer'
 link.href=target+'/cgi-bin/luci/'
 let timer,probe,done=false
 function stop(){
  done=true
  clearTimeout(timer)
  if(probe)probe.onload=probe.onerror=null
  banner.remove()
 }
 function check(){
  if(done||Date.now()>=limit-2000)return stop()
  if(probe)probe.onload=probe.onerror=null
  probe=new Image()
  probe.referrerPolicy='no-referrer'
  probe.onload=()=>{
   if(done||Date.now()>=limit-2000)return stop()
   link.click()
   stop()
  }
  probe.src=target+'/luci-static/tide/wave.svg?t='+Date.now()
  timer=setTimeout(check,2200)
 }
 window.addEventListener('pagehide',stop,{once:true})
 timer=setTimeout(check,Math.max(1,L.env.apply_holdoff)*1000)
}
window.tideStartReview=async function(){
 const [rpc,ui]=await Promise.all(['rpc','ui'].map(k=>L.require(k)))
 const c=ui.changes
 if(!c?.apply||!c.revert||!c.renderChangeIndicator)return
 const get=rpc.declare({object:'uci',method:'changes',reject:true})
 const dump=rpc.declare({object:'network.interface',method:'dump',reject:true})
 window.tideOpenChanges=window.tideReview({
  currentIP:async()=>{
   const addresses=(await dump().catch(()=>null))?.interface?.find(i=>i.interface==='lan')?.['ipv4-address']
   return addresses?.length===1?addresses[0].address:null
  },
  read:async()=>(await get()).changes,indicate:changes=>c.renderChangeIndicator(changes),
  native:c.displayChanges?()=>c.displayChanges():null,
  destination,
  apply:async target=>{
   if(target){
    try{watchApply(await L.require('request'),target)}catch{}
   }
   c.apply(true)
  },revert:()=>c.revert()
 })
}
})()
