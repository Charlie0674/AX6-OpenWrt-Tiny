/* Preserve native LuCI text nodes, links and polling handlers. */
(() => {
'use strict'
// Some snapshots still call the legacy helper from ui.showTooltip.
if(window.L&&typeof window.findParent==='undefined')
 window.findParent=(node,selector)=>node?.closest?.(selector)??null
const tools=document.querySelector('header.tide .tide-tools')
let bar=document.getElementById('indicators')
if(!bar&&tools){
 bar=document.createElement('div')
 bar.id='indicators'
 tools.append(bar)
}
if(!bar)return
const badges='[data-indicator=poll-status],[data-indicator=uci-changes]'
// Use LuCI's live poll and permission-filtered menu even if menu-bootstrap fails.
let poll,backup
function ensurePoll(){
 if(!poll)return
 const native=bar.querySelector('span[data-indicator=poll-status]')
 if(native){backup?.remove();return}
 if(!backup){
  if(!poll.active())return
  backup=document.createElement('button')
  backup.type='button'
  backup.dataset.indicator='poll-status'
  backup.addEventListener('click',()=>poll.active()?poll.stop():poll.start())
 }
 const state=poll.active()?'active':'inactive'
 if(backup.dataset.style!==state)backup.dataset.style=state
 if(!backup.isConnected)bar.append(backup)
}
async function ensureMenu(){
 let top=document.getElementById('topmenu')
 if(!top&&tools){
  top=document.createElement('ul')
  top.id='topmenu'
  top.className='nav'
  tools.before(top)
 }
 if(!top||top.firstElementChild)return
 const ui=await L.require('ui')
 const tree=await ui.menu.load()
 const admin=tree?.children?.admin
 if(!admin||admin.satisfied===false||top.firstElementChild)return
 function item(node,path){
  const li=document.createElement('li'),a=document.createElement('a')
  a.textContent=typeof window._==='function'?window._(node.title):node.title
  a.href=L.url(...path)
  li.append(a)
  return li
 }
 const tabs=document.getElementById('tabmenu')
 const path=L.env.dispatchpath
 if(tabs&&!tabs.firstElementChild&&path?.length>=3){
  let node=path.slice(0,3).reduce((n,k)=>n?.children?.[k],tree)
  for(let depth=3;node?.satisfied;depth++){
   const list=document.createElement('ul')
   list.className='tabs'
   list.dataset.tideBackup=''
   for(const child of ui.menu.getChildren(node)){
    const li=item(child,[...path.slice(0,depth),child.name])
    if(child.name===path[depth])li.className='active'
    list.append(li)
   }
   if(!list.childElementCount)break
   tabs.append(list)
   tabs.style.display=''
   node=node.children?.[path[depth]]
  }
 }
 const items=document.createDocumentFragment()
 for(const node of ui.menu.getChildren(admin)){
  const path=['admin',node.name],li=item(node,path)
  const children=ui.menu.getChildren(node)
  if(children.length){
   li.className='dropdown'
   const link=li.firstChild
   link.className='menu'
   link.href='#'
   link.addEventListener('click',e=>{e.preventDefault();link.focus()})
   const ul=document.createElement('ul')
   ul.className='dropdown-menu'
   for(const child of children)ul.append(item(child,[...path,child.name]))
   li.append(ul)
  }
  li.dataset.tideBackup=''
  items.append(li)
 }
 if(!items.childNodes.length)return
 top.append(items)
 top.style.display=''
 // A delayed Bootstrap renderer may populate the menu after our fallback.
 const watch=new MutationObserver(()=>{
  if(!top.querySelector(':scope > li:not([data-tide-backup])'))return
  watch.disconnect()
  top.querySelectorAll(':scope > [data-tide-backup]').forEach(li=>li.remove())
  if(tabs?.querySelector(':scope > ul:not([data-tide-backup])'))
   tabs.querySelectorAll(':scope > [data-tide-backup]').forEach(ul=>ul.remove())
 })
 watch.observe(top,{childList:true})
}
// Keep LuCI's configured terminal URL and authentication. No background probes.
function terminalLink(){
 const view=document.getElementById('view')
 if(!view||!/^admin-services-ttyd(-ttyd)?$/.test(document.body.dataset.page))return
 const watch=new MutationObserver(attach)
 const timer=setTimeout(stop,15000)
 function stop(){watch.disconnect();clearTimeout(timer)}
 function attach(){
  const frame=view.querySelector('iframe[src]')
  if(!frame)return
  stop()
  const url=new URL(frame.src,location.href)
  if(!/^https?:$/.test(url.protocol)||url.hostname!==location.hostname||url.username||url.password||url.search||url.hash)return
  const bar=document.createElement('div'),link=document.createElement('a')
  bar.className='tide-terminal'
  link.href=url.href
  link.target='_blank'
  link.rel='noopener noreferrer'
  link.textContent='单独打开终端 ↗'
  if(location.protocol==='https:'&&url.protocol==='http:'){
   bar.textContent='管理页使用 HTTPS，浏览器可能阻止嵌入 HTTP 终端。'
  }else bar.textContent='终端 · '+(url.port||(url.protocol==='https:'?'443':'80'))
  bar.append(link)
  frame.before(bar)
 }
 watch.observe(view,{childList:true,subtree:true})
 attach()
}
function ready(){
 terminalLink()
 L.require('poll').then(p=>{
  poll=p
  for(const type of ['poll-start','poll-stop'])document.addEventListener(type,()=>queueMicrotask(sync))
  sync()
 }).catch(()=>{})
 ensureMenu().catch(()=>{})
}
if(window.L?.loaded)ready()
else document.addEventListener('luci-loaded',ready,{once:true})
function sync(){
 ensurePoll()
 for(const b of bar.querySelectorAll(badges)){
  const poll=b.dataset.indicator==='poll-status'
  const active=b.dataset.style==='active'
  const num=b.textContent.match(/\d+/)?.[0]
  if(!poll)b.dataset.count=+num>99?'99+':num||'!'
  else if(b.getAttribute('aria-pressed')!==String(active)){
   b.setAttribute('aria-pressed',String(active))
   document.dispatchEvent(new CustomEvent('tide-refresh',{detail:active}))
  }
  b.title=poll?(active?'自动刷新中，点击暂停':'已暂停，点击恢复自动刷新'):'查看未保存的配置'+(num?'（'+num+' 项）':'')
  b.setAttribute('aria-label',b.title)
  b.setAttribute('role','button')
  b.tabIndex=0
 }
}
new MutationObserver(sync).observe(bar,{childList:true,subtree:true,characterData:true,attributeFilter:['data-style']})
sync()
bar.addEventListener('keydown',e=>{
 if(e.target.matches(badges)&&['Enter',' '].includes(e.key)){
  e.preventDefault()
  if(!e.repeat)e.target.click()
 }
})

let toastTimer
bar.addEventListener('click',e=>{
 const poll=e.target.closest('[data-indicator=poll-status]')
 if(!poll)return
 const note=document.getElementById('tide-poll-note')||document.createElement('div')
 note.id='tide-poll-note'
 note.setAttribute('role','status')
 document.body.append(note)
 clearTimeout(toastTimer)
 requestAnimationFrame(()=>{note.textContent=poll.dataset.style==='active'?'自动刷新已开启':'自动刷新已暂停'})
 toastTimer=setTimeout(()=>note.remove(),1500)
})

// Browser-only edits are separate from rpcd's staged changes. Follow the native
// widget lifetime: a successful form save/reset rebuilds fields, a failed one does not.
function trackEdits(view){
 let initial=new WeakMap()
 const dirty=new Set()
 const label=document.createElement('span')
 label.id='tide-unsaved'
 label.setAttribute('role','status')
 label.textContent='未保存'
 function warn(e){e.preventDefault();e.returnValue=true}
 const observer=new MutationObserver(records=>{
  for(const el of dirty)if(!view.contains(el))dirty.delete(el)
  if(document.body.dataset.page==='admin-system-crontab'&&records.some(r=>[...r.addedNodes].some(n=>n.matches?.('.alert-message.info')&&n.textContent.includes(_('Contents have been saved.')))))clear()
  else paint()
 })
 function clear(){initial=new WeakMap();dirty.clear();paint()}
 function paint(){
  if(!dirty.size){
   observer.disconnect()
   window.removeEventListener('beforeunload',warn)
   label.remove()
   return
  }
  const footer=view.querySelector('.cbi-page-actions')
  if(footer&&!label.isConnected){
   footer.prepend(label)
   window.addEventListener('beforeunload',warn)
   observer.observe(view,{childList:true,subtree:true})
   if(view.parentNode)observer.observe(view.parentNode,{childList:true})
  }
 }
 function value(el){
  if(el.matches('.cbi-input-password,[type=password]'))return !!el.value
  if(el.matches('input[type=checkbox],input[type=radio]'))return el.checked
  if(el.matches('.cbi-dynlist,.cbi-dropdown'))return JSON.stringify([...el.querySelectorAll('input[type=hidden]')].map(i=>i.value))
  if(el.matches('select[multiple]'))return JSON.stringify([...el.selectedOptions].map(i=>i.value))
  return el.value
 }
 function handle(e){
  if(e.target.closest('.cbi-page-actions,.cbi-section-actions,#tide-lan,#tide-quick,.cbi-button,#file-manager-container :is(#path-input,#file-table)')||!view.querySelector('.cbi-page-actions'))return
  const el=e.target.closest('.cbi-dynlist')||e.target.closest('.cbi-dropdown')||e.target.closest('input:not([type=hidden]),select,textarea')
  if(!el||el.disabled||el.readOnly)return
  if(['focusin','pointerdown','keydown','beforeinput'].includes(e.type)){
   if(!dirty.has(el))initial.set(el,value(el))
   return
  }
  if(!initial.has(el))initial.set(el,el.type==='checkbox'||el.type==='radio'?el.defaultChecked:el.defaultValue)
  if(initial.get(el)===value(el)&&!el.matches('.cbi-input-password,[type=password]'))dirty.delete(el)
  else dirty.add(el)
  paint()
 }
 for(const ev of ['focusin','pointerdown','keydown','beforeinput','input','change','cbi-dropdown-change','cbi-dynlist-change'])
  view.addEventListener(ev,handle,true)
 view.addEventListener('tide-saved',clear)
}
const view=document.getElementById('view')
if(view)trackEdits(view)
// Tiny Plus supplies its own apply handler inside the appearance form.
if(view&&document.body.dataset.page==='admin-system-argon-config'){
 function dockAppearance(){
  const row=view.querySelector('#cbi-argon [data-name="_save"]')
  const save=row?.querySelector('button.cbi-button-apply,input.cbi-button-apply')
  if(!save||row.classList.contains('tide-save-original'))return
  const bar=view.querySelector('.tide-look-actions')||document.createElement('div')
  bar.className='cbi-page-actions tide-look-actions'
  bar.innerHTML='<span class="look-note">登录外观</span><button type="button" class="cbi-button cbi-button-apply">保存并应用</button>'
  const apply=bar.querySelector('button')
  apply.disabled=save.disabled
  apply.onclick=()=>{if(!save.disabled)save.click()}
  row.classList.add('tide-save-original')
  view.append(bar)
 }
 new MutationObserver(dockAppearance).observe(view,{childList:true,subtree:true})
 dockAppearance()
}

// Load the review UI only when requested. Keep LuCI's native dialog as fallback.
const base=document.currentScript.src
let opening=false
bar.addEventListener('click',async e=>{
 if(!e.target.closest('[data-indicator=uci-changes]'))return
 if(!window.tideOpenChanges&&!window.L?.require)return
 e.stopPropagation()
 if(opening)return
 opening=true
 try{
  if(!window.tideOpenChanges){
   if(!window.tideStartReview)await new Promise((resolve,reject)=>{
    const script=document.createElement('script')
    const url=new URL('review.js',base)
    url.search=new URL(base).search
    script.src=url.href
    script.onload=resolve
    script.onerror=reject
    document.head.append(script)
   })
   await window.tideStartReview()
  }
  await window.tideOpenChanges()
 }catch{
  if(window.L?.require)(await L.require('ui')).changes.displayChanges()
 }finally{opening=false}
},true)
})()
