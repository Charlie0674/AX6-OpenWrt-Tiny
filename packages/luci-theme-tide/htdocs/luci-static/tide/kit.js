/* Tide Kit: stage only settings the existing session is permitted to change. */
(() => {
'use strict'
const allowed=['original','game','balance','sleep']
const bands=['2g','5g']
const title={game:'高性能游戏',balance:'均衡',sleep:'睡眠',original:'原有配置'}
const style={game:'M13 2L4 14h7l-1 8 10-13h-8z',balance:'M2 8Q12-1 22 8M5 12q7-6 14 0m-11 4q4-4 8 0m-4 4h.1',sleep:'M21 14A9 9 0 0 1 10 3a9.1 9.1 0 1 0 11 11z'}
const icon=k=>`<svg width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${style[k]}"/></svg>`
const caps=['0','2048','4096','8192']
function desired(row,preset,auto){
 const cap=({game:Infinity,balance:18,sleep:8})[preset]
 const values=row.levels.filter(p=>p<=Math.min(cap,row.basePower===''?Infinity:+row.basePower))
 const power=preset==='original'?row.basePower:String(Math.max(...values))
 if(power==='-Infinity')throw Error('驱动没有可用的低功率档位。')
 return {txpower:power,channel:auto?'auto':row.baseChannel}
}
window.tideWireless=function(panel,state,apply){
 let preset=state.preset,auto=state.auto
 panel.hidden=false
 function render(){
  let valid=true
  panel.innerHTML=`<div class="q-head"><h2>无线模式</h2><small>${state.demo?'演示 · ':''}${title[state.preset]}</small></div>
   <div class="modes">${['game','balance','sleep'].map((key,i)=>`<button type="button" data-preset="${key}" aria-pressed="${preset===key}">${icon(key)}<span><strong>${title[key]}</strong><small>${['优先覆盖','日常使用','降低功率'][i]}</small></span></button>`).join('')}</div>
   <div class="q-checks">${state.rows.map(r=>{
    let value
    try{value=desired(r,preset,auto)}catch{valid=false}
    return `<div><span>${r.band==='5g'?'5':'2.4'} GHz · 当前信道 ${+r.channel||'—'}</span>
      <strong>${!value?'不支持此档':!value.txpower?'驱动默认':value.txpower+' dBm'}</strong></div>`
   }).join('')}</div>
   <label class="t-switch"><input type="checkbox" ${auto?'checked':''}><i></i>自动选信道</label>
   <div class="q-foot"><span role="status">应用时无线可能短暂断开</span><div><button type="button" data-restore>恢复原设置</button> <button type="button" class="primary" data-apply ${valid?'':'disabled'}>应用</button></div></div>`
 }
 panel.onclick=async event=>{
  const b=event.target.closest('button')
  if(!b)return
  if(b.hasAttribute('data-restore')){preset='original';auto=false;render()}
  else if(b.dataset.preset){preset=b.dataset.preset;render()}
  else if(b.hasAttribute('data-apply')){
   panel.inert=true
   try{await apply(preset,auto);panel.querySelector('[role=status]').textContent=state.demo?'演示已更新':'请在 LuCI 核对并应用'}
   catch(e){panel.querySelector('[role=status]').textContent=e.message}
   finally{panel.inert=false}
  }
 }
 panel.onchange=e=>{if(e.target.type==='checkbox'){auto=e.target.checked;render()}}
 render()
}
window.tideSubscription=async function(root,kit){
 const api=kit||await window.tideKit
 if(!root?.isConnected)return
 if(!api){root.textContent='自动订阅需要 tide-kit';return}
 let s
 try{s=await api.status()}catch{root.textContent='未安装 tide-kit 或无读取权限';return}
 const note=({ok:'已更新',stale:'更新失败，沿用旧规则',seed:'基础规则',off:'已关闭'})[s.result]||'等待更新'
 root.innerHTML=`<div class="q-add"><strong>AdAway</strong><small>${note} · ${Number(s.count)||0} 条</small>
 <select aria-label="每日订阅上限">${caps.map((v,i)=>`<option value="${v}" ${s.cap===v?'selected':''}>${['关闭','轻量 · 2,048','标准 · 4,096','扩展 · 8,192'][i]}</option>`).join('')}</select><button type="button">应用</button></div>
 <small role="status">每天 04:17 自动更新</small>`
 root.querySelector('button').onclick=async e=>{
  const b=e.currentTarget;b.disabled=true
  try{await api.filter(root.querySelector('select').value)
   root.querySelector('[role=status]').textContent=kit?'演示已更新':'请在 LuCI 核对更改'}
  catch(err){root.querySelector('[role=status]').textContent=err.message}
  finally{b.disabled=false}
 }
}
window.tideKitAPI=(rpc,ui,fs)=>{
 const call=(object,method,...params)=>rpc.declare({object,method,params,reject:true})
 const get=call('uci','get','config','type'),changes=call('uci','changes')
 const set=call('uci','set','config','section','values'),del=call('uci','delete','config','section','options')
 const powers=call('iwinfo','txpowerlist','device'),radios=call('luci-rpc','getWirelessDevices')
 const settings=async()=>{
  const s=(await get('tidekit','tidekit')).values.settings
  if(!s||!caps.includes(s.filter)||!allowed.includes(s.preset))throw Error('需要 tide-kit')
  return s
 }
 let busy=false
 async function stage(make){
  if(busy)throw Error('正在核对设置。')
  busy=true
  let started=false
  try{
   const edits=await make()
   const pending=(await changes()).changes
   if(!pending||Object.values(pending).some(v=>v.length))throw Error('请先处理待应用的更改。')
   if(!edits.length)throw Error('当前已是该设置。')
   started=true
   for(const fn of edits)await fn()
   const result=(await changes()).changes
   if(!result||!Object.values(result).some(v=>v.length))throw Error()
   ui.changes.renderChangeIndicator(result)
   ui.changes.displayChanges()
  }catch(e){
   if(!started)throw e
   const pending=await changes().catch(()=>null)
   if(pending?.changes)ui.changes.renderChangeIndicator(pending.changes)
   throw Error('未能确认全部设置，请检查并撤销不完整的更改。')
  }finally{busy=false}
 }
 async function wireless(){
  const [s,config,live]=await Promise.all([settings(),get('wireless','wifi-device'),radios()])
  const baseline=s.original?JSON.parse(s.original):{}
  const rows=[]
  for(const band of bands){
   const matches=Object.entries(config.values).filter(([,r])=>r.band===band&&r.disabled!=='1')
   if(matches.length!==1)throw Error('需要可识别的双频无线配置。')
   const [id,r]=matches[0],dev=live[id]
   if(!/^radio\d+$/.test(id)||r.type!=='mac80211'||!dev?.interfaces?.length||
    dev.interfaces.some(w=>!(['ap','ap-wds'].includes(w.config?.mode)||w.iwinfo?.mode==='Master')))
    throw Error('仅支持独立 AP，已保留现有无线设置。')
   const info=dev.interfaces.find(w=>w.iwinfo)?.iwinfo
   const levels=(await powers(id)).results.map(p=>+p.dbm).filter(n=>Number.isInteger(n)&&n>=0&&n<=40)
   if(!levels.length)throw Error('驱动未提供功率列表。')
   const current={txpower:r.txpower??'',channel:r.channel??''}
   if(s.original&&!baseline[id])throw Error('无线接口已变化。')
   const base=baseline[id]||current
   if(!/^\d{0,2}$/.test(base.txpower)||!/^(auto|\d{0,3})$/.test(base.channel))throw Error('请在无线设置核对功率或信道。')
   const row={id,band,levels,basePower:base.txpower,baseChannel:base.channel,current,channel:info?.channel}
   if(s.original&&JSON.stringify(desired(row,s.preset,s.optimize==='1'))!==JSON.stringify(current))
    throw Error('无线参数已手动修改，已停止覆盖。')
   rows.push(row)
  }
  return {rows,preset:s.preset,auto:s.optimize==='1'}
 }
 return {
  wireless,
  apply:(previous,preset,auto)=>stage(async()=>{
   const now=await wireless()
   const signature=q=>JSON.stringify([q.preset,q.auto,q.rows.map(({channel,...r})=>r)])
   if(!allowed.includes(preset)||signature(now)!==signature(previous))throw Error('无线设置已变化，请刷新。')
   const edits=[],base={}
   for(const r of now.rows){
    const next=desired(r,preset,auto)
    base[r.id]={txpower:r.basePower,channel:r.baseChannel}
    for(const k of ['txpower','channel'])if(next[k]!==r.current[k]){
     edits.push(()=>next[k]?set('wireless',r.id,{[k]:next[k]}):del('wireless',r.id,[k]))
    }
   }
   if(preset!==now.preset||auto!==now.auto){
    edits.push(()=>set('tidekit','settings',{preset,optimize:auto?'1':'0',original:JSON.stringify(base)}))
    if(preset==='original'&&!auto)edits.push(()=>del('tidekit','settings',['original']))
   }
   return edits
  }),
  async status(){
   const {filter:cap}=await settings()
   const [result,count]=(await fs.trimmed('/var/run/tide-filter.status').catch(()=>'' )).split(/\s+/)
   return {result,count,cap}
  },
  filter:cap=>stage(async()=>{
   if(!caps.includes(cap))throw Error('未知订阅档位。')
   return (await settings()).filter===cap?[]:[()=>set('tidekit','settings',{filter:cap})]
  })
 }
}
const slot=document.querySelector('#tide-quick')
if(!slot)return
async function start(){
 const api=window.tideKitAPI(...await Promise.all(['rpc','ui','fs'].map(k=>L.require(k))))
 if(slot.dataset.type==='wifi'&&L.hasViewPermission()!==false){
  const state=await api.wireless()
  window.tideWireless(slot,state,(p,a)=>api.apply(state,p,a))
 }
 return api
}
window.tideKit=(window.L?.loaded?Promise.resolve():new Promise(ok=>document.addEventListener('luci-loaded',ok,{once:true}))).then(start).catch(()=>null)
})()
