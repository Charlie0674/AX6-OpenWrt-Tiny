// Exercise LuCI widgets in native view containers using local data only.
const assert=require('node:assert/strict')
const path=require('node:path')
module.exports=async page=>{
 await page.locator('#view:empty').waitFor({state:'attached'})
 await page.evaluate(async()=>{
  const ui=await L.require('ui')
  document.querySelector('#tide').remove()
  document.querySelector('#tabmenu').remove()
  const view=document.querySelector('#view')
  const div=(cls,...children)=>E('div',{class:cls},children)
  const field=(label,widget,help)=>div('cbi-value',E('label',{class:'cbi-value-title'},label),div('cbi-value-field',widget,help?div('cbi-value-description',help):null))
  const btn=(cls,text,disabled=false)=>E('button',{class:'cbi-button cbi-button-'+cls,disabled:disabled||null},text)
  const actions=(...buttons)=>E('td',{class:'td middle cbi-section-actions'},div('',...buttons))
  const img=name=>E('img',{src:L.resource('icons/'+name+'.svg')})
  const badge=(name,txt)=>E('span',{class:'ifacebadge'},[img(name),E('span',{},txt)])
  const item=(...items)=>ui.itemlist(E('span'),items)
  const section=(title,body)=>div('cbi-section fade-in',div('cbi-title',E('h3',{},title)),div('',body))
  const heading=cols=>E('tr',{class:'tr table-titles'},cols.map(t=>E('th',{class:'th'},t)))
  const row=(...cols)=>E('tr',{class:'tr cbi-rowstyle-2'},cols.map(v=>v?.tagName==='TD'?v:E('td',{class:'td middle'},v)))
  const table=(cls,...rows)=>E('table',{class:'table '+cls},E('tbody',{},rows))
  const card=(name,items,info)=>div('ifacebox',div('ifacebox-head active',E('strong',name)),div('ifacebox-body left',items,div('',info)))
  const wifi=(name,strength,channel,rate)=>card(name,item('类型','Qualcomm Atheros IPQ8074 802.11ax','速率',rate+' Mbit/s','信道',channel,'噪声','−104 dBm','发射功率','23 dBm'),badge('signal-'+strength,item('SSID',name==='radio0'?'Tide':'IoT','模式','Master','加密','WPA3 SAE','关联数',3)))
  const network=section('网络',div('network-status-table',card('IPv4 上游',item('协议','DHCP 客户端','地址','192.0.2.10/24','网关','192.0.2.1','DNS','192.0.2.1','已连接','6h 41m'),badge('switch',item('设备','wan','MAC 地址','02:00:00:00:00:01')))))
  const lease=(host,id,time)=>row(host,'192.168.123.'+id,'02:00:00:00:00:'+id,time,actions(btn('apply','设为静态')))
  const leases=section('DHCP 租约',table('leases',heading(['主机名','IPv4 地址','MAC 地址','剩余时间','操作']),lease('Living-Room','17','5h 22m'),lease('Notebook','24','5h 31m'),lease('NAS','36','9h 11m')))
  const ports=div('',...['lan1','lan2','lan3','wan'].map((name,i)=>{
   const b=div('ifacebox',div('ifacebox-head',name),div('ifacebox-body',img('port_'+(i%2?'up':'down')),E('br'),i%2?'1 GbE':'未连接'),div('ifacebox-head cbi-tooltip-container',E('div',{class:'zonebadge',style:'flex:1;height:3px;background:'+(i===3?'#f99':'#9e9')})),div('ifacebox-body',div('cbi-tooltip-container','▲ 47 MiB',E('br'),'▼ 2.3 GiB')))
   b.style='margin:.25em;min-width:70px;max-width:100px'
   return b
  }))
  ports.style='display:grid;grid-template-columns:repeat(auto-fit,minmax(70px,1fr))'
  const info=div('',section('端口状态',ports),section('无线',div('network-status-table',wifi('radio0','075-100','36 (5.180 GHz)',483),wifi('radio1','025-050','1 (2.412 GHz)',206))))
  const ap=badge('wifi',['接入点 (AP) “Tide”',E('small',{},' (phy0-ap0)')])
  ap.dataset.ifname='phy0-ap0'
  const associated=table('assoclist',heading(['网络','MAC 地址','主机','信号 / 噪声','接收 / 发送','']),row(ap,'02:00:00:00:00:17','Living-Room',badge('signal-050-075','−52/−104 dBm'),E('span',{},['864.8 Mbit/s',E('br'),'1200.9 Mbit/s']),actions(btn('remove','断开连接'))))
  associated.id='wifi_assoclist_table'
  const controls=div('cbi-map',div('cbi-section',E('h3','无线概况'),table('cbi-section-table',
   row(badge('wifi','radio0'),E('span',{},[E('strong','Qualcomm Atheros IPQ8074 802.11ac/ax/n'),E('br'),'信道 36 (5.180 GHz) · 速率 483.8 Mbit/s']),actions(btn('neutral','重启'),btn('action important','扫描'),btn('add','添加'))),
   row(badge('signal-075-100','−31/−109 dBm'),'Tide · WPA3 SAE',actions(btn('neutral','禁用'),btn('action important','编辑'),btn('negative','删除'))))))
  const radios=div('',controls,div('cbi-section',E('h3','已连接站点'),associated))
  const zone=(name,icon,color)=>row(div('ifacebox',E('div',{class:'ifacebox-head',style:'--zone-color-rgb:'+color+';background:rgb('+color+')',title:name},E('strong',name)),E('div',{class:'ifacebox-body','data-network':name},[img(icon),E('br'),E('small',{},name==='lan'?'br-lan':'wan')])),name==='lan'?'192.168.123.1/24':'DHCP 客户端',actions(btn('neutral','重启',name==='wan'),btn('neutral','停止'),btn('action important','编辑'),btn('negative','删除')))
  const interfaces=div('cbi-map',div('cbi-section',E('h3','接口'),table('cbi-section-table',zone('lan','bridge','144,238,144'),zone('wan','ethernet','240,144,144'))))
  const choose=()=>new ui.Dropdown('lan',{lan:'LAN · br-lan',wan:'WAN'},{optional:true}).render()
  const inputs=div('cbi-map',div('cbi-section',E('h3','管理密码'),field('密码',new ui.Textfield('',{password:true}).render()),field('确认密码',new ui.Textfield('',{password:true}).render())),
   div('cbi-section',E('h3','SSH 访问'),field('启用实例',new ui.Checkbox('1',{value_enabled:'1'}).render()),field('绑定接口',new ui.Checkbox('0',{value_enabled:'1'}).render()),
   field('接口',choose(),'仅监听所选接口。'),field('端口',new ui.Textfield('22').render()),div('cbi-section-create',btn('add','添加实例'))))
  const split=new ui.ComboButton('0',{0:['保存并应用'],1:['强制应用']},{classes:{0:'btn cbi-button cbi-button-apply important',1:'btn cbi-button cbi-button-negative important'},click(){}}).render()
  const footer=div('cbi-page-actions',split,btn('save','保存'),btn('reset','重置'))
  const pages={settings:[inputs,footer],links:[interfaces,footer],wireless:[radios],status:[info],lease:[network,leases],cron:[E('h2','计划任务'),E('p',{class:'cbi-section-descr'},'管理系统定时任务。'),E('p',{},E('textarea',{rows:25,style:'width:100%'},'# crontab')),div('cbi-page-actions',btn('save','保存'))]}
  const signals=div('ifacebadge',...['075-100','050-075','025-050','000-025','none'].map(level=>img('signal-'+level)))
  signals.id='signal-samples'
  signals.style='gap:20px;padding:16px'
  pages.signals=[signals]
  window.sample=name=>{
   document.body.dataset.page=({links:'admin-network-network',wireless:'admin-network-wireless',settings:'admin-system-admin',cron:'admin-system-crontab'})[name]||'admin-status-overview'
   if(name==='settings')inputs.querySelector('.cbi-dropdown').replaceWith(choose())
   view.replaceChildren(...pages[name])
   window.scrollTo(0,0)
  }
 })
 for(const [width,dark] of [[1160,false],[1160,true],[375,true],[320,false]]){
  await page.setViewportSize({width,height:1024})
  await page.evaluate(d=>document.documentElement.dataset.darkmode=d,dark)
  for(const name of ['settings','cron','links','wireless','lease','status']){
   await page.evaluate(n=>sample(n),name)
   await page.mouse.move(0,0)
   const view=page.locator('#view')
   if(process.env.TIDE_SHOTS)await view.screenshot({scale:'css',animations:'disabled',path:path.join(process.env.TIDE_SHOTS,name+'-'+width+'-'+dark+'.png')})
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width,name+' '+width)
   if(name==='settings'){
    const dirty=view.locator('#tide-unsaved')
    await dirty.waitFor({state:'detached'})
    const reveal=view.locator('.control-group button').first(),pw=view.locator('.cbi-input-password').first()
    assert.equal(await reveal.evaluate(el=>getComputedStyle(el).fontSize),'0px')
    await reveal.click()
    assert.equal(await pw.getAttribute('type'),'text')
    await reveal.click()
    assert.equal(await pw.getAttribute('type'),'password')
    const toggle=view.locator('input[type=checkbox]').first(),checked=await toggle.isChecked()
    await toggle.press('Space')
    assert.notEqual(await toggle.isChecked(),checked)
    await dirty.waitFor()
    await toggle.press('Space')
    await dirty.waitFor({state:'detached'})
    const select=view.locator('.cbi-value-field .cbi-dropdown')
    await select.click()
    await select.locator('ul.dropdown').waitFor()
    await page.keyboard.press('Escape')
    await dirty.waitFor({state:'detached'})
    await select.click()
    await select.locator('ul.dropdown [data-value="wan"]').click()
    await dirty.waitFor()
    assert(await page.evaluate(()=>!window.dispatchEvent(new Event('beforeunload',{cancelable:true}))))
    if(width===1160&&!dark){
     await Promise.all([
      page.waitForEvent('dialog').then(async dialog=>{
       await dialog.dismiss()
       assert.equal(dialog.type(),'beforeunload')
      }),
      page.evaluate(()=>{location.reload()})
     ])
     assert.equal(await select.evaluate(el=>el.value),'wan')
    }
    if(process.env.TIDE_SHOTS)await view.screenshot({scale:'css',animations:'disabled',path:path.join(process.env.TIDE_SHOTS,'draft-'+width+'-'+dark+'.png')})
    await page.evaluate(()=>document.querySelector('#view .cbi-button-save').click())
    await dirty.waitFor()
    await page.evaluate(()=>document.querySelector('#view .cbi-map').remove())
    await dirty.waitFor({state:'detached'})
    assert(await page.evaluate(()=>window.dispatchEvent(new Event('beforeunload',{cancelable:true}))))
   }
   if(name==='wireless'){
    const table=view.locator('#wifi_assoclist_table')
    assert(await table.getByText('断开连接').isVisible())
    assert(await table.evaluate(t=>t.parentElement.scrollWidth<=t.parentElement.clientWidth+1))
   }
   if(name==='lease'&&dark){
    assert.equal(await view.locator('.ifacebox-head').evaluate(el=>getComputedStyle(el).backgroundImage),'none')
    assert.equal(await view.locator('.leases .td').first().evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(25, 32, 42)')
   }
   if(name==='status')assert(await view.locator('img').evaluateAll(imgs=>imgs.length===6&&imgs.every(i=>getComputedStyle(i).maskImage!=='none')))
  }
 }
 await page.evaluate(()=>sample('signals'))
 if(process.env.TIDE_SHOTS){
  await page.setViewportSize({width:1160,height:800})
  await page.evaluate(()=>document.fonts.ready)
  for(const dark of [false,true]){
   await page.evaluate(d=>document.documentElement.dataset.darkmode=d,dark)
   await page.locator('#signal-samples').screenshot({path:path.join(process.env.TIDE_SHOTS,'signals-'+dark+'.png')})
  }
 }
 console.log('LuCI controls, interface panels, link and radio icons passed')
}
