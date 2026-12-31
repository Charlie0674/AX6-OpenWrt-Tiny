/* HomeProxy shortcuts only edit the existing LuCI widgets. Service control requires an explicit click. */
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
 if(api.liveTabs)return api.liveTabs(paint)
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
// Keep HomeProxy's editor, link parser, subscription widget and save handlers.
const reasons={
 offline:'客户端已停止',listener:'代理入口不可用',proxy:'代理拒绝连接',tls:'TLS 握手失败',
 reality:'REALITY 校验失败',refused:'连接被拒绝',route:'网络不可达',reset:'连接被重置',timeout:'连接超时',
 dns:'域名解析失败',port:'端口被占用',config:'节点或配置格式错误',cert:'证书校验失败',firewall:'防火墙或 nftset 出错',
 busy:'检测中，请稍后重试',node:'请先选择主节点并保存应用',save:'请先保存并应用更改',unsupported:'暂不支持检测',
 nftset:'dnsmasq 缺少 nftset 支持',server:'已启用服务端，请在系统启动项中管理',failed:'检测失败',start:'客户端未就绪，请查看运行日志',
 stop:'客户端仍在运行',helper:'检测助手不可用，请检查版本和权限'
}
function messageFor(code){return Object.hasOwn(reasons,code)?reasons[code]:reasons.failed}
let operation,execute
async function hp(...args){
 try{
  // Do not batch TCP with HTTPS. LuCI waits for the slowest reply in a batch.
  execute??=(await L.require('rpc')).declare({object:'file',method:'exec',params:['command','params'],nobatch:true,reject:true})
  const reply=await execute('/usr/libexec/tide-homeproxy',args)
  if(reply.code===0&&reply.stdout)return JSON.parse(reply.stdout)
 }catch{}
 return {error:'helper'}
}
function service(actions,editable=true,clear=()=>{}){
 const control=document.createElement('button'),state=document.createElement('span')
 const group=document.createElement('span')
 group.className='tide-service-control'
 control.className='tide-switch'
 control.setAttribute('role','switch')
 control.setAttribute('aria-label','代理客户端')
 control.setAttribute('aria-checked','false')
 control.type='button'
 state.className='tide-service'
 state.setAttribute('role','status')
 const peer=document.createElement('span')
 peer.className='tide-peer'
 if(editable)group.append(control)
 group.append(state,peer)
 actions.prepend(group)
 let running,server
 const label=v=>v===true?'运行中':v===false?'已停止':'未知'
 function render(client,svc,detail='',failed=false){
  running=client;server=svc
  peer.textContent='代理服务端 · '+label(server)
  peer.dataset.test=server?'ok':'off'
  state.dataset.test=failed?'fail':running?'ok':'off'
  state.textContent='代理客户端 · '+label(running)+(detail?' · '+detail:'')
  control.title=running==null?'重新获取状态':running?'停止代理客户端':'启动代理客户端'
  control.setAttribute('aria-checked',String(!!running))
  control.dataset.running=String(running)
 }
 // Follow the existing native client/server poll without starting a second timer.
 L.require('rpc').then(rpc=>{
  const follow=rpc.addInterceptor?.((msg,req)=>{
   if(!group.isConnected){rpc.removeInterceptor(follow);return}
   if(control.disabled||req.object!=='service'||req.method!=='list'||req.params?.name!=='homeproxy')return
   const data=msg?.result?.[0]===0?msg.result[1]:null
   const inst=data?.homeproxy?.instances
   if(!data||(data.homeproxy&&!inst)){render();return}
   const c=!!inst?.['sing-box-c']?.running,s=!!inst?.['sing-box-s']?.running
   if(c!==running||s!==server){if(c!==running)clear();render(c,s)}
  })
 }).catch(()=>{})

 async function refresh(op){
  control.disabled=true
  state.dataset.test=''
  state.textContent='代理客户端 · '+(op==='start'?'检查并启动…':op==='stop'?'停止中…':'读取中…')
  if(op==='start'&&(document.getElementById('tide-unsaved')||document.querySelector('[data-indicator="uci-changes"]')?.offsetWidth)){
   render(running,server,reasons.save,true)
  }else{
   if(op!=='status'&&operation)await operation
   let result
   if(op==='status')result=await hp(op)
   else{
    clear()
    operation=hp(op)
    result=await operation
    if(op==='start'&&result.running&&!result.error){
     state.textContent='代理客户端 · 验证连接…'
     control.setAttribute('aria-checked','true')
     operation=hp('verify')
     result=await operation
    }
    operation=null
    if(result.error&&result.running==null){
     const current=await hp('status')
     result.running=current.running;result.server=current.server
    }
   }
   const {error,preflight,ms}=result
   const detail=error?((preflight?'预检未通过，未启动 · ':'')+messageFor(error)):
    Number.isFinite(ms)?'代理 HTTPS '+ms+' ms':''
   render(result.running,result.server,detail,!!error)
  }
  control.disabled=false
 }
 let origin,dragged=false
 control.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0)return
  dragged=false;origin=e.clientX;control.setPointerCapture(e.pointerId)
 }
 control.onpointermove=e=>{
  if(origin==null||!e.isPrimary)return
  const dx=e.clientX-origin
  if(Math.abs(dx)>5)dragged=true
  if(dragged)control.style.setProperty('--slide',Math.max(0,Math.min(20,(running?20:0)+dx))+'px')
 }
 control.onpointercancel=()=>{origin=null;control.style.removeProperty('--slide')}
 control.onpointerup=e=>{
  if(origin==null||!e.isPrimary)return
  const dx=e.clientX-origin
  control.onpointercancel()
  if(dragged&&!control.disabled&&Math.abs(dx)>=10&&running===(dx<0))refresh(running?'stop':'start')
 }
 control.onclick=e=>{
  if(e.detail&&dragged)return
  if(!control.disabled)refresh(running==null?'status':running?'stop':'start')
 }
 refresh('status')
}
// One queue per transport. Slow HTTPS must never delay the next TCP result.
function latency(el){
 const lanes=['tcp','probe'].map(op=>({op,waiting:new Set(),active:false}))
 const paused=()=>document.hidden||document.querySelector('[data-indicator="poll-status"][data-style="inactive"]')
 async function next(lane){
  if(lane.active)return
  lane.active=true
  const {waiting,op}=lane
  try{
   while(waiting.size){
    if(op==='probe'&&operation){await operation;continue}
    const b=Array.from(waiting).find(x=>x.manual)||(!paused()&&waiting.values().next().value)
    if(!b)break
    waiting.delete(b)
    const row=b.closest('tr[data-sid]')
    if(!row?.isConnected||(!b.manual&&!b.offsetWidth))continue
    const id=row.dataset.sid,manual=b.manual
    io.unobserve(b)
    b.manual=false
    b.disabled=true
    b.dataset.test=''
    b.firstChild.textContent='检测中…'
    const job=hp(op,id,manual?'fresh':'cached')
    if(op==='probe')operation=job
    const r=await job
    if(operation===job)operation=null
    if(!b.isConnected||row.dataset.sid!==id)continue
    const ok=Number.isFinite(r.ms)
    const at=r.at?new Date(r.at*1000).toTimeString().slice(0,8):''
    b.dataset.test=ok?'ok':'fail'
    b.firstChild.textContent=ok?r.ms+' ms':messageFor(r.error)
    b.lastChild.textContent=at
    const tls=op==='probe'&&r.reality
    b.title=op==='tcp'?'重测 TCP 建连':tls?'重新诊断 REALITY 握手和 HTTPS':'重测节点 HTTPS'
    b.setAttribute('aria-label',b.title+'，'+b.firstChild.textContent+' '+at)
    if(op==='probe'){
     const note=b.parentElement.lastChild
     note.textContent=manual&&tls?(ok?'REALITY 握手通过':r.error==='reality'?'请核对节点参数和设备时间':'未确认 REALITY 握手'):''
    }
    b.disabled=false
    await new Promise(done=>setTimeout(done,op==='tcp'?60:220))
   }
  }finally{lane.active=false}
 }
 const resume=()=>lanes.forEach(next)
 const io=new IntersectionObserver(entries=>{
  for(const e of entries){
   const lane=lanes[+e.target.dataset.lane]
   if(e.isIntersecting)lane.waiting.add(e.target)
   else lane.waiting.delete(e.target)
  }
  resume()
 })
 document.addEventListener('visibilitychange',resume)
 const indicators=document.getElementById('indicators')
 if(indicators)new MutationObserver(resume).observe(indicators,{subtree:true,attributes:true,attributeFilter:['data-style']})
 function attach(){
  for(const row of el.querySelectorAll('tr[data-sid]')){
   const cell=row.querySelector('td.cbi-section-table-titles')
   if(!cell||!row.querySelector('[data-name="address"]')||cell.querySelector('.tide-probes'))continue
   const group=document.createElement('span')
   group.className='tide-probes'
   cell.append(group)
   for(const [i,lane] of lanes.entries()){
    const b=document.createElement('button')
    b.type='button';b.className='tide-delay';b.dataset.lane=i
    b.append('未测',document.createElement('time'))
    b.title=i?'诊断节点 HTTPS':'测试 TCP 建连'
    b.onclick=e=>{
     e.stopPropagation()
     if(b.disabled||b.manual)return
     b.manual=true;io.unobserve(b)
     lane.waiting.delete(b)
     lane.waiting.add(b)
     next(lane)
    }
    group.append(b);io.observe(b)
   }
   group.append(document.createElement('small'))
  }
 }
 attach()
 new MutationObserver(attach).observe(el,{childList:true})
}
function connection(el){
 const heading=el.querySelector(':scope > h2')
 if(!heading||heading.querySelector('.tide-check'))return
 const button=document.createElement('button'),status=document.createElement('span')
 button.type='button';button.className='cbi-button cbi-button-action tide-check'
 button.textContent='测试连接'
 const sites=[['baidu','百度'],['chatgpt','ChatGPT'],['claude','Claude'],['google','Google'],['github','GitHub']]
 button.title='测试 '+sites.map(x=>x[1]).join('、')
 status.className='tide-check-result'
 status.setAttribute('role','status')
 let generation=0
 async function batch(path){
  const token=++generation
  button.disabled=true
  button.textContent='测试中…'
  const selector=document.createElement('select')
  selector.className='tide-path'
  selector.setAttribute('aria-label','测试路径')
  selector.add(new Option('当前代理','proxy'))
  selector.add(new Option('路由器','router'))
  selector.value=path
  selector.title=path==='proxy'?'通过 HomeProxy 的 mixed 入口，遵循当前分流规则':'由路由器发起，遵循系统路由'
  selector.onchange=()=>batch(selector.value)
  status.replaceChildren(selector)
  const list=sites.map(([key,label])=>{
   const chip=document.createElement('button')
   chip.type='button'
   chip.textContent=label+' · 等待'
   chip.disabled=true
   chip.title='重新测试 '+label
   chip.onclick=async()=>{
    chip.disabled=true
    chip.dataset.test=''
    chip.textContent=label+' · 检查中'
    const res=await hp('site',key,path)
    if(token!==generation)return
    const ok=Number.isFinite(res.ms)
    chip.dataset.test=ok?'ok':res.http?'limited':'fail'
    const error=Number.isInteger(res.http)?'HTTP '+res.http:messageFor(res.error)
    chip.textContent=label+' · '+(ok?res.ms+' ms':error)
    chip.title=({403:'网站拒绝访问',429:'网站限制请求频率'})[res.http]||'重新测试 '+label
    chip.disabled=false
   }
   status.append(chip)
   return chip
  })
  for(const chip of list){
   if(!status.isConnected||token!==generation)break
   await chip.onclick()
  }
  if(token===generation){button.disabled=false;button.textContent='测试连接'}
 }
 button.onclick=async()=>{
  if(button.disabled)return
  button.disabled=true
  const token=++generation
  const current=await hp('status')
  if(token!==generation)return
  return batch(current.running===false?'router':'proxy')
 }
 const clear=()=>{generation++;status.replaceChildren();button.disabled=false;button.textContent='测试连接'}
 const actions=heading.querySelector('.tide-node-links')||document.createElement('span')
 actions.className='tide-node-links'
 actions.append(button)
 service(actions,true,clear)
 if(!actions.isConnected)heading.append(actions)
 heading.after(status)
}
function nodeTools(el,map,first){
 connection(el)
 const create=el.querySelector('[data-tab="node"] .cbi-section-create')
 const input=create?.querySelector('.cbi-section-create-name')
 const add=create?.querySelector('.cbi-button-add')
 const table=create?.parentElement.querySelector('table')
 if(!input||input.disabled||!table||!add||!map.data?.get||create.classList.contains('tide-nodes'))return
 const sub=el.querySelector('li[data-tab="subscription"] a')
 const field=el.querySelector('[data-name="subscription_url"] .add-item input:not([type=hidden])')
 const focusSub=()=>{
  sub.click()
  requestAnimationFrame(()=>{field.focus();field.scrollIntoView({block:'center'})})
 }
 // A named GridSection needs a unique UCI key before LuCI enables Add.
 let n=1
 while(map.data.get('homeproxy','node_'+n)!=null)n++
 const label=document.createElement('label')
 input.autocomplete='off'
 label.textContent='节点标识'
 input.before(label)
 label.append(input)
 if(!input.value)input.value='node_'+n
 input.dispatchEvent(new Event('keyup',{bubbles:true}))
 add.textContent='＋ 添加节点'
 if(sub&&field&&!field.disabled){
  const button=document.createElement('button')
  button.type='button';button.className='cbi-button cbi-button-action'
  button.textContent='添加订阅';button.onclick=focusSub
  create.append(button)
 }
 create.classList.add('tide-nodes')
 table.before(create)
 if(first&&location.hash==='#tide-subscribe'&&sub&&field&&!field.disabled)focusSub()
 if(first&&location.hash==='#tide-node'){
  el.querySelector('li[data-tab="node"] a')?.click()
  add.click()
 }
}
function nodeLinks(el,tabs){
 const href=tabs?.querySelector('a[href$="/homeproxy/node"]')?.href||window.L?.url?.('admin','services','homeproxy','node')
 const heading=el.querySelector(':scope > h2')
 if(!href||!heading||heading.querySelector('.tide-node-links'))return
 const links=document.createElement('span')
 links.className='tide-node-links'
 for(const [hash,text] of [['node','＋ 添加节点'],['subscribe','添加订阅']]){
  const link=document.createElement('a')
  link.className='cbi-button cbi-button-action'
  link.href=href+'#tide-'+hash;link.textContent=text
  links.append(link)
 }
 heading.append(links)
 connection(el)
}
// Only enhance the matching native form. The demo supplies a separate adapter.
// LuCI builds and replaces the menu separately from the form.
function watchTabs(root){
 const names=['网站分流','DNS 与去广告'],hashes=['#tide-rules','#tide-dns']
 const main=document.getElementById('maincontent')
 let index=hashes.indexOf(location.hash),paint
 function install(){
  const tabs=main.querySelector('#tabmenu ul.tabs')
  const client=tabs?.querySelector('a[href$="/homeproxy/client"]')
  if(!client||!tabs.querySelector('a[href$="/homeproxy/node"]'))return
  let extras=tabs.querySelectorAll('li.tide-extra')
  if(extras.length!==2){
   extras.forEach(li=>li.remove())
   for(const [i,label] of names.entries()){
    const li=document.createElement('li'),a=document.createElement('a')
    li.className='tide-extra'
    a.href=client.href+hashes[i];a.textContent=label;a.dataset.quick='tab:'+i
    li.append(a);tabs.append(li)
   }
   extras=tabs.querySelectorAll('li.tide-extra')
  }
  if(paint){
   client.closest('li').classList.toggle('active',index<0)
   extras.forEach((li,i)=>li.classList.toggle('active',i===index))
  }
 }
 function show(i){
  index=i
  root.hidden=i<0
  document.getElementById('cbi-homeproxy')?.classList.toggle('tide-away',i>=0)
  install()
  if(i>=0)paint(i)
 }
 main.addEventListener('click',e=>{
  const link=e.target.closest('#tabmenu a')
  if(!paint||!link||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return
  const i=hashes.indexOf(link.hash)
  if(i<0&&!(index>=0&&link.matches('[href$="/homeproxy/client"]')))return
  e.preventDefault()
  show(i)
  history.replaceState(null,'',location.pathname+location.search+(hashes[i]||''))
 })
 new MutationObserver(changes=>{
  if(changes.some(c=>c.target===main||c.target.closest('#tabmenu')))install()
 }).observe(main,{subtree:true,childList:true})
 install()
 return render=>{paint=render;document.getElementById('tabmenu')?.after(root);show(index)}
}
const panel=document.getElementById('tide-quick')
if(!panel||panel.dataset.type==='wifi')return
const liveTabs=panel.dataset.type==='dns'?null:watchTabs(panel)
function mount(){
 const local=panel.dataset.type==='dns'
 const tabs=document.querySelector('#tabmenu ul.tabs')
 if(panel.dataset.type==='sub'){
  const el=document.getElementById('cbi-homeproxy')
  if(!el||!window.L?.dom)return
  const map=L.dom.findClassInstance(el)
  if(!map||map.config!=='homeproxy')return
  observer.disconnect()
  const node=document.body.dataset.page==='admin-services-homeproxy-node'||location.pathname.endsWith('/homeproxy/node')
  const writable=!map.readonly&&L.hasViewPermission()!==false
  if(node&&writable)latency(el)
  function enhance(first){
   if(node&&writable){nodeTools(el,map,first);return}
   if(el.querySelector('.tide-service-control'))return
   const box=document.createElement('div')
   box.className='tide-instances'
   const title=el.querySelector(':scope > h2')
   if(title)title.after(box)
   else el.prepend(box)
   service(box,false)
  }
  enhance(true)
  new MutationObserver(()=>enhance(false)).observe(el,{childList:true})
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
 nodeLinks(el,tabs)
 if(!field('routing_mode').widget)return
 const api={
  liveTabs,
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
 const rebuilt=new MutationObserver(()=>{nodeLinks(el,tabs);if(!panel.hidden&&el.isConnected&&field('routing_mode').widget)panel.querySelector('[data-quick=sync]')?.click()})
 rebuilt.observe(el,{childList:true})
}
const observer=new MutationObserver(mount)
observer.observe(document.getElementById('maincontent'),{childList:true,subtree:true})
mount()
})()
