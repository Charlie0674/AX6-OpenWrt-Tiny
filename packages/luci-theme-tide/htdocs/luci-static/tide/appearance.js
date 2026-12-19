/* Set the browser preference before the first paint. This script never calls LuCI. */
(() => {
 'use strict'
 const key='tide.appearance'
 const system=window.matchMedia('(prefers-color-scheme: dark)')
 const html=document.documentElement
 let preference=null,button
 try{preference=localStorage.getItem(key)}catch{}
 function render(){
  const mode=preference||html.dataset.mode
  const dark=mode==='dark'||(mode!=='light'&&system.matches)
  html.dataset.darkmode=String(dark)
  if(button){
   button.title=dark?'切换到浅色模式':'切换到深色模式'
   button.setAttribute('aria-label',button.title)
  }
 }
 render()
 system.addEventListener('change',render)
 window.addEventListener('storage',e=>{
  if(e.key===key||e.key===null){preference=e.newValue;render()}
 })
 document.addEventListener('DOMContentLoaded',()=>{
  button=document.getElementById('tide-mode')
  if(!button)return
  button.innerHTML=`<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path class="moon" d="M20.9 13.4A9 9 0 1 1 10.6 3.1a7.5 7.5 0 0 0 10.3 10.3Z"/>
    <g class="sun"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5"/></g>
   </svg>`
  render()
  button.hidden=false
  button.addEventListener('click',()=>{
   preference=html.dataset.darkmode==='true'?'light':'dark'
   render()
   try{localStorage.setItem(key,preference)}catch{}
  })
 },{once:true})
})()
