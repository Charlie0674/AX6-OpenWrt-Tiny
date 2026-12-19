/* HomeProxy shortcuts only edit the existing LuCI widgets. Never save, apply or restart. */
(() => {
'use strict'
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const proxy='_proxy_domain_list',direct='_direct_domain_list'
const adguard='https://dns.adguard-dns.com/dns-query'
const methods={redirect:'仅 TCP',redirect_tproxy:'TCP + TProxy UDP',redirect_tun:'TCP + TUN UDP',tun:'TUN TCP / UDP'}
const split=s=>String(s||'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean)
const options=(pairs,current)=>pairs.map(([v,t])=>`<option value="${esc(v)}" ${v===current?'selected':''}>${esc(t)}</option>`).join('')
const btn=(id,label,cls='')=>`<button type="button" data-quick="${id}" class="${cls}">${label}</button>`
function domain(value){
 const v=value.trim().replace(/\.$/,'').toLowerCase()
 if(!v.includes('.')||v.length>253||/^\d+$/.test(v.split('.').pop())||!v.split('.').every(s=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(s)))
  throw Error('请填写域名，例如 example.com。不要包含协议、路径、通配符或端口。')
 return v
}
function dns(value){
 const s=value.trim()
 if(s==='wan')return s
 if(!s.includes('://')){
  if(s.split('.').length===4&&s.split('.').every(n=>/^(0|[1-9]\d{0,2})$/.test(n)&&+n<256))return s
  throw Error('请填 IPv4、wan 或带协议的 DNS 地址。')
 }
 if(!/^(udp|tcp|tls|https):\/\/[a-z0-9.:[\]-]+(?:\/[a-z0-9._~/-]+)?$/i.test(s))throw Error('支持 udp、tcp、tls 和 https，不能包含凭据或查询参数。')
 let u
 try{u=new URL(s)}catch{throw Error('DNS 地址格式有误。')}
 if(!u.hostname||u.port==='0'||(u.protocol==='https:'?!u.pathname.slice(1):!!u.pathname.replace(/^\/$/,'')))throw Error('请检查 DNS 主机、端口与 DoH 路径。')
 return s
}
function includes443(ports,common){
 if(!ports)return true
 const list=ports==='common'?common:ports
 if(!list)return null
 return list.split(',').some(s=>{const [a,b=a]=s.split('-').map(Number);return a<=443&&b>=443})
}
// Extend the existing HomeProxy navigation. Keep the native map mounted for save/apply.
function bindTabs(root,api,paint){
 const tabs=api.tabs||document.querySelector('#tabmenu ul.tabs')
 const body=api.body||document.getElementById('cbi-homeproxy')
 if(!tabs||!body)return
 const native=tabs.querySelector('li.active,li.cbi-tab')||tabs.firstElementChild
 const active=api.demo?'cbi-tab':'active'
 const entries=[]
 function show(i){
  native.classList.toggle(active,i<0)
  entries.forEach((li,j)=>li.classList.toggle(active,j===i))
  root.hidden=i<0
  body.classList.toggle('tide-away',i>=0)
  if(i>=0)paint(i)
 }
 for(const [i,label] of ['网站分流','DNS 与去广告'].entries()){
  const li=document.createElement('li'),link=document.createElement('a')
  li.className='tide-extra';link.href='#';link.textContent=label
  link.dataset.quick='tab:'+i
  link.onclick=e=>{e.preventDefault();e.stopPropagation();show(i)}
  li.append(link);tabs.append(li);entries.push(li)
 }
 native.querySelector('a')?.addEventListener('click',e=>{
  if(root.hidden&&!api.demo)return
  e.preventDefault();e.stopPropagation();show(-1)
 })
 if(api.tabs)tabs.after(root)
 else document.getElementById('tabmenu').after(root)
 show(location.hash==='#tide-dns'?1:location.hash==='#tide-rules'||api.demo?0:-1)
}

window.tideQuick=function(root,api){
 const $=s=>root.querySelector(s),get=k=>String(api.get(k)??'')
 let tab=0,notice='',bad=false,snapshot
 const list=k=>split(get(k))
 function rules(){
  if(!api.has(proxy)||!api.has(direct))return '<p>此版本未提供可编辑的域名列表，请使用原生访问控制。</p>'
  const entries=[...list(proxy).map((v,i)=>[v,i,proxy]),...list(direct).map((v,i)=>[v,i,direct])]
  return `<div class="q-add"><input aria-label="网站域名" placeholder="输入域名，例如 example.com" id="q-domain" autocomplete="off" spellcheck="false">
  <select id="q-action" aria-label="访问方式">${options([['proxy','走代理'],['direct','直连']])}</select>${btn('add','＋ 添加规则','primary')}</div>
  <div class="q-presets"><span>已设规则 · ${entries.length}</span>${list(proxy).includes("chatgpt.com")?"":btn("gpt","添加 ChatGPT")}</div>
  <div class="q-rulelist">${entries.map(([v,i,key])=>`<div class="q-rule"><span class="q-dot ${key===direct?'green':''}"></span><strong>${esc(v)}</strong><span>${key===direct?'直连':'走代理'}</span>${btn('del:'+key+':'+i,'移除')}</div>`).join('')||'<p>尚未添加额外规则</p>'}</div>
  <details><summary>高级连接设置</summary>${transport()}</details>`
 }
 function resolver(key,title){
  const v=get(key)
  return `<div class="q-dns"><label for="q-${key}">${title}</label>
    <div class="q-add"><input id="q-${key}" value="${esc(v)}" spellcheck="false" autocomplete="off">${btn('dns:'+key,'确定','primary')}</div>
    <div class="q-presets">${btn('ad:'+key,'AdGuard 去广告',v===adguard?'chosen':'')}${btn('wan:'+key,'跟随 WAN')}${btn('default:'+key,key==='dns_server'?'8.8.8.8':'223.5.5.5')}</div></div>`
 }
 function servers(mode){
  return '<div class="subscription"></div>'+(mode==='custom'?'':resolver('dns_server','代理 DNS')+(mode==='bypass_mainland_china'?resolver('china_dns_server','国内 DNS'):''))+
   '<small>AdGuard 会接收所选通道的 DNS 请求。</small>'
 }
 function transport(){
  const m=get('proxy_mode'),node=get('main_udp_node'),main=get('main_node')
  const active=['redirect_tproxy','redirect_tun','tun'].includes(m)
  const allowed=includes443(get('routing_port'),api.common)
  const nodes=api.choices('main_udp_node'),label=nodes.find(n=>n[0]===node)?.[1]
  const rows=[['主节点',main&&main!=='nil'?'已选择':'未启用'],['转发方式',methods[m]||m],['UDP 节点',!active?'未接管':node==='same'?'跟随主节点':node==='nil'||!node?'已停用':label||'独立节点'],['目标端口 443',allowed==null?'请核对常用端口':allowed?'在范围内':'不在范围内']]
  return `<div class="q-checks">${rows.map(([k,v])=>`<div><span>${k}</span><strong>${esc(v)}</strong></div>`).join('')}</div>
   <div class="q-presets">${api.choices('proxy_mode').some(o=>o[0]==='redirect_tproxy')&&main&&main!=='nil'&&(!active||!node||node==='nil')?btn('udp',active?'UDP 跟随主节点':'启用 TProxy UDP 并跟随主节点','primary'):''}
   ${active&&nodes.length?`<label for="q-node">UDP 出口</label><select id="q-node">${options(nodes.filter(([id])=>id!=='urltest'||node==='urltest'),node)}</select>${btn('node','确定')}`:''}</div>
   <small>HTTP/3 取决于节点和网络的 UDP 支持。</small>`
 }
 function paint(){
  snapshot=[get('routing_mode'),get(proxy),get(direct),get('dns_server'),get('china_dns_server'),get('proxy_mode'),get('main_udp_node')]
  const mode=get('routing_mode'),simple=['gfwlist','global','proxy_mainland_china','bypass_mainland_china'].includes(mode)
  root.innerHTML=`<div class="q-body">${tab===1?servers(mode):simple?rules():'<p>请在客户端设置编辑自定义路由。</p>'}</div>
  <div class="q-foot"><span role="status" class="${bad?'error':''}">${esc(notice||'')}</span>${btn('sync','刷新')}</div>`
  if(tab===1)window.tideSubscription?.($('.subscription'),api.kit)
 }
 function add(values,key){
  const old=list(key),other=list(key===proxy?direct:proxy).map(x=>x.toLowerCase())
  const next=old.slice()
  for(const v of values){
   if(other.some(x=>x===v||x.endsWith('.'+v)||v.endsWith('.'+x)))throw Error(v+' 与另一列表冲突，请先移除重叠规则。')
   if(!next.some(x=>x.toLowerCase()===v))next.push(v)
  }
  if(next.length===old.length)throw Error('规则已存在。')
  api.set(key,next.join('\n'))
 }
 function message(text,error=false){
  notice=text;bad=error
  const status=$('.q-foot [role=status]')
  status.textContent=text;status.className=error?'error':''
 }
 root.addEventListener('click',event=>{
  const el=event.target.closest('[data-quick]')
  if(!el)return
  const [op,key,index]=el.dataset.quick.split(':')
  try{
   if(op==='sync'){notice='';bad=false;paint();return}
   if([get('routing_mode'),get(proxy),get(direct),get('dns_server'),get('china_dns_server'),get('proxy_mode'),get('main_udp_node')].some((v,i)=>v!==snapshot[i]))throw Error('设置已变化，请刷新。')
   if(!['gfwlist','global','proxy_mainland_china','bypass_mainland_china'].includes(get('routing_mode')))throw Error('路由模式已变化，请重新读取表单。')
   if(['ad','default','wan'].includes(op)){
    $('#q-'+key).value=op==='ad'?adguard:op==='wan'?'wan':key==='dns_server'?'8.8.8.8':'223.5.5.5'
    message('')
    return
   }
   if(op==='add')add([domain($('#q-domain').value)],$('#q-action').value==='proxy'?proxy:direct)
   else if(op==='gpt')add(['chatgpt.com','openai.com','oaistatic.com','oaiusercontent.com'],proxy)
   else if(op==='del'){
    const items=list(key)
    items.splice(+index,1)
    api.set(key,items.join('\n'))
   }else if(op==='dns')api.set(key,dns($('#q-'+key).value))
   else if(op==='node')api.set('main_udp_node',$('#q-node').value)
   else if(op==='udp'){
    const prev=get('proxy_mode')
    if(prev==='redirect')api.set('proxy_mode','redirect_tproxy')
    try{api.set('main_udp_node','same')}catch(e){if(prev==='redirect')api.set('proxy_mode',prev);throw e}
   }else return
   notice=api.demo?'':'待保存并应用'
   bad=false;paint()
   if(['udp','node'].includes(op)&&$('details'))$('details').open=true
  }catch(e){message(e.message,true)}
 })
 root.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.id==='q-domain'){e.preventDefault();$('[data-quick=add]').click()}})
 bindTabs(root,api,i=>{tab=i;notice='';bad=false;paint()})
}

// dnsmasq's address entries stay in LuCI's existing dynamic list.
window.tideLocalDNS=function(root,api){
 let current=[]
 const draw=(note='')=>{
  current=api.read()
  const rules=current.filter(v=>/^\/[a-z0-9.-]+\/$/i.test(v))
  root.innerHTML=`<div class="q-head"><h2>本地 DNS <span>域名拦截</span></h2><small>${api.demo?'演示 · ':''}dnsmasq</small></div>
   <div class="subscription"></div>
   <div class="q-add"><input id="q-block" aria-label="拦截域名" placeholder="例如 ads.example.com" autocomplete="off">${btn('block','添加拦截','primary')}</div>
   <p>手动拦截 · ${rules.length} 条</p>
   <div class="q-rulelist">${rules.map(v=>`<div class="q-rule"><span class="q-dot"></span><strong>${esc(v.slice(1,-1))}</strong><span>本地拦截</span>${btn('remove:'+v.slice(1,-1),'移除')}</div>`).join('')||'<p>还没有单域名拦截条目。</p>'}</div>
   <div class="q-foot"><span role="status">${esc(note||'仅显示单域名拦截条目。其他地址映射保留在下方。')}</span>${btn('refresh','重新读取表单')}</div>`
  window.tideSubscription?.(root.querySelector('.subscription'),api.kit)
 }
 root.addEventListener('click',e=>{
  const b=e.target.closest('[data-quick]')
  if(!b)return
  try{
   const [op,key]=b.dataset.quick.split(':')
   if(op==='refresh')return draw()
   if(JSON.stringify(current)!==JSON.stringify(api.read()))throw Error('设置已变化，请刷新。')
   let next
   if(op==='remove')next=current.filter(x=>x!=='/'+key+'/')
   else{
    const values=[domain(root.querySelector('#q-block').value)]
    next=current.slice()
    for(const v of values){
     if(current.some(x=>x.toLowerCase()==='/'+v+'/'))continue
     if(current.some(x=>x.toLowerCase().split('/').slice(1,-1).includes(v)))throw Error(v+' 已有地址映射，请先核对。')
     next.push('/'+v+'/')
    }
   }
   if(JSON.stringify(current)===JSON.stringify(next))throw Error('规则已存在。')
   api.write(next)
   draw(api.demo?'演示表单已更新。':'已填入下方地址列表。请检查后保存并应用，误拦截时可移除。')
  }catch(e){
   const note=root.querySelector('[role=status]')
   note.textContent=e.message;note.className='error'
  }
 })
 root.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.id==='q-block'){e.preventDefault();root.querySelector('[data-quick=block]').click()}})
 draw()
}
function localMap(map){
 const instances=map.data.sections('dhcp','dnsmasq')
 if(instances.length!==1)return false
 const sid=instances[0]['.name']
 const widget=()=>map.lookupOption('address',sid)?.[0]?.getUIElement(sid)
 if(!widget()||widget().options?.disabled||!Array.isArray(widget().getValue()))return false
 window.tideLocalDNS(panel,{
  read:()=>widget().getValue(),
  write:values=>{
   const w=widget()
   if(!w||w.options?.disabled||map.readonly||map.data.sections('dhcp','dnsmasq').length!==1||w.node?.querySelector('.add-item input[type=text]')?.value)
    throw Error('请先处理下方待编辑的地址或重新载入页面。')
   const before=w.getValue()
   w.setValue(values)
   if(JSON.stringify(w.getValue())!==JSON.stringify(values)){
    w.setValue(before)
    throw Error('表单未接受列表，请使用下方原生设置。')
   }
  }
 })
 return true
}
// Only enhance the matching native form. The demo supplies a separate adapter.
const panel=document.getElementById('tide-quick')
if(!panel||panel.dataset.type==='wifi')return
function mount(){
 const local=panel.dataset.type==='dns'
 const tabs=document.querySelector('#tabmenu ul.tabs')
 if(!local&&!tabs)return
 if(panel.dataset.type==='sub'){
  const url=tabs.querySelector('a[href$="/homeproxy/client"]')?.href
  if(!url)return
  observer.disconnect()
  for(const [hash,name] of [['rules','网站分流'],['dns','DNS 与去广告']]){
   const li=document.createElement('li'),a=document.createElement('a')
   a.href=url+'#tide-'+hash;a.textContent=name;li.append(a);tabs.append(li)
  }
  return
 }
 const el=document.getElementById(local?'cbi-dhcp':'cbi-homeproxy')
 if(!el||!window.L?.dom)return
 const map=L.dom.findClassInstance(el)
 if(!map?.lookupOption||map.config!==(local?'dhcp':'homeproxy')||map.readonly||L.hasViewPermission()===false)return
 if(local){
  if(localMap(map)){panel.hidden=false;observer.disconnect()}
  return
 }
 function field(k){
  const section=[proxy,direct].includes(k)?'control':'config'
  const option=map.lookupOption(k,section)?.[0]
  return {option,widget:option?.getUIElement(section)}
 }
 if(!field('routing_mode').widget)return
 const api={
  common:map.data?.get('homeproxy','infra','common_port'),
  has:k=>!!field(k).widget,
  get:k=>field(k).widget?.getValue(),
  choices(k){
   const {option:o}=field(k)
   return (o?.keylist||[]).map((v,i)=>[v,o.vallist[i]?.textContent||o.vallist[i]])
  },
  set(k,value){
   const {option,widget}=field(k)
   if(!widget||map.readonly||option.readonly||option.disabled||widget.options?.disabled||
    ![proxy,direct,'main_udp_node','proxy_mode','dns_server','china_dns_server'].includes(k))
    throw Error('此字段不可编辑，请在原生页面核对。')
   if(['main_udp_node','proxy_mode'].includes(k)&&!api.choices(k).some(([id])=>id===value))
    throw Error('此固件未提供所选项。')
   const before=widget.getValue()
   try{
    widget.setValue(value)
    map.checkDepends()
    if(String(widget.getValue()??'')!==value)throw Error()
   }catch{
    widget.setValue(before);map.checkDepends()
    throw Error('原生表单未接受此值，请在下方手动设置。')
   }
  }
 }
 observer.disconnect()
 window.tideQuick(panel,api)
 // Native save/reset rebuilds the map. Refresh the shortcut view when it does.
 const rebuilt=new MutationObserver(()=>{if(!panel.hidden&&el.isConnected&&field('routing_mode').widget)panel.querySelector('[data-quick=sync]')?.click()})
 rebuilt.observe(el,{childList:true})
}
const observer=new MutationObserver(mount)
observer.observe(document.getElementById('maincontent'),{childList:true,subtree:true})
mount()
})()
