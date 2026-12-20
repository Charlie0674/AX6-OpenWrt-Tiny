/* Tide 2.1 · Dashboard and user-confirmed device actions. */
(() => {
'use strict'
const paths={
 ban:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M5 5l14 14',
 unknown:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3q-1 0-1 2M12 17h.1',
 down:'M12 4v16m-7-7 7 7 7-7',up:'M12 20V4m-7 7 7-7 7 7',
 link:'M9 15l6-6m-6-1 3-3a5 5 0 0 1 7 7l-3 3m-1 1-3 3a5 5 0 0 1-7-7l3-3',
 devices:'M11 17H2V4h18v4M7 21h4m-2-4v4m6-10h7v10h-7z',
 pc:'M3 4h18v13H3zM8 21h8m-4-4v4',phone:'M6 3h12v18H6zM11 18h2',
 tv:'M2 6h20v14H2zM8 2l4 4 4-4',disk:'M4 4h16v7H4zM4 14h16v7H4zM7 7h1M7 17h1',
 chart:'M3 20V9m6 11V4m6 16v-8m6 8V6',right:'M9 6l6 6-6 6',
 globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
 router:'M3 13h18v7H3zM7 17h1m3 0h1M6 13V7m12 6V7M9 5q3-3 6 0M11 8q1-1 2 0',
 port:'M3 4h18v13h-5v3H8v-3H3zM7 8v4m3-4v4m4-4v4m3-4v4',
 x:'M6 6l12 12M6 18 18 6',pause:'M8 5v14M16 5v14',play:'M6 4v16l14-8z',
 refresh:'M3 4v6h6m-6 0a9 9 0 1 1 1 7',wifi:'M1.63 7.98a15.5 15.5 0 0 1 20.74 0M4.71 11.4a10.9 10.9 0 0 1 14.58 0M7.78 14.82a6.3 6.3 0 0 1 8.44 0M11.2 19.5a.8.8 0 1 1 1.6 0 .8.8 0 0 1-1.6 0',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
 box:'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10',
 map:'M2 9h6v6H2zM16 3h6v6h-6zM16 15h6v6h-6zM8 12h4V6h4m-4 6v6h4',
 list:'M3 5h1m3 0h14M3 12h1m3 0h14M3 19h1m3 0h14'
}
const icon=(k,n=18)=>`<svg aria-hidden="true" width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.8"><path d="${paths[k]||paths.pc}"/></svg>`
const esc=x=>String(x??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const fmt=x=>x==null?'—':x.toLocaleString('en-US')
const time=(t,s=false)=>new Date(t).toTimeString().slice(0,s?8:5)
const rate=v=>v==null?'—':v>0&&v<1?Math.round(v*1000)+' Kbps':v.toFixed(2)+' Mbps'
const bytes=v=>v==null?'—':v>=1073741824?(v/1073741824).toFixed(1)+' GiB':v>=1048576?(v/1048576).toFixed(1)+' MiB':v>1024?(v/1024).toFixed(1)+' KiB':v+' B'
const upTime=t=>t==null?'—':Math.floor(t/86400)+' 天 '+Math.floor(t/3600%24)+' 小时 '+Math.floor(t/60%60)+' 分'
const btn=(key,t,i='')=>`<button type="button" data-do="${key}" data-val="${i}">${t}</button>`
const control=(key,k,title)=>`<button type="button" data-do="${key}" title="${title}" aria-label="${title}">${icon(k,16)}</button>`
const tabs=(key,items,index)=>`<div class="segments">${items.map((t,i)=>`<button type="button" data-do="${key}" data-val="${i}" aria-pressed="${i===index}">${t}</button>`).join('')}</div>`
const proto=f=>f.layer4==='tcp'?1:f.layer4==='udp'?2:3
const label=['全部','TCP','UDP','其他']
function pathFor(points,k,top,height){
 let line='',area='',start=null,prev
 for(let i=0;i<=points.length;i++){
  const x=i*800/(points.length-1),v=points[i]?.[k]
  if(v==null){
   if(start!=null)area+=' L'+prev[0]+' '+height+' H'+start+' Z'
   start=null
   continue
  }
  const y=height*(1-v/top),mid=prev?(x+prev[0])/2:0
  const part=start==null?'M'+x+' '+y:'C'+[mid,prev[1],mid,y,x,y].map(n=>n.toFixed(2)).join(' ')
  if(start==null)start=x
  area+=part;line+=part;prev=[x,y]
 }
 const id='tide'+height+k,color=k?'var(--sky)':'var(--fire)'
 return `<defs><linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${color}" stop-opacity=".24"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
 <path d="${area}" fill="url(#${id})"/><path d="${line}" stroke="${color}" stroke-width="${height===40?1.75:2.2}" vector-effect="non-scaling-stroke" fill="none"/>`
}
function chart(points,span,now){
 const max=Math.max(0.1,...points.flat()),unit=10**Math.floor(Math.log10(max/4))
 const top=Math.ceil(max/4/unit)*unit*4
 if(points.filter(p=>p[0]!=null).length<2)return '<div class="blank">等待 WAN 接口的连续采样…</div>'
 const ticks=Array.from({length:6},(_,i)=>time(now-span*60000*(1-i/5)))
 return `<div class="plot"><svg width="100%" height="100%" viewBox="0 0 800 184" preserveAspectRatio="none">${pathFor(points,0,top,184)+pathFor(points,1,top,184)}</svg>
 ${[0,1,2,3,4].map(i=>`<div class="rule" style="top:${25*i}%"><span>${+(top*(4-i)/4).toPrecision(4)}</span></div>`).join('')}
 <div class="axis">${ticks.map(t=>'<span>'+t+'</span>').join('')}</div><div class="hair"><span></span></div></div>`
}
function spark(points,k){
 const tail=points.slice(-29)
 if(tail.filter(v=>v[k]!=null).length<2)return ''
 return `<svg aria-hidden="true" class="spark" viewBox="0 0 800 40" preserveAspectRatio="none">${pathFor(tail,k,Math.max(.1,...tail.map(p=>p[k])),40)}</svg>`
}
window.mountTide=function(api){
 const root=api.root||document.getElementById('tide')
 if(!root)return
 root.innerHTML='<div class="board"><div role="status" class="native">正在读取网络状态… <a href="?tide_native=1">仅看 LuCI 原生概览</a></div></div><dialog aria-label="网络详情"></dialog>'
 const $=s=>root.querySelector(s),board=$('.board'),dlg=$('dialog')
 let state,updated=0,busy=false,err='',range=2,paused=false,expanded=false,series=[]
 let flows=null,loading=false,flowTime,reason='',mode=0,protocol=0,query='',selected='',page=0,exact='',current=''
 const pollButton=()=>document.querySelector('#indicators [data-indicator=poll-status]')
 paused=pollButton()?.dataset.style==='inactive'
 document.addEventListener('tide-refresh',e=>{
  if(paused===!e.detail)return
  paused=!e.detail
  if(!root.isConnected)return
  const stamp=$('.decktitle small')
  if(stamp)stamp.textContent=paused?'已暂停':'更新于 '+time(updated,true)
  if(current==='connections')modal()
 })
 const history=api.seed||[]
 const spans=[1,5,15]
 function points(){
  const slots=Array.from({length:spans[range]*10+1},()=>[null,null])
  for(const p of history){
   const index=slots.length-1-Math.round((updated-p[0])/6000)
   if(index>=0&&index<slots.length)slots[index]=[p[1],p[2]]
  }
  return slots
 }
 function headline(){
  const s=state
  const cards=[
   ['down','下载速率',s.down?.toFixed(2)??'—','Mbps'],
   ['up','上传速率',s.up?.toFixed(2)??'—','Mbps'],
   ['link','活跃连接',fmt(s.count),' / '+fmt(s.max)],
   ['devices',api.demo?'在线终端':'已知终端',s.clients==null?'—':s.clients.length,'台']
  ]
  return `<div class="decktitle"><h1>网络概览</h1><span class="model">${esc(s.model)}</span>${api.demo?'<span class="example">演示</span>':''}
   <div class="push row"><small>${paused?'已暂停':'更新于 '+time(updated,true)}</small>${pollButton()?'':control('pause',paused?'play':'pause',paused?'继续刷新':'暂停刷新')}${control('refresh','refresh','立即刷新')}</div></div>
   <div class="kpis">${cards.map(([ic,t,v,u],i)=>`<section class="card k${i}"><h3><b class="bubble">${icon(ic)}</b>${t}${i>1?btn(i===2?'connections':'manage',(i===2?'查看':'管理')+icon('right',14)):''}</h3>
   <div class="number"><strong>${v}</strong><span>${u}</span>${i<2?spark(series,i):''}</div>
   ${i<2?'<small>'+esc(s.dev||'WAN')+' · '+(i?'发送':'接收')+'</small>':i===2?meter(s.count,s.max):'<small>'+esc(s.clientNote)+'</small>'}</section>`).join('')}</div>`
 }
 function meter(v,total,text){
  const percent=total&&v!=null?Math.min(100,Math.max(0,Math.round(v*100/total))):null
  return `<div class="meter"><div><b style="width:${percent||0}%"></b></div><small>${text??(percent==null?'—':percent+'%')}</small></div>`
 }
 function network(){
  const edit=api.demo?'#lan':api.links?.find(([name])=>name==='网络接口')?.[1]
  const s=state
  return `<section class="card net"><h3>${icon('globe',20)}上网信息<span class="pill ${s.online?'':'unknown'}">${s.online?'WAN 已连接':'WAN 未连接'}</span></h3>
   ${[['接入方式',s.transport],['LAN IPv4',s.lan],['WAN IPv4',s.wan],['默认网关',s.gateway],['DNS 服务器',s.dns],['IPv6',s.ipv6]].map(([k,v])=>`<div class="pair"><span>${k}${k==='LAN IPv4'&&edit?`<a class="lan-link" href="${esc(edit)}">切换网段</a>`:''}</span><strong>${esc(v)}</strong></div>`).join('')}</section>`
 }
 function health(){
  const s=state
  return `<section class="card health"><h3>${icon('router',21)}路由器状态${btn('space','可用空间 '+icon('right',14))}</h3>
  ${[['CPU',s.cpu,100,s.load!=null?'1 分钟负载 '+s.load:'—'],['内存',s.mem,s.ram,bytes(s.mem)+' / '+bytes(s.ram)],['存储',s.used,s.size,bytes(s.used)+' / '+bytes(s.size)],['温度',s.temp,100,s.temp==null?'—':'热区 0']].map(([k,v,total,t],i)=>`<div class="resource r${i}">${k}${meter(v,total,i===3?(v==null?'—':v+'°C'):null)}<small>${esc(t)}</small></div>`).join('')}
  <div class="pair"><span>运行时间</span><strong>${upTime(s.uptime)}</strong></div>
  <div class="shortcuts">${(api.links||[]).map(([name,href,ic])=>`<a href="${esc(href)}">${icon(ic,16)}${esc(name)}</a>`).join('')}</div></section>`
 }
 const aliases='tide.alias.'
 const alias=mac=>{try{return localStorage.getItem(aliases+mac)||''}catch{return ''}}
 const nameOf=d=>alias(d.mac)||d.name||(managing()?'未命名设备':d.mac)
 const mobileIcon=d=>d.icon||(/phone|android|ipad/i.test(d.name)?'phone':d.name?'pc':'unknown')
 let filter=0,keyword='',device,extend=false,rows=[],saving=false,feedback='',inventory
 const managing=()=>location.hash==='#tide-devices'
 function title(text){
  return `<div class="decktitle"><h1>${text}</h1><span class="model">${esc(state.model)}</span>${api.demo?'<span class="example">演示</span>':''}
    <div class="push row"><small>${paused?'已暂停':'更新于 '+time(updated,true)}</small>${pollButton()?'':control('pause',paused?'play':'pause',paused?'继续刷新':'暂停刷新')}${control('refresh','refresh','立即刷新')}</div></div>`
 }
 function list(){
  const all=inventory.clients
  const sets=[all.filter(d=>d.wifi),all.filter(d=>!d.wifi),inventory.blocked]
  const counts=[fmt(inventory.onlineCount),sets[1].length,inventory.available?sets[2].length:'—']
  const labels=['Wi-Fi 在线','其他记录','黑名单'].map((s,i)=>s+' '+counts[i])
  return `<section class="card roster">
  <h3>${icon('devices',21)}设备管理${btn('back','返回概览 '+icon('right',14))}</h3>
  <div class="filters">${tabs('filter',labels,filter)}<label>${icon('search',17)}<input type="search" id="device-search" aria-label="搜索设备名、IP 或 MAC" placeholder="搜索设备名、IP 或 MAC" value="${esc(keyword)}"></label></div>
  ${inventory.notice?'<div class="hint">'+esc(inventory.notice)+'</div>':''}
  <div class="entries"></div></section>`
 }
 function entries(){
  if(!$('.entries'))return
  const q=keyword.trim().toLowerCase()
  const pool=filter===2?inventory.blocked:inventory.clients.filter(d=>!!d.wifi===(filter===0))
  const match=pool.filter(d=>[nameOf(d),d.name,d.mac,d.mac.replaceAll(':',''),d.ip,d.ssid].join(' ').toLowerCase().includes(q))
  rows=match
  $('.entries').innerHTML=`<div class="entry fields"><span>设备名称</span><span>IP 地址</span><span>MAC 地址</span><span>${filter===1?'记录来源':filter===2?'范围':'无线网络'}</span><span>操作</span></div>
  ${rows.map((d,i)=>`<div class="entry">
    <button type="button" data-do="device" data-val="${i}"><b class="bubble">${icon(mobileIcon(d),20)}</b><strong>${esc(nameOf(d))}</strong>${d.self?'<em>本机</em>':''}</button>
    <span class="ip">${esc(d.ip||'未获取')}</span><span class="mac">${esc(d.mac)}</span>
    <span class="wire">${icon(d.wifi?'wifi':d.blocked?'ban':'list',16)} ${filter===1?'主机记录':esc(d.coverage||d.ssid)} ${d.link?'<small>'+esc(d.link)+'</small>':''}</span>
    <div class="ops">${btn('device','详情',i)}${d.extend?btn('extend','全部拉黑',i):''}${d.wifi||d.blocked?d.disabled?'<small title="'+esc(d.disabled)+'">'+(d.self?'管理中':esc(d.disabled))+'</small>':btn('action',d.blocked?'解除':'拉黑',i):''}</div>
   </div>`).join('')||'<div class="blank">'+(q?'没有匹配的设备':filter===0&&inventory.partial?'未能读取 Wi-Fi 在线设备，请检查无线状态和权限':filter===2&&!inventory.available?'黑名单不可用':['没有已连接的 Wi-Fi 设备','暂无其他设备记录','黑名单为空'][filter])+'</div>'}
   `
 }
 function clients(){
  const list=state.clients||[],visible=expanded?list:list.slice(0,5)
  const columns=api.demo?['设备','接入方式','IP 地址','↓ 下载','↑ 上传']:['设备','IP 地址','MAC 地址','连接']
  return `<section id="tide-clients" class="card clients ${api.demo?'exampleList':'known'}"><h3>${icon('devices',20)}终端设备 <em>${state.clients==null?'—':list.length}</em>${btn('manage','设备管理 '+icon('right',15))}</h3>
  <div class="device fields">${columns.map(t=>'<span>'+t+'</span>').join('')}</div>
  ${visible.map((d,i)=>`<button class="device" data-do="summary-device" data-val="${i}"><span><b class="bubble">${icon(d.icon||'pc')}</b><strong>${esc(nameOf(d))}</strong></span>
  ${api.demo?'<span>'+icon(d.link==='有线'?'port':'wifi',15)+esc(d.link)+'</span>':''}<span>${esc(d.ip)}</span>
  ${api.demo?'<span>'+rate(d.down)+'</span><span>'+rate(d.up)+'</span>':'<span>'+esc(d.mac)+'</span><span>详情 '+icon('right',14)+'</span>'}</button>`).join('')||'<div class="blank">暂无可用终端记录</div>'}
  ${list.length>5?btn('expand',expanded?'收起列表':'展开全部 '+list.length+' 台终端'):''}</section>`
 }
 function render(){
  if(!state){
   if(err)board.innerHTML='<div class="fault">'+esc(err)+' '+btn('refresh','重试')+' <a href="?tide_native=1">仅看 LuCI 原生概览</a></div>'
   return
  }
  root.dataset.view=managing()?'devices':'home'
  if(managing()){
   board.innerHTML=title('我的设备')+(err?'<div class="fault">'+esc(err)+'</div>':'')+(feedback?'<div class="hint" role="status">'+esc(feedback)+'</div>':'')+(inventory?list():'<div class="blank">'+(err?'读取失败，请重试。':'正在读取设备…')+btn('back','返回概览')+'</div>')
   entries()
   return
  }
  series=points()
  board.innerHTML=headline()+(err?'<div class="fault">'+esc(err)+'</div>':'')+`
   <div class="columns"><section class="card traffic"><h3>${icon('chart',20)}实时流量<small>Mbps</small>
   <div class="keys push"><i></i>下载<i></i>上传</div>${tabs('range',['1 分钟','5 分钟','15 分钟'],range)}</h3>${chart(series,spans[range],updated)}</section>
   ${network()}${clients()}${health()}</div>
   <div class="native"><strong>LuCI 原生概览</strong><a href="${api.demo?'#view':'?tide_native=1'}" data-do="details">查看端口与系统详情 ${icon('right',15)}</a></div>`
 }
 window.addEventListener('hashchange',()=>{
  if(!root.isConnected)return
  if(dlg.open&&!saving)dlg.close()
  if(!managing()){filter=0;keyword='';feedback='';inventory=null}
  render()
  if(managing())refresh(true)
  if(location.hash==='#view')document.getElementById('view')?.scrollIntoView()
  else window.scrollTo(0,0)
 })
 function space(){
  current='space'
  dlg.className='verify'
  dlg.innerHTML=`<h3>${icon('disk',21)}可用空间${api.demo?'<em>演示</em>':''}${control('close','x','关闭')}</h3>
   ${[['系统可写空间',state.writable],['临时空间 /tmp',state.tmp],['可用内存',state.available]].map(([k,v])=>`<div class="pair"><span>${k}</span><strong>${bytes(v)}</strong></div>`).join('')}
   <p>安装软件包看系统可写空间。上传固件还需检查临时空间与内存，两者共享资源。</p>`
  dlg.showModal()
 }
 function showDevice(d){
  if(!d)return
  device=d;current='device';dlg.className='drawer'
  dlg.innerHTML=`<h3>${icon(mobileIcon(d),22)}${esc(nameOf(d))}${control('close','x','关闭')}</h3>
   ${[['设备名称',d.name||'未命名设备'],['IP 地址',d.ip],['MAC 地址',d.mac],...(d.ssid?[['无线网络',d.ssid],...(d.link?[['频段或接口',d.link]]:[])]:[['来源','LuCI 主机记录']]),...(d.signal?[['信号',d.signal+' dBm']]:[])].map(([k,v])=>`<div class="pair"><span>${k}</span><strong>${esc(v)}</strong></div>`).join('')}
   <div class="alias"><label for="alias">设备备注 · 仅保存在此浏览器</label><div class="row"><input id="alias" maxlength="32" placeholder="例如，客厅电视" value="${esc(alias(d.mac))}">${btn('rename','保存')}</div><small role="status"></small></div>
   ${api.demo&&d.down!=null?'<div class="pair">下载 / 上传<strong>'+rate(d.down)+' / '+rate(d.up)+'</strong></div>':''}
   ${d.ip?btn('specific','查看此 IP 的连接 '+icon('right'),esc(d.ip)):''}
   ${!managing()?btn('manage','管理 Wi-Fi 设备'):d.disabled?'<div class="hint">'+esc(d.disabled)+'</div>':d.wifi||d.blocked?btn('action',d.blocked?'解除拉黑':'拉黑此设备','detail'):''}`
  if(!dlg.open)dlg.showModal()
 }
 function confirmDevice(d,fill=false){
  if(!d||saving||(fill?!d.extend:d.disabled))return
  extend=fill
  current='confirm';device=d
  const action=fill?'全部拉黑':d.blocked?'解除拉黑':'拉黑'
  dlg.className='verify'
  dlg.innerHTML=`<h3>${icon(d.blocked&&!fill?'wifi':'ban',22)}${fill?'在其余网络拉黑此设备？':'确认'+action+'这台设备？'}</h3>
    <div class="pair">设备<strong>${esc(nameOf(d))}</strong></div>
    <div class="pair">IP 地址<strong>${esc(d.ip)}</strong></div>
    <div class="pair">MAC 地址<strong>${esc(d.mac)}</strong></div>
    ${d.excluded?'<div class="pair">单独管理<strong>'+esc(d.excluded)+'</strong></div>':''}
    <div class="fault" role="alert"></div><div class="row">${btn('close','取消')}${btn('confirm',api.demo?'确认'+action:'暂存并核对')}</div>`
  if(!dlg.open)dlg.showModal()
  else dlg.querySelector('button').focus()
 }
 dlg.addEventListener('cancel',e=>{if(saving)e.preventDefault()})
 async function submit(){
  if(saving||current!=='confirm')return
  saving=true
  dlg.querySelectorAll('button').forEach(b=>b.disabled=true)
  try{
   const review=await api.stage(device,extend)
   feedback=api.demo?'':'已暂存'
   dlg.close()
   await refresh(true)
   if(review)review()
  }catch(e){
   if(!dlg.open){feedback='请在 LuCI 查看待应用的配置。';render();return}
   dlg.querySelector('.fault').textContent=e.message||'操作失败，请刷新后重试。'
   dlg.querySelector('[data-do=close]').disabled=false
  }finally{saving=false}
 }

 async function refresh(force=false){
  if(busy)return
  busy=true
  const devices=managing()
  try{
   if(!devices||!state)state=await api.read(force)
   if(devices)inventory=await api.inventory(force)
   updated=Date.now()
   err=''
   if(!devices&&state.down!=null&&state.up!=null)history.push([updated,state.down,state.up])
   while(history.length>151||history[0]?.[0]<updated-900000)history.shift()
  }catch{
   if(devices)inventory=null
   err=devices?'无法读取设备，请检查会话或刷新。':'未能更新概览，仍可使用下方 LuCI 原生页面。'
  }finally{
   busy=false
   if(devices!==managing())refresh(true)
   else try{render()}catch{
    delete root.dataset.view
    board.innerHTML='<div class="fault">网络概览显示失败。 '+btn('refresh','重试')+' <a href="?tide_native=1">仅看 LuCI 原生概览</a></div>'
   }
  }
 }
 function groups(rows,key){
  const map=new Map()
  for(const r of rows){
   const id=r[key]
   if(!map.has(id))map.set(id,{id,n:0,service:r.service})
   map.get(id).n++
  }
  return [...map.values()].sort((a,b)=>b.n-a.n)
 }
 function graph(rows,hosts){
  const a=groups(rows,'src'),b=groups(rows,'dst'),left=a.slice(0,6),right=b.slice(0,6)
  const edges=new Map()
  for(const r of rows){
   const i=left.findIndex(o=>o.id===r.src),j=right.findIndex(o=>o.id===r.dst),p=proto(r)
   if(i<0||j<0)continue
   const key=i+'-'+j+'-'+p
   if(!edges.has(key))edges.set(key,{i,j,p,n:0})
   edges.get(key).n++
  }
  const wires=[...edges.values()]
  const match=e=>!selected||left[e.i].id===selected||right[e.j].id===selected
  function node(o,i,source){
   const client=source?hosts.get(o.id):null, name=source?client?.name:o.service
   const lit=selected===o.id||!selected||wires.some(e=>(source?e.i:e.j)===i&&match(e))
   return `<button class="node ${selected===o.id?'chosen':''} ${lit?'':'muted'}" data-do="node" data-val="${esc(o.id)}"><b class="bubble">${icon(source?client?.icon||'pc':'globe')}</b><span><strong>${esc(name||o.id)}</strong><small><span>${name?esc(o.id)+' · ':''}</span>${fmt(o.n)} 条</small></span></button>`
  }
  return `<div class="netmap"><div class="row"><b>来源设备 · ${a.length}</b><b class="push">目标地址 · ${b.length}</b></div>
  <div class="diagram"><div>${left.map((o,i)=>node(o,i,true)).join('')}</div>
  <svg width="100%" height="100%" viewBox="0 0 500 420" preserveAspectRatio="none" fill="none">${wires.map(e=>{
   const y=e.i*70+35,z=e.j*70+35
   return `<path d="M0 ${y} C240 ${y} 260 ${z} 500 ${z}" stroke="var(--p${e.p})" stroke-width="${Math.min(8,1+.32*Math.sqrt(e.n))}" opacity="${match(e)?.76:.08}"><title>${label[e.p]} · ${e.n} 条</title></path>`
  }).join('')}</svg>
  <div>${right.map((o,i)=>node(o,i,false)).join('')}</div></div></div>
  <div class="keyline"><span class="keys"><i></i>TCP<i></i>UDP<i></i>其他</span><small>两端各取前 6 项 · 线宽表示连接数 · 已显示 ${fmt(wires.reduce((n,e)=>n+e.n,0))} / ${fmt(rows.length)} 条</small>${selected?btn('related','关联列表 '+icon('right',14)):'<small>点选节点高亮关联</small>'}</div>`
 }
 function table(rows,hosts){
  const chunk=12
  if(page*chunk>=rows.length)page=0
  return `<div class="sheet"><div class="flow fields"><span>协议</span><span>来源设备</span><span>目标地址</span><span>端口</span><span>累计传输</span></div>
  ${rows.slice(page*chunk,(page+1)*chunk).map(r=>`<div class="flow"><strong style="color:var(--p${proto(r)})">${esc(r.layer4.toUpperCase())}</strong><span>${esc(hosts.get(r.src)?.name||r.src)} <small>${esc(r.sport||'')}</small></span><span>${esc(r.dst)}</span><span>${esc(r.dport)}</span><span>${bytes(r.bytes)}</span></div>`).join('')}</div>
  <div class="row pager"><small>共 ${fmt(rows.length)} 条 · 第 ${page+1} / ${Math.ceil(rows.length/chunk)} 页</small>${page>0?btn('prev','上一页'):''}${(page+1)*chunk<rows.length?btn('next','下一页'):''}</div>`
 }
 function results(){
  if(current!=='connections'||!$('#traffic-result'))return
  const hosts=new Map((state.clients||[]).map(d=>[d.ip,d]))
  const q=query.trim().toLowerCase()
  const rows=(flows||[]).filter(r=>(!protocol||proto(r)===protocol)&&(!exact||r.src===exact||r.dst===exact)&&(!q||[r.src,r.dst,r.sport,r.dport,r.service,hosts.get(r.src)?.name].join(' ').toLowerCase().includes(q)))
  $('#traffic-result').innerHTML=reason?'<div class="blank">'+esc(reason)+'</div>':!flows?'<div class="blank">正在读取实时连接…</div>':!rows.length?'<div class="blank">没有匹配的连接</div>':mode?table(rows,hosts):graph(rows,hosts)
 }
 function modal(){
  const counts=[0,0,0,0]
  for(const f of flows||[])counts[proto(f)]++
  dlg.className='connections'
  dlg.innerHTML=`<h3>${icon('link',21)}实时连接监控 <em>${flows?fmt(flows.length)+' 条':'…'}</em>
   <div class="push row">${tabs('mode',[icon('map',16)+'关系图',icon('list',16)+'连接列表'],mode)}${control('pause',paused?'play':'pause',paused?'继续刷新':'暂停刷新')}${control('sync','refresh','刷新连接')}${control('close','x','关闭')}</div></h3>
   <div class="summary">${['TCP 连接','UDP 连接','其他协议','连接池占用'].map((t,i)=>`<div>${t}<strong>${i===3?(state.max&&state.count!=null?Math.round(100*state.count/state.max)+'%':'—'):flows?fmt(counts[i+1]):'—'}</strong></div>`).join('')}</div>
   <div class="filters">${tabs('proto',label,protocol)}${exact?btn('clear',esc(exact)+' '+icon('x',13)):''}<label>${icon('search',16)}<input type="search" aria-label="搜索设备、IP 或端口" placeholder="搜索设备、IP 或端口" value="${esc(query)}"></label></div>
   <div id="traffic-result"></div><small class="stamp">${reason?'连接数据未更新':paused?'已暂停':flowTime?'每 6 秒刷新 · '+time(flowTime,true):''}</small>`
  results()
 }
 async function loadFlows(){
  if(loading)return
  loading=true
  try{
   const rows=await api.connections()
   if(current!=='connections')return
   if(!Array.isArray(rows))throw new Error()
   flows=rows;flowTime=Date.now();reason=''
  }catch{reason='无法读取 LuCI 连接列表，请检查权限或稍后重试。'}
  finally{
   loading=false
   if(current==='connections'&&!$('input:focus'))modal()
  }
 }
 function openFlows(ip=''){
  current='connections';protocol=0;mode=0;page=0;selected='';query='';exact=ip;flows=null;flowTime=null;reason=''
  modal()
  if(!dlg.open)dlg.showModal()
  loadFlows()
 }
 dlg.addEventListener('close',()=>{current='';flows=null;dlg.innerHTML=''})
 root.addEventListener('click',e=>{
  const b=e.target.closest('[data-do]')
  if(!b)return
  const k=b.dataset.do,val=b.dataset.val
  switch(k){
   case 'details':{
    if(api.demo||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return
    // Never jump to an empty #view. Let the link request a fresh native page.
    const first=Array.from(document.querySelectorAll('#view .cbi-section')).find(n=>n.offsetHeight)
    if(first){
     e.preventDefault()
     first.scrollIntoView({block:'start'})
    }
    return
   }
   case 'pause':if(pollButton())return pollButton().click()
    paused=!paused;render();if(current==='connections')modal();return
   case 'refresh':feedback='';return refresh(true)
   case 'space':return space()
   case 'connections':return openFlows()
   case 'range':range=+val;return render()
   case 'manage':if(dlg.open)dlg.close();location.hash='tide-devices';return
   case 'back':location.hash=api.demo?'status':'';return
   case 'expand':expanded=!expanded;return render()
   case 'summary-device':return showDevice(state.clients[+val])
   case 'filter':filter=+val;keyword='';feedback='';return render()
   case 'device':return showDevice(rows[+val])
   case 'extend':return confirmDevice(rows[+val],true)
   case 'action':return confirmDevice(val==='detail'?device:rows[+val])
   case 'confirm':return submit()
   case 'rename':{
    const name=$('#alias').value.trim()
    try{
     if(name)localStorage.setItem(aliases+device.mac,name)
     else localStorage.removeItem(aliases+device.mac)
     showDevice(device);render()
     $('.alias small').textContent=name?'已保存':'已清除'
    }catch{$('.alias small').textContent='此浏览器无法保存备注。'}
    return
   }
   case 'specific':return openFlows(val)
   case 'close':return dlg.close()
   case 'sync':return loadFlows()
   case 'mode':mode=+val;page=0;selected='';break
   case 'node':selected=selected===val?'':val;return results()
   case 'related':exact=selected;selected='';mode=1;page=0;break
   case 'clear':exact='';selected='';page=0;break
   case 'proto':protocol=+val;selected='';page=0;break
   case 'next':page++;return results()
   case 'prev':page--;return results()
   default:return
  }
  modal()
 })
 root.addEventListener('input',e=>{
  if(e.target.id==='device-search'){keyword=e.target.value;return entries()}
  if(current!=='connections')return
  query=e.target.value;page=0;selected='';results()})
 root.addEventListener('pointermove',e=>{
  const el=e.target.closest('.plot')
  if(!el)return
  const ratio=Math.min(1,Math.max(0,(e.clientX-el.getBoundingClientRect().left)/el.clientWidth))
  const [d,u]=series[Math.round(ratio*(series.length-1))]
  $('.hair').style.left=100*ratio+'%'
  $('.hair span').style.transform=ratio>.57?'translateX(-108%)':'translateX(8%)'
  $('.hair span').innerHTML=time(updated-(1-ratio)*spans[range]*60000,true)+'<br>↓ '+rate(d)+'<br>↑ '+rate(u)
 })
 refresh()
 api.every(async()=>{
  if(!root.isConnected||paused||document.hidden||$('.plot:hover')||$('input:focus')||saving||current==='space'||current==='device'||current==='confirm'||root.contains(document.activeElement)&&document.activeElement.matches('button:focus-visible'))return
  await refresh()
  if(current==='connections')await loadFlows()
 })
}
})()
