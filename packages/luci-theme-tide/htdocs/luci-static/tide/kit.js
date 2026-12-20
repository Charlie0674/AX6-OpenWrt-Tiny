/* Tide Kit: stage only settings the existing session is permitted to change. */
(() => {
'use strict'
const allowed=['original','game','balance','sleep']
const places={CN:'中国大陆',AU:'澳大利亚',US:'美国',HK:'香港'}
const pool=band=>band==='5g'?[36,40,44,48,149,153,157,161]:[1,6,11]
const bands=['2g','5g']
const title={game:'高性能游戏',balance:'均衡',sleep:'睡眠',original:'原有配置'}
const style={game:'M13 2L4 14h7l-1 8 10-13h-8z',balance:'M2 8Q12-1 22 8M5 12q7-6 14 0m-11 4q4-4 8 0m-4 4h.1',sleep:'M21 14A9 9 0 0 1 10 3a9.1 9.1 0 1 0 11 11z'}
const icon=k=>`<svg width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${style[k]}"/></svg>`
const caps=['0','2048','4096','8192']
function desired(row,preset,auto,wide){
 const use160=wide&&preset==='game'&&row.band==='5g'
 const cap=({game:Infinity,balance:18,sleep:8})[preset]
 const values=row.levels.filter(p=>p<=Math.min(cap,row.basePower===''?Infinity:+row.basePower))
 const power=preset==='original'||use160&&row.basePower===''?row.basePower:String(Math.max(...values))
 if(power==='-Infinity')throw Error('驱动没有可用的低功率档位。')
 return {txpower:power,channel:use160?'36':auto?'auto':row.baseChannel,htmode:use160?'HE160':row.baseWidth}
}
window.tideWireless=function(panel,state,apply,api){
 let preset=state.preset,auto=state.auto,wide=!!state.wide,data,notice='',regions
 const five=state.rows[1]
 let selected,scheduled,plan,country='',valid=true,saving=false
 const bar=document.createElement('div')
 bar.className='cbi-page-actions'
 bar.id='tide-wire-actions'
 bar.innerHTML='<span class="wire-note" role="status"></span><button type="button" class="cbi-button cbi-button-apply" data-apply>保存并应用</button><button type="button" class="cbi-button cbi-button-reset">重置</button>'
 const note=text=>bar.firstChild.textContent=text
 const keep=document.createElement('button')
 keep.type='button';keep.className='cbi-button cbi-button-apply'
 keep.textContent='信号正常，保留'
 keep.onclick=()=>{note.accepted=true;keep.disabled=true}
 note.check=ready=>{
  if(ready){
   if(!keep.isConnected)bar.append(keep)
   bar.inert=false
   for(const b of bar.querySelectorAll('button'))if(b!==keep)b.hidden=true
  }else{
   note.accepted=false;keep.disabled=false;keep.remove()
   for(const b of bar.querySelectorAll('button'))b.hidden=false
   bar.inert=saving
  }
 }
 const modeDirty=()=>preset!==state.preset||auto!==state.auto||wide!==!!state.wide
 const dirty=()=>country||modeDirty()||selected!==undefined||scheduled!==undefined
 function warn(e){if(panel.isConnected&&dirty()&&!state.demo){e.preventDefault();e.returnValue=true}}
 function paint(){
  window.removeEventListener('beforeunload',warn)
  if(!dirty()){bar.remove();return}
  window.addEventListener('beforeunload',warn)
  if(!bar.isConnected)panel.after(bar)
  note(country?'未保存 · '+country+' · 信道 '+plan.map(t=>t.channel).join(' / '):'未保存 · 无线设置')
  bar.querySelector('[data-apply]').disabled=!valid
 }
 function reset(){
  preset=state.preset;auto=state.auto;wide=!!state.wide;country='';plan=null;scheduled=selected=undefined;notice=''
  render()
 }
 bar.lastChild.onclick=reset
 bar.querySelector('[data-apply]').onclick=async()=>{
  if(saving||!valid)return
  if(document.getElementById('tide-unsaved')&&!state.demo){note('下方还有未保存项，请先重置本栏。');return}
  const radioChange=!!country||modeDirty()
  saving=bar.inert=panel.inert=true
  const view=document.getElementById('view')
  if(!state.demo)view.inert=true
  try{
   note('正在保存…')
   if(country)await api.region(state,country,note,plan)
   else if(modeDirty())await apply(preset,auto,wide,note)
   if(scheduled!==undefined){data=await api.radio(scheduled?'on':'off');scheduled=undefined}
   if(selected!==undefined){data=await api.radio(selected?'game':'reset',selected);selected=undefined}
   window.removeEventListener('beforeunload',warn)
   if(radioChange){
    if(!state.demo){note('已应用');location.reload();return}
    bar.remove()
    window.tideWireless(panel,state,apply,api)
    return
   }
   reset()
  }catch(e){note(e.message||'未能确认更改，请刷新核对。')}
  finally{saving=panel.inert=false;note.check(false);if(!state.demo)view.inert=false}
 }
 const code=r=>/^[A-Z]{2}$/.test(r.region)?r.region:'00'
 const region = [...new Set(state.rows.map(code))].join(' / ')
 const results={busy:'有设备连接',fixed:'手动信道',width:'保留频宽',quiet:'无需扫描',restricted:'无可用信道',scan:'未取得扫描结果',keep:'保留原信道',unchanged:'未确认切换',error:'无法检查'}
 function tools(){
  const box=panel.querySelector('.air')
  if(!box)return
  box.innerHTML=''
  if(data){
   box.innerHTML=`<div><label class="t-switch"><input type="checkbox" data-schedule ${(scheduled??data.enabled)?'checked':''}><i></i>定时优化</label><small>每 6 小时 · 无设备时选信道</small><button type="button" data-air="now">立即优化</button></div>
    <small class="checked"></small><div><b>游戏优先</b><small>仅本次 Wi-Fi 连接</small><select aria-label="优先设备" data-client></select></div>`
   const list=box.querySelector('select')
   list.add(new Option(data.selected||data.clients?.length?'关闭':'暂无可用设备',''))
   for(const mac of data.selected?[data.selected]:data.clients||[])list.add(new Option(data.names?.[mac]||mac,mac))
   list.disabled=list.length===1
   list.value=selected??data.selected??''
   if(data.last){
    const last=box.querySelector('.checked')
    last.textContent='上次检查 '+new Date(data.last.at*1000).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})
    for(const [band,value] of Object.entries(data.last.bands).sort()){
     const label=document.createElement('span')
     label.textContent=band+' GHz '+(results[value]||value)
     last.append(label)
    }
    if(!last.children.length)last.append(' · 无可用接入点')
   }
  }
  if(notice){const msg=document.createElement('small');msg.setAttribute('role','status');msg.textContent=notice;box.append(msg)}
 }
 async function run(action){
  if(!api)return
  if(action==='now'&&dirty()){note('请先应用或重置更改。');return}
  const box=panel.querySelector('.air')
  if(!state.demo&&(action==='on'||action==='now')&&!state.rows.some(r=>r.current.channel==='auto')){
   notice='请先启用自动选信道并应用。';tools();return
  }
  if(action!=='status'&&document.getElementById('tide-unsaved')){notice='请先保存或重置下方表单。';tools();return}
  if(action!=='status'){panel.inert=true;if(action==='now')box.querySelector('[data-air=now]').textContent='检查中…'}
  try{
   data=await api.radio(action)
   notice=''
  }catch(e){notice=action==='status'?'优化助手不可用':e.message}
  finally{if(action!=='status')panel.inert=false;tools()}
 }
 panel.hidden=false
 function render(){
  valid=true
  panel.innerHTML=`<div class="q-head"><h2>信号模式</h2><small>${state.demo?'演示 · ':'当前 · '}${title[state.preset]}</small></div>
   <div class="modes">${['game','balance','sleep'].map((key,i)=>`<button type="button" data-preset="${key}" aria-pressed="${preset===key}">${icon(key)}<span><strong>${title[key]}</strong><small>${['优先覆盖','日常使用','降低功率'][i]}</small></span></button>`).join('')}</div>
   <div class="q-checks">${state.rows.map(r=>{
    let value
    try{value=desired(r,preset,auto,wide)}catch{valid=false}
    const width=value?.htmode?.match(/\d+/)?.[0],before=r.current?.htmode?.match(/\d+/)?.[0]
    return `<div><span>${r.band==='5g'?'5':'2.4'} GHz · 信道 ${+r.channel||'—'}${width?'<small>'+(before&&before!==width?before+' → ':'')+width+' MHz</small>':''}</span>
      <strong>${value&&r.current?.txpower&&r.current.txpower!==value.txpower?+r.current.txpower+' → ':''}${!value?'不支持此档':!value.txpower?'驱动默认':value.txpower+' dBm'}</strong><small>可选 ${Math.min(...r.levels)}–${Math.max(...r.levels)} dBm</small></div>`
   }).join('')}</div>
   <div class="signal-line"><label class="t-switch"><input type="checkbox" data-auto ${auto?'checked':''}><i></i>${wide?'2.4 GHz ':''}自动选信道</label>
    ${preset==='game'?`<label class="t-switch"><input type="checkbox" data-wide ${wide?'checked':''} ${!five.canWide&&!wide?'disabled':''}><i></i>5 GHz · 160 MHz</label>`:''}
    <button type="button" data-region>地区 · ${region}</button></div>
   ${preset==='game'&&(wide||!five.canWide)?'<p>'+(wide?'信道 36 · DFS 雷达检测期间 5 GHz 暂不可用':region.includes('00')?'选择实际使用地区后重新检查 160 MHz':'当前信道或驱动未开放 160 MHz')+'</p>':''}
   <div class="region" hidden><div role="group" aria-label="室内使用地区"></div><small role="status"></small></div>
   <div class="signal-restore"><button type="button" data-restore>恢复原设置</button><small role="status"></small></div>
   <div class="air"></div>`
  tools();paint()
 }
 panel.onclick=async event=>{
  const b=event.target.closest('button')
  if(!b)return
  if(b.dataset.air)return run(b.dataset.air)
  if(b.dataset.place){
   const box=b.closest('.region'),message=box.querySelector('small')
   if(modeDirty()||selected!==undefined||scheduled!==undefined){note('请先应用当前更改。');return}
   panel.inert=true
   country='';plan=null;paint()
   try{
    message.textContent='正在核对信道…'
    if(b.dataset.place===region){message.textContent='';return}
    plan=await api.plan(state,b.dataset.place)
    country=b.dataset.place
    message.replaceChildren(...plan.map(t=>{
     const line=document.createElement('span')
     line.textContent=(t.band==='5g'?'5':'2.4')+' GHz · '+(t.from===t.channel?'信道 '+t.channel:(t.from||'auto')+' → '+t.channel)+' · '+t.width+' MHz'
     return line
    }))
    paint()
   }catch(e){message.textContent=e.message}
   finally{
    for(const choice of box.querySelectorAll('button'))choice.setAttribute('aria-pressed',choice.dataset.place===(country||region))
    panel.inert=false
   }
   return
  }
  if(b.hasAttribute('data-region')){
   const box=panel.querySelector('.region'),list=box.querySelector('[role=group]')
   panel.inert=true
   try{
    if(modeDirty()||scheduled!==undefined||selected!==undefined)throw Error('请先应用或重置当前更改。')
    regions??=await api.regions(state)
    if(!regions.length)throw Error('请在原生无线设置中选择地区。')
    if(!list.children.length)for(const [code,label] of Object.entries(places)){
     const choice=document.createElement('button')
     choice.type='button';choice.textContent=code+' · '+label;choice.dataset.place=code
     choice.disabled=!regions.some(r=>r.iso3166===code)
     choice.setAttribute('aria-pressed',code===region)
     list.append(choice)
    }
    box.hidden=!box.hidden
   }catch(e){panel.querySelector('.signal-restore small').textContent=e.message}
   finally{panel.inert=false}
   return
  }
  if(country){note('请先应用或重置地区。');return}
  if(b.hasAttribute('data-restore')){preset='original';auto=false;wide=false;render()}
  else if(b.dataset.preset){preset=b.dataset.preset;if(preset!=='game')wide=false;render()}
 }
 panel.onchange=e=>{
  const t=e.target
  if(country){t.type==='checkbox'?t.checked=!t.checked:tools();note('请先应用或重置地区。');return}
  if(t.hasAttribute('data-client')){
   selected=t.value===(data.selected||'')?undefined:t.value
   paint();return
  }
  if(t.hasAttribute('data-schedule')){
   if(t.checked&&!auto&&!state.demo&&!state.rows.some(r=>r.current.channel==='auto')){
    t.checked=false;notice='请先启用自动选信道。';tools();return
   }
   scheduled=t.checked===data.enabled?undefined:t.checked
   paint();return
  }
  if(t.hasAttribute('data-auto'))auto=t.checked
  else if(t.hasAttribute('data-wide'))wide=t.checked
  else return
  render()
 }
 render()
 run('status')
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
 let hints
 const countries=call('iwinfo','countrylist','device'),freqs=call('iwinfo','freqlist','device')
 const powers=call('iwinfo','txpowerlist','device'),radios=call('luci-rpc','getWirelessDevices')
 const storage='tide.radio.v1'
 const settings=async(optional=false)=>{
  const data=await get('tidekit','tidekit').catch(e=>{if(!optional)throw e})
  const s=data?.values?.settings
  if(optional&&!s)return null
  if(!s||!caps.includes(s.filter)||!allowed.includes(s.preset))throw Error('需要 tide-kit')
  return s
 }
 let busy=false
 const verify=async()=>JSON.parse((await fs.exec('/usr/libexec/tide-radio',['verify'])).stdout)
 async function guarded(targets,note){
  const request=await L.require('request')
  const post=(method,query)=>request.request(L.url('admin/uci',method),{method:'post',timeout:5000,query})
  const until=Date.now()+(L.env.apply_rollback||90)*1000
  const reply=await post('apply_rollback',{sid:L.env.sessionid,token:L.env.token})
  const token=reply.status===200&&reply.json()?.token
  if(!token)throw Error('应用失败，请检查待应用清单。')
  let good=0
  while(Date.now()<until-4500){
   const seconds=Math.ceil((until-Date.now())/1000)
   note(good>=2?'确认双频可用 · '+seconds+' 秒后回滚':'正在验证双频信号 · '+seconds+' 秒')
   await new Promise(ok=>setTimeout(ok,good?1500:2500))
   const live=await verify().catch(()=>null)
   const ready=targets.every(t=>{
    const a=live?.[t.id]
    return a?.channel&&a.power>0&&(!t.safe||a.safe?.includes(a.channel)&&(!t.pool||t.pool.includes(String(a.channel))))&&(!t.country||a.country===t.country)&&(!t.htmode||a.mode===t.htmode)&&
     (!t.width||a.width===t.width)&&(!+t.channel||a.channel===+t.channel)
   })
   good=ready?good+1:0
   note.check?.(good>=2)
   if(good<2||!note.accepted||Date.now()>=until-2500)continue
   const confirmed=await post('confirm',{token})
   if(![200,204].includes(confirmed.status))break
   ui.changes.renderChangeIndicator({})
   return
  }
  throw Error('未确认双频恢复，等待 LuCI 自动回滚。')
 }
 async function stage(make,note){
  if(busy)throw Error('正在核对设置。')
  if(!ui?.changes?.renderChangeIndicator||!ui.changes.displayChanges)throw Error('无法打开待应用清单。')
  busy=true
  let started=false
  try{
   const edits=await make()
   const pending=(await changes()).changes
   if(!pending||Object.values(pending).some(v=>v.length))throw Error('请先处理待应用的更改。')
   if(!edits.length)throw Error('当前已是该设置。')
   if(note){
    if(edits.targets.some(t=>t.needsACS)&&!L.hasSystemFeature('hostapd','acs'))throw Error('无法确认自动选信道支持。')
    const before=await verify().catch(()=>null)
    if(!edits.targets.every(t=>before?.[t.id]?.channel&&before[t.id].power>0))throw Error('请先确认当前双频均已开启。')
    if(edits.targets.some(t=>t.safe&&(t.pool?t.pool.some(c=>!before[t.id].safe?.includes(+c)):!before[t.id].safe?.includes(+t.channel))))throw Error('候选信道已变化，请重新选择。')
    if(edits.targets.some(t=>t.width===160&&(!before[t.id].can160||before[t.id].country!==t.country)))throw Error('当前地区或信道无法启用 160 MHz。')
   }
   edits.remember?.()
   started=true
   for(const fn of edits)await fn()
   const result=(await changes()).changes
   if(!result||!Object.values(result).some(v=>v.length))throw Error()
   if(note){
    if(Object.keys(result).some(k=>result[k].length&&!['wireless','tidekit'].includes(k))||
     result.wireless?.some(row=>!edits.targets.some(t=>t.id===row[1])||!['channel','country','htmode','txpower','channels','acs_exclude_dfs'].includes(row[2]))||
     result.tidekit?.some(row=>row[1]!=='settings'||!['preset','optimize','original'].includes(row[2])))throw Error()
    started=false
    await guarded(edits.targets,note)
    if(edits.clearLocal)try{localStorage.removeItem(storage)}catch{}
    return
   }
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
  const [kit,config,live]=await Promise.all([settings(true),get('wireless','wifi-device'),radios()])
  const key=JSON.stringify(Object.keys(config.values).sort().map(id=>{
   const r=config.values[id]
   return {id,band:r.band,path:r.path,disabled:r.disabled,txpower:r.txpower??'',channel:r.channel??''}
  }))
  const rowsMatch=(values,widths)=>Object.entries(widths).every(([id,w])=>(values[id]?.htmode||'')===w)
  let s=kit
  if(!kit){
   try{s=JSON.parse(localStorage.getItem(storage))?.find(item=>item.key===key&&(!item.widths||rowsMatch(config.values,item.widths)))}catch{}
   if(!s||!allowed.includes(s.preset))s={preset:'original',optimize:'0'}
  }
  const baseline=s.original?JSON.parse(s.original):{}
  const rows=[]
  let wide=false
  for(const band of bands){
   const matches=Object.entries(config.values).filter(([,r])=>r.band===band&&r.disabled!=='1')
   if(matches.length!==1)throw Error('需要可识别的双频无线配置。')
   const [id,r]=matches[0],dev=live[id]
   if(!/^radio\d+$/.test(id)||r.type!=='mac80211'||!dev?.interfaces?.length||
    dev.interfaces.some(w=>!(['ap','ap-wds'].includes(w.config?.mode)||w.iwinfo?.mode==='Master')))
    throw Error('仅支持独立 AP，已保留现有无线设置。')
   const info=dev.interfaces.find(w=>w.iwinfo)?.iwinfo||dev.iwinfo
   const levels=((await powers(id).catch(()=>null))?.results||[]).map(p=>/^\d{1,2}$/.test(p.dbm)?+p.dbm:NaN).filter(n=>n<=40)
   if(!levels.length)throw Error('驱动未提供功率列表。')
   const current={txpower:r.txpower??'',channel:r.channel??'',htmode:r.htmode||''}
   const country=r.country||'',region=info?.country||dev.iwinfo?.country||country||'00'
   const managed=baseline[id]?.managed
   const owns=!!managed&&Array.isArray(r.channels)&&JSON.stringify(managed)===JSON.stringify(r.channels)&&
    (band!=='5g'||r.acs_exclude_dfs==='1')
   const customChannels=!!(r.channels?.length&&!owns||r.scan_list?.length||r.chanlist?.length||r.channel_list?.length)
   const canTry=band==='5g'&&Object.hasOwn(places,country)&&(info?.country||dev.iwinfo?.country)===country&&country===region&&region!=='00'&&/^HE(20|40|80|160)$/.test(current.htmode)&&
    !customChannels&&dev.iwinfo?.htmodes?.includes('HE160')
   const frequencies=canTry?(await freqs(id).catch(()=>null))?.results:[]
   const canWide=!!canTry&&[36,40,44,48,52,56,60,64].every(c=>frequencies?.some(f=>
    +f.channel===c&&+f.band===5&&!f.disabled&&Array.isArray(f.flags)&&(!f.restricted||f.flags.includes('radar'))&&
    !f.flags.some(v=>/^(disabled|no_ir|no_he|no_(20|80|160)mhz)$/i.test(v))))
   if(s.original&&!baseline[id])throw Error('无线接口已变化。')
   const base=baseline[id]||current
   if(!/^\d{0,2}$/.test(base.txpower)||!/^(auto|\d{0,3})$/.test(base.channel))throw Error('请在无线设置核对功率或信道。')
   const baseWidth=base.htmode??current.htmode
   if(!/^[A-Z0-9+-]{0,10}$/.test(baseWidth))throw Error('请核对原频宽。')
   const row={id,band,levels,region,country,customChannels,managed:owns?managed:null,dfs:owns?baseline[id].dfs:r.acs_exclude_dfs,canWide,baseWidth,basePower:base.txpower,baseChannel:base.channel,current,channel:info?.channel}
   if(band==='5g')wide=!!base.wide
   if(s.original&&JSON.stringify(desired(row,s.preset,s.optimize==='1',wide))!==JSON.stringify(current))
    throw Error('无线参数已手动修改，已停止覆盖。')
   rows.push(row)
  }
  return {rows,wide,preset:s.preset,auto:s.optimize==='1',key,local:!kit}
 }
 const thisAPI={
  wireless,
  async regions(state){
   const lists=await Promise.all(state.rows.map(r=>countries(r.id)))
   return Object.keys(places).filter(code=>lists.every(l=>l.results.some(c=>c.iso3166===code))).map(iso3166=>({iso3166}))
  },
  async plan(state,code){
   if(!Object.hasOwn(places,code)||!(await thisAPI.regions(state)).some(c=>c.iso3166===code))throw Error('当前设备不支持该地区。')
   if(state.rows.some(r=>r.managed))throw Error('请先关闭自动选信道。')
   if(state.rows.some(r=>r.customChannels))throw Error('请先核对原生信道限制。')
   const live=await verify().catch(()=>null)
   return state.rows.map(r=>{
    const a=live?.[r.id],from=r.current.channel,htmode=r.current.htmode
    const width=Number(htmode.match(/\d+/)?.[0])
    if(!a?.channel||!(a.power>0)||a.mode!==htmode)throw Error('未确认双频运行状态，请先恢复无线。')
    if(width===160)throw Error('请先退出 160 MHz。')
    const allowed=pool(r.band)
    const safe=allowed.filter(c=>a.safe?.includes(c))
    const channel=[+from,a.channel,...safe].find(c=>safe.includes(c))
    if(!channel||![20,40,80].includes(width))throw Error('没有可验证的非 DFS 信道，已保留原设置。')
    return {id:r.id,band:r.band,country:code,from,channel:String(channel),htmode,width,safe:true}
   })
  },
  region:(previous,code,note,preview)=>stage(async()=>{
   const now=await wireless()
   if(now.key!==previous.key||now.rows.some((r,i)=>r.country!==previous.rows[i].country))throw Error('请重新核对地区。')
   const edits=[]
   edits.targets=await thisAPI.plan(now,code)
   if(!note||JSON.stringify(preview)!==JSON.stringify(edits.targets))throw Error('信道已变化，请重新选择地区。')
   edits.targets.forEach((t,i)=>{
    const values={}
    if(now.rows[i].country!==code)values.country=code
    if(t.from!==t.channel)values.channel=t.channel
    if(Object.keys(values).length)edits.push(()=>set('wireless',t.id,values))
   })
   if(edits.targets.some(t=>t.from!==t.channel)){
    if(now.local)edits.clearLocal=true
    else edits.push(()=>set('tidekit','settings',{preset:'original',optimize:'0'}),()=>del('tidekit','settings',['original']))
   }
   return edits
  },note),
  async radio(action,mac){
   if(action!=='status'){
    const pending=(await changes()).changes
    if(!pending||Object.values(pending).some(c=>c.length))throw Error('请先处理待应用的更改。')
   }
   const res=await fs.exec('/usr/libexec/tide-radio',mac?[action,mac]:[action])
   const data=JSON.parse(res.stdout)
   if(data.error)throw Error(({weight:'驱动未确认权重，请刷新核对。',locked:'正在检查，请稍后重试。',cron:'定时任务不可用。'})[data.error]||'无线驱动不可用。')
   if(data.clients?.length||data.selected){
    hints??=await call('luci-rpc','getHostHints')().catch(()=>({}))
    data.names=Object.fromEntries(Object.entries(hints).map(([m,h])=>[m.toUpperCase(),h.name&&h.name+' · '+m.slice(-5)]))
   }
   return data
  },
  apply:(previous,preset,auto,wide=false,note)=>stage(async()=>{
   if(wide&&preset!=='game')throw Error('请先选择游戏模式。')
   const now=await wireless()
   const signature=q=>JSON.stringify([q.key,q.local,q.preset,q.auto,q.rows.map(({channel,...r})=>r)])
   if(!allowed.includes(preset)||signature(now)!==signature(previous))throw Error('无线设置已变化，请刷新。')
   if(wide&&!now.rows[1].canWide)throw Error('当前地区或驱动不支持 160 MHz。')
   const edits=[],base={}
   const limits=auto&&note?await verify().catch(()=>null):null
   edits.targets=[]
   for(const r of now.rows){
    const next=desired(r,preset,auto,wide)
    if(r.customChannels&&next.channel!==r.current.channel)throw Error('请先核对原生信道限制。')
    edits.targets.push({id:r.id,country:r.country,...next,needsACS:next.channel==='auto'&&r.current.channel!=='auto',width:next.htmode!==r.current.htmode||wide&&r.band==='5g'?Number(next.htmode.match(/\d+/)?.[0])||0:0})
    const b=base[r.id]={txpower:r.basePower,channel:r.baseChannel,htmode:r.baseWidth}
    if(auto&&note&&next.channel==='auto'){
     const a=limits?.[r.id]
     if(!Object.hasOwn(places,r.country)||a?.country!==r.country||a.mode!==next.htmode||r.customChannels)
      throw Error('请先核对地区、频宽和信道限制。')
     const channels=pool(r.band).filter(c=>a.safe?.includes(c)).map(String)
     if(!channels.length)throw Error('没有可验证的非 DFS 信道。')
     Object.assign(edits.targets.at(-1),{safe:true,pool:channels,needsACS:true})
     b.managed=channels;b.dfs=r.dfs
     if(JSON.stringify(r.managed)!==JSON.stringify(channels)){
      const options={channels}
      if(r.band==='5g')options.acs_exclude_dfs='1'
      edits.push(()=>set('wireless',r.id,options))
     }
    }else if(r.managed){
     edits.push(()=>del('wireless',r.id,['channels']))
     if(r.band==='5g')edits.push(()=>r.dfs==null?del('wireless',r.id,['acs_exclude_dfs']):set('wireless',r.id,{acs_exclude_dfs:r.dfs}))
    }
    for(const k of ['txpower','channel','htmode'])if(next[k]!==r.current[k]){
     edits.push(()=>next[k]?set('wireless',r.id,{[k]:next[k]}):del('wireless',r.id,[k]))
    }
   }
   if(now.local){
    // Preserve both signatures so a LuCI revert keeps the previous restore point.
    const snapshot=(p,a,w,prior)=>{
     const devices=JSON.parse(now.key),widths={}
     for(const r of now.rows){
      const {channel,txpower,htmode}=desired(r,p,a,w)
      widths[r.id]=htmode
      Object.assign(devices.find(d=>d.id===r.id),{channel,txpower})
     }
     if(prior)for(const r of now.rows){
      base[r.id].managed=r.managed
      base[r.id].dfs=r.dfs
     }
     base[now.rows[1].id].wide=w
     return {key:JSON.stringify(devices),widths,preset:p,optimize:a?'1':'0',original:JSON.stringify(base)}
    }
    edits.remember=()=>{
     try{localStorage.setItem(storage,JSON.stringify([snapshot(preset,auto,wide),snapshot(now.preset,now.auto,now.wide,true)]))}
     catch{throw Error('此浏览器无法保存恢复点。')}
    }
   }else if(preset!==now.preset||auto!==now.auto||wide!==now.wide){
    base[now.rows[1].id].wide=wide
    edits.push(()=>set('tidekit','settings',{preset,optimize:auto?'1':'0',original:JSON.stringify(base)}))
    if(preset==='original'&&!auto)edits.push(()=>del('tidekit','settings',['original']))
   }
   return edits
  },note),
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
 return thisAPI
}
const slot=document.querySelector('#tide-quick')
if(!slot)return
const wifi=slot.dataset.type==='wifi'
function message(text,retry=false){
 slot.hidden=false
 slot.innerHTML='<div class="q-head"><h2>信号模式</h2>'+(retry?'<button type="button">重试</button>':'')+'</div><p role="status"></p>'
 slot.querySelector('p').textContent=text
 if(retry)slot.querySelector('button').onclick=start
}
async function start(){
 try{
  if(wifi)message('正在读取双频设置…')
  const api=window.tideKitAPI(...await Promise.all(['rpc','ui','fs'].map(k=>L.require(k))))
  if(wifi){
   if(L.hasViewPermission()===false)return message('当前账号没有无线设置权限。')
   const state=await api.wireless()
   window.tideWireless(slot,state,(p,a,w,note)=>api.apply(state,p,a,w,note),api)
  }
  return api
 }catch(e){
  if(wifi)message(e.message?.endsWith('。')?e.message:'无法读取无线设置，请检查无线状态和权限。',true)
  return null
 }
}
window.tideKit=(window.L?.loaded?Promise.resolve():new Promise(ok=>document.addEventListener('luci-loaded',ok,{once:true}))).then(start)
})()
