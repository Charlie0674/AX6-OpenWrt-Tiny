/* Keep LuCI's text nodes and poll handler intact. Only enhance the header. */
(() => {
'use strict'
const bar=document.getElementById('indicators')
if(!bar)return
const badges='[data-indicator=poll-status],[data-indicator=uci-changes]'
function sync(){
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
    script.src=new URL('review.js',base)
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
