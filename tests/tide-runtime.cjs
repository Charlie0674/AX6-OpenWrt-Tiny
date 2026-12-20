// Run with LUCI_SRC pointing at the same LuCI feed as the firmware.
// Intercept every request. No router, user credentials or network needed.
const {chromium}=require('playwright-core')
const fs=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')
const lu=process.env.LUCI_SRC
const assets=['packages/luci-theme-tide',...['modules/luci-base','modules/luci-mod-status','themes/luci-theme-bootstrap'].map(s=>path.join(lu,s))]
assets.push(path.join(lu,'applications/luci-app-ttyd'),path.join(lu,'applications/luci-app-filemanager'))
if(process.env.HOMEPROXY_SRC)assets.push(process.env.HOMEPROXY_SRC,path.join(lu,'applications/luci-app-firewall'))
const root='http://tide.invalid/cgi-bin/luci/'
const mode=process.argv[2]||'normal'
if(mode==='startup')assets.push(path.join(lu,'modules/luci-mod-system'))
const env={resource:'/luci-static/resources',media:'/luci-static/tide',scriptname:'/cgi-bin/luci',dispatchpath:['admin','status','overview'],requestpath:['admin','status','overview'],sessionid:'test',ubuspath:'/ubus/',pollinterval:5,documentroot:'/www'}
const core='<script src="/luci-static/resources/cbi.js"></script><script src="/luci-static/resources/luci.js"></script><script>L=new LuCI('+JSON.stringify(env)+')</script>'
const top='<!DOCTYPE html><html><head><meta charset="utf-8"><script src="/luci-static/tide/appearance.js"></script></head><body>'
const template=fs.readFileSync('packages/luci-theme-tide/ucode/template/themes/tide/sysauth.ut','utf8')
const login=top+(template.includes("include('header', { blank_page")?core:'')+
  template.slice(template.indexOf('<main'),template.lastIndexOf('</script>')+9)
   .replace(/{% include\('themes\/tide\/wallpaper'\) %}/,'')
   .replace(/{% if \(fuser\): %}[\s\S]*?{% endif %}/,'')
   .replace('{{ entityencode(duser, true) }}','root')+'</body></html>'
const overview=top+'<script defer src="/luci-static/tide/changes.js"></script><header class="tide">'+(mode==='noheader'?'<div class="tide-tools"></div>':'<ul id="topmenu"></ul><div class="tide-tools"><div id="indicators"></div></div>')+'</header><div id="maincontent"><div id="tide" data-peer="192.0.2.4"></div>'+
 ['wifi','dashboard','read'].map(s=>'<script defer src="/luci-static/tide/'+s+'.js"></script>').join('')+
 '<div id="tabmenu"></div>'+core+(mode==='noheader'?'<script>L.require("ui").then(ui=>{ui.showIndicator=()=>false})</script>':'')+'<div id="view">Loading</div><div class="includes"></div><script>L.require("ui").then(u=>u.instantiateView("status/index"))</script></div><ul id="modemenu"></ul>'+(mode==='noheader'?'':'<script>L.require("menu-bootstrap")</script>')+'</body></html>'
const styles=['bootstrap/cascade.css','bootstrap/mobile.css','tide/cascade.css','tide/deck.css']
 .map(s=>'<link rel="stylesheet" '+(s.includes('mobile')?'media="(max-width:854px)" ':'')+'href="/luci-static/'+s+'">').join('')
const nativeSection=fs.readFileSync(path.join(assets[0],'ucode/template/themes/tide/header.ut'),'utf8')
 .match(/<section id="tide-native">[\s\S]*?<\/section>/)[0]
 .replace(/{{ dispatcher.build_url\([^)]+\) }}/,'/cgi-bin/luci/admin/status/overview')
const menu={children:{admin:{title:'Admin',satisfied:true,children:{disabled:{satisfied:false,title:'hidden'},status:{title:'Status',satisfied:true,children:{overview:{title:'Overview',satisfied:true,children:{detail:{title:'Details',satisfied:true,children:{}}}}}}}}}}
let details=false
const calls=[],signalChanges=[]
let radioEnabled=false,priority=null
let hpRunning=false,hpAttempts=0,siteChecks=0
function reply({id,params=[]}){
 const [,obj,method,args]=params
 calls.push(obj+'.'+method)
 const data={getFeatures:{},list:{entries:[]},changes:{changes:{}},board:{model:'Redmi AX6'},info:{memory:{total:500,available:230},uptime:3600},getNetworkDevices:{},getHostHints:{'00:00:11:22:33:44':{name:'Example',ipaddrs:['192.0.2.4']}},dump:{interface:[{interface:'lan','ipv4-address':[{address:'192.0.2.1'}]}]},read:{data:'1'}}
 if(mode==='signal'){
  data.getFeatures={hostapd:{acs:true}}
  if(obj==='file'&&method==='exec'){
   assert.equal(args.command,'/usr/libexec/tide-radio')
   const [op,mac]=args.params
   if(op==='on'||op==='off')radioEnabled=op==='on'
   if(op==='game'||op==='reset')priority=mac
   data.exec={code:0,stdout:JSON.stringify({enabled:radioEnabled,clients:['02:11:22:33:44:55'],selected:priority,last:{at:1797732000,bands:{'2.4':'keep','5':'busy'}}})}
  }
  if(obj==='file'&&args.params?.[0]==='verify')data.exec={code:0,stdout:JSON.stringify({radio0:{channel:36,power:2300,safe:[36,40,44,48],mode:'HE80',width:80,country:'HK'},radio1:{channel:6,power:2000,safe:[1,6,11],mode:'HE20',width:20,country:'HK'}})}
  if(method==='getHostHints')data.getHostHints={'02:11:22:33:44:55':{name:'Steam Deck'}}
  data.countrylist={results:[{iso3166:'HK',country:'香港'},{iso3166:'SG'},{iso3166:'CN'},{iso3166:'AU'},{iso3166:'US'}]}
  data.freqlist={results:[36,40,44,48,52,56,60,64].map(channel=>({channel,band:5,flags:[]}))}
  if(method==='get'&&args.config==='tidekit')return {id,jsonrpc:'2.0',result:[4]}
  if(method==='get'&&args.config==='wireless')data.get={values:{
   radio0:{type:'mac80211',band:'5g',htmode:'HE80',country:'HK',channel:'36',txpower:'23'},
   radio1:{type:'mac80211',band:'2g',htmode:'HE20',country:'HK',channel:'auto',txpower:'20'}
  }}
  const ap=channel=>({iwinfo:{country:'HK',htmodes:['HE80','HE160']},interfaces:[{config:{mode:'ap'},iwinfo:{channel}}]})
  data.getWirelessDevices={radio0:ap(36),radio1:ap(6)}
  data.txpowerlist={results:[4,8,12,15,18,20,23].map(dbm=>({dbm}))}
  if(method==='set'){
   assert.equal(args.config,'wireless')
   for(const [k,v] of Object.entries(args.values))signalChanges.push(['set',args.section,k,v])
  }
  if(signalChanges.length)data.changes.changes.wireless=signalChanges
 }
 if(mode==='processes'&&method==='getProcessList'){
  const command='/usr/sbin/dropbear -F -P /var/run/dropbear.main.pid -p 192.0.2.123:22 -p 2001:db8:3b1c:38f0::1:22 -K 300 -T 3'
  data.getProcessList={result:[
   [152,'root','/sbin/ubusd','0%','1%'],
   [12907,'root',command,'0%','0%'],
   [12942,'root',command+' -2 9','0%','0%'],
   [123456,'dnsmasq','/usr/sbin/dnsmasq -C /var/etc/dnsmasq.conf.cfg01411c','12%','3%']
  ].map(([PID,USER,COMMAND,cpu,mem])=>({PID,USER,COMMAND,'%CPU':cpu,'%MEM':mem}))}
 }
 if(mode==='startup'&&obj==='rc'){
  if(method==='list')data.list={sysfixtime:{start:0,enabled:true},dnsmasq:{start:19,enabled:true},homeproxy:{start:99,enabled:false},'network-interface-monitor':{start:90,enabled:true}}
  if(method==='init')return {id,jsonrpc:'2.0',result:[0,0]}
 }
 if(mode==='files'){
  if(method==='read')data.read.data="option currentDirectory '/tmp'"
  if(method==='stat')data.stat={type:'directory'}
  if(method==='list')data.list.entries=['logs','run','network.conf'].map((name,i)=>({name,type:i===2?'file':'directory',size:2048,mtime:1797696600,mode:i===2?420:493}))
 }
 if(mode==='review')data.changes.changes.homeproxy=[['set','legacy_ssrplus','label','Tokyo Server 1 8443']]
 if(mode==='ttydconfig'){
  if(method==='access')data.access={access:true}
  if(method==='get')data.get={values:{config:{'.type':'ttyd','.name':'config','.anonymous':true,enable:'1',unix_sock:'0',port:'7681',interface:process.env.TTYD_CONFIG_VALUE||'br-lan'}}}
 }
 if(mode==='details'||mode==='homeproxy'||mode==='hpforms'){
  if(method==='list'&&args.path?.endsWith('view/status/include')&&details)
   data.list.entries=['10_system.js','29_ports.js'].map(name=>({name,type:'file'}))
  if(method==='read'&&args.path==='/etc/board.json')data.read.data='{"network":{"lan":{"ports":["lan1"]}}}'
  if(method==='get')data.get={values:args.config==='homeproxy'?{config:{'.type':'homeproxy','.name':'config',main_node:'nil'}}:{}}
  if(mode==='hpforms'&&obj==='file'&&method==='exec'){
   assert.equal(args.command,'/usr/libexec/tide-homeproxy')
   const [op,id]=args.params
   let result={running:hpRunning,server:false}
   if(op==='site'){
    assert(['proxy','router'].includes(args.params[2]))
    siteChecks++
    result={baidu:{ms:21},chatgpt:{ms:165},claude:{http:403},google:{error:'timeout'},github:{ms:98}}[id]
    if(args.params[2]==='proxy'&&id==='google')result={ms:165}
    assert(result)
   }else if(op==='tcp'||op==='probe'){
    assert(['one','two'].includes(id))
    assert(['cached','fresh'].includes(args.params[2]))
    result={at:1797771785,reality:true,...(op==='tcp'?{ms:id==='one'?140:150}:id==='one'?{ms:712}:{error:'reality'})}
   }else if(op==='start')result=hpAttempts++?{running:hpRunning=true,ms:128}:{error:'reality',preflight:true}
   else if(op==='verify'){assert(hpRunning);result={running:true,server:false,ms:94}}
   else if(op==='stop')result={running:hpRunning=false,server:false}
   else assert.equal(op,'status')
   data.exec={code:0,stdout:JSON.stringify(result)}
  }
  if(mode==='hpforms'&&method==='access')data.access={access:true}
  if(mode==='hpforms'&&method==='get'&&args.config==='homeproxy'){
   const values=data.get.values
   for(const id of ['control','subscription','server'])values[id]={'.type':'homeproxy','.name':id}
   values.control.wan_proxy_ipv4_ips=['91.105.192.0/23','192.0.2.0/24']
   for(const id of ['one','two'])values[id]={'.type':'node','.name':id,label:id==='one'?'Tokyo 01':'Singapore 02',type:'vless',address:'node.example.org',port:id==='one'?'443':'8443'}
  }
  if(method==='acllist_read')data.acllist_read={content:''}
 }
 return {id,jsonrpc:'2.0',result:[0,data[method]||{}]}
}
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium'})
 try{
  const page=await browser.newPage({deviceScaleFactor:mode==='controls'?2:1})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(4000)
  let posts=0,stalled
  await page.route('**/*',async route=>{
   const req=route.request(), p=new URL(req.url()).pathname
   if(['files','leases','hpforms','ttydconfig','startup','processes','signal','look'].includes(mode)&&req.url()===root){
    const body=overview.replace('<html>','<html lang="zh-CN">').replace('</head>',styles+'</head>')
     .replace('<body>','<body data-page="'+(mode==='look'?'admin-system-argon-config':mode==='ttydconfig'?'admin-services-ttyd-config':'admin-system-filemanager')+'">')
     .replace('id="maincontent"','id="maincontent" class="container"')
     .replace(/<div id="tide"[\s\S]*?(?=<div id="tabmenu")/,'')
     .replace('L.require("ui").then(u=>u.instantiateView("status/index"))','L.require("ui").then(u=>{window.start=()=>u.instantiateView("'+(mode==='ttydconfig'?'ttyd/config':'system/filemanager')+'")})')
    return route.fulfill({contentType:'text/html',body})
   }
   if((mode==='review'||mode==='controls')&&req.url()===root){
    const body=overview.replace('<html>','<html lang="zh-CN">').replace('</head>',styles+'</head>')
     .replace('<header class="tide">','<header class="tide"><a class="brand" href="/">OpenWrt</a>')
     .replace('<div class="tide-tools">','<div class="tide-tools"><button type="button" hidden id="tide-mode"></button>')
     .replace('id="maincontent"','id="maincontent" class="container"')
    return route.fulfill({contentType:'text/html',body})
   }
   if(mode==='ttyd'&&new URL(req.url()).port==='7681')return route.abort('connectionrefused')
   if((mode==='ttyd'||mode==='homeproxy')&&req.url()===root){
    const body=overview.replace('</head>',styles+'</head>').replace('<body>','<body data-page="admin-services-homeproxy-client">')
      .replace('id="maincontent"','id="maincontent" class="container"')
      .replace(/<div id="tide"[\s\S]*?(?=<div id="tabmenu")/,'')
      .replace('instantiateView("status/index")','instantiateView("homeproxy/client")')
      .replace('admin-services-homeproxy-client',mode==='ttyd'?'admin-services-ttyd-ttyd':'admin-services-homeproxy-client')
      .replace('instantiateView("homeproxy/client")',mode==='ttyd'?'instantiateView("ttyd/term")':'instantiateView("homeproxy/client")')
    return route.fulfill({contentType:'text/html',body})
   }
   if(mode==='details'&&(req.url().startsWith(root+'?')||p.endsWith('admin/status/overview')||req.url()===root&&posts)){
    let body=overview.replace('</head>',styles+'</head>').replace('<body>','<body data-page="admin-status-overview">')
     .replace('id="maincontent"','id="maincontent" class="container"')
     .replace('L=new LuCI','delete window.findParent;L=new LuCI')
    if(req.url().includes('?tide_native=1'))body=body.replace(/<div id="tide"[\s\S]*?(?=<div id="tabmenu")/,nativeSection)
    return route.fulfill({contentType:'text/html',body})
   }
   if(req.url()===root){
    if(req.method()==='POST'){
     posts++
     const fields=new URLSearchParams(req.postData())
     assert.equal(fields.get('luci_username'),'root')
     assert.equal(fields.get('luci_password'),'only-a-test')
    }
    return route.fulfill({contentType:'text/html',body:posts?(mode==='details'?overview.replace('</head>',styles+'</head>'):overview):login,status:posts?200:403})
   }
   if(p.endsWith('/cgi-download')&&mode==='hpforms')return route.fulfill({body:''})
   if(p.endsWith('/admin/menu'))return route.fulfill({json:menu})
   if(p.startsWith('/ubus/')){
    const q=req.postDataJSON()
    const rows=Array.isArray(q)?q:[q]
    if(mode==='hpforms'){
     const op=rows[0].params?.[3]?.params?.[0]
     if(op==='tcp'||op==='probe')await new Promise(done=>setTimeout(done,op==='tcp'?140:712))
    }
    if(rows.some(v=>v.params?.[2]===mode)){
     if(mode==='info'&&!stalled){stalled=route;return}
     if(mode!=='info')return
    }
    return route.fulfill({json:Array.isArray(q)?rows.map(reply):reply(q)})
   }
   for(const dir of assets){
    let file=path.join(dir,'htdocs',p)
    if(p.endsWith('/view/ttyd/config.js')&&process.env.TTYD_CONFIG_VIEW)file=process.env.TTYD_CONFIG_VIEW
    if(fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file})
   }
   console.error('missing',p)
   return route.fulfill({status:404})
  })
  await page.goto(root)
  if(mode==='look'){
   await page.evaluate(()=>{
    document.querySelector('#view').innerHTML='<div id="cbi-argon"><div class="cbi-value"><input id="look-test"></div><div class="cbi-value" data-name="_save"><button class="cbi-button cbi-button-apply">保存当前设置</button></div></div><div style="height:1800px"></div>'
    window.submits=0;document.querySelector('#cbi-argon button').onclick=()=>window.submits++
   })
   await page.locator('#look-test').fill('demo')
   const dock=page.locator('.tide-look-actions')
   await dock.locator('#tide-unsaved').waitFor()
   const top=(await dock.boundingBox()).y
   await page.evaluate(()=>scrollTo(0,800))
   assert.equal((await dock.boundingBox()).y,top)
   assert.equal(await page.locator('#view .cbi-button-apply:visible').count(),1)
   await dock.locator('button').click()
   assert.equal(await page.evaluate(()=>window.submits),1)
   console.log('Appearance save dock passed')
   return
  }
  if(mode==='signal'){
   await require('./tide-signal.cjs')(page)
   assert.deepEqual(signalChanges,[['set','radio1','txpower','8'],['set','radio0','txpower','8']])
   assert(!calls.includes('uci.apply')&&!calls.includes('uci.commit'))
   assert.deepEqual(errors,[])
   return
  }
  if(mode==='processes'){
   await require('./tide-processes.cjs')(page)
   assert.deepEqual(errors,[])
   return
  }
  if(mode==='startup'){
   await require('./tide-startup.cjs')(page)
   assert.deepEqual(errors,[])
   return
  }
  if(mode==='hpforms'){
   await require('./tide-hpforms.cjs')(page,root)
   assert.equal(siteChecks,22)
   assert(!calls.some(x=>/^uci\.(set|add|delete|commit|apply)$/.test(x)))
   assert.deepEqual(errors,[])
   return
  }
  if(mode==='ttydconfig'){
   await require('./tide-ttydconfig.cjs')(page)
   assert(!calls.some(x=>/^uci\.(set|add|delete|commit|apply)$/.test(x)))
   assert.deepEqual(errors,[])
   return
  }
  if(mode==='leases'){
   await require('./tide-leases.cjs')(page)
   assert.deepEqual(errors,[])
   return
  }
  if(mode==='files'){
   await require('./tide-files.cjs')(page)
   assert.deepEqual(errors,[])
   return
  }
  if(mode==='controls'){
   await page.locator('#tide .decktitle').waitFor()
   await require('./tide-native.cjs')(page)
   assert.deepEqual(errors,[])
   return
  }
  if(mode==='review'){
   await page.locator('#tide .decktitle').waitFor()
   await page.evaluate(async()=>{
    const ui=await L.require('ui')
    const terms={'Configuration':'配置','Changes':'更改','Close':'关闭','Save & Apply':'保存并应用','Apply unchecked':'强制应用','Revert':'恢复'}
    const tr=window._
    window._=s=>terms[s]||tr(s)
    window.displaySample=n=>{
     ui.changes.renderChangeIndicator({homeproxy:Array.from({length:n},()=>['set','legacy_ssrplus','label','Tokyo Server 1 8443'])})
    }
    window.nativeReview=()=>ui.changes.displayChanges()
    window.closeReview=()=>ui.hideModal()
    window.displaySample(1)
   })
   const native=page.locator('#modal_overlay .uci-dialog')
   const tools=page.locator('.tide-tools')
   const badge=page.locator('#indicators [data-indicator=uci-changes]')
   const shot=async(el,name)=>{
    if(process.env.TIDE_SHOTS)await el.screenshot({animations:'disabled',path:path.join(process.env.TIDE_SHOTS,name+'.png')})
   }
   for(const width of [1351,375,320]){
    await page.setViewportSize({width,height:740})
    for(const dark of [false,true]){
     await page.evaluate(d=>document.documentElement.dataset.darkmode=d,dark)
     for(const count of [1,12,123]){
      await page.evaluate(n=>window.displaySample(n),count)
      await page.waitForFunction(value=>document.querySelector('#indicators [data-indicator=uci-changes]')?.dataset.count===value,count>99?'99+':String(count))
      assert(await badge.evaluate(el=>{
       const s=getComputedStyle(el,'::after')
       const r=el.getBoundingClientRect()
       const right=r.right-1-parseFloat(s.right),top=r.top+1+parseFloat(s.top)
       return s.backgroundColor==='rgb(217, 28, 55)'&&getComputedStyle(el).overflow==='visible'&&
        right>r.right&&top<r.top&&right+2<=innerWidth&&top>=2&&
        right-parseFloat(s.width)>r.left&&top+parseFloat(s.height)<=r.top+9
      }))
      const rects=await tools.locator('#tide-mode,[data-indicator]').evaluateAll(els=>els.map(el=>{
       const r=el.getBoundingClientRect()
       return [r.x,r.y,r.width,r.height]
      }))
      assert.equal(rects.length,3)
      for(const [i,[x,y,w,h]] of rects.entries()){
       assert.deepEqual([y,w,h],[rects[0][1],40,40])
       assert.equal(x-rects[0][0],48*i)
       assert(x>=0&&x+w<=width)
      }
      if(process.env.TIDE_SHOTS){
       const clip={x:Math.floor(rects[0][0])-12,y:Math.floor(rects[0][1])-12,width:164,height:64}
       await page.screenshot({clip,animations:'disabled',path:path.join(process.env.TIDE_SHOTS,'tools-'+width+'-'+dark+'-'+count+'.png')})
      }
     }
     await page.evaluate(()=>{displaySample(1);nativeReview()})
     await native.waitFor()
     await shot(native,'native-'+width+'-'+dark)
     const sizes=await native.evaluate(el=>[el.clientWidth,el.scrollWidth,el.getBoundingClientRect().right])
     assert(sizes[0]>=sizes[1]&&sizes[2]<=width,JSON.stringify(sizes))
     await native.locator('.cbi-dropdown>.open').click()
     await native.locator('ul.dropdown').waitFor()
     await page.keyboard.press('Escape')
     await page.evaluate(()=>window.closeReview())
    }
   }
   await badge.press('Enter')
   await page.locator('#tide-review[open]').waitFor()
   await page.keyboard.press('Escape')
   assert.deepEqual(errors,[])
   await page.evaluate(()=>window.displaySample(0))
   await badge.waitFor({state:'hidden'})
   console.log('Toolbar geometry, native apply menu and keyboard review passed')
   return
  }
  if(mode==='ttyd'){
   const direct=page.locator('.tide-terminal a')
   await direct.waitFor()
   assert.equal(await direct.getAttribute('href'),'http://tide.invalid:7681/')
   assert.equal(await direct.getAttribute('target'),'_blank')
   assert.equal(await page.locator('#view iframe').count(),1)
   assert.deepEqual(errors,[])
   console.log('ttyd fallback preserves iframe and original host/port')
   return
  }
  if(mode==='homeproxy'){
   try{
    await page.locator('#view .cbi-map').first().waitFor()
    assert.match(await page.locator('#view').innerText(),/Main node/)
    for(const width of [1351,665,375]){
     await page.evaluate(d=>document.documentElement.dataset.darkmode=d,width===375)
     await page.setViewportSize({width,height:760})
     assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
     if(process.env.TIDE_SHOTS)await page.locator('.cbi-page-actions').last().screenshot({path:path.join(process.env.TIDE_SHOTS,'footer-'+width+'.png'),timeout:3000})
     if(process.env.TIDE_SHOTS)await page.screenshot({path:path.join(process.env.TIDE_SHOTS,'homeproxy-'+width+'.png')})
    }
    assert.deepEqual(errors,[])
    console.log('HomeProxy client rendered without host hint errors')
   }catch(e){console.error(errors,await page.locator('#view').innerText().then(s=>s.slice(0,320)));throw e}
   return
  }
  const pass=page.locator('#luci_password')
  await page.waitForFunction(()=>document.activeElement.id==='luci_password')
  await pass.dispatchEvent('keydown',{key:'Enter',isComposing:true})
  assert.equal(posts,0)
  await pass.fill('only-a-test')
  if(mode==='click')await page.locator('[type=submit]').click()
  else if(mode==='revealed'){
   await page.locator('#reveal').click()
   await pass.press('Enter')
  }else await page.keyboard.press('Enter')
  try{
   if(mode==='info'){
    await page.locator('#tide .fault').waitFor({timeout:6500})
    assert(await page.locator('#tide .fault a[href="?tide_native=1"]').isVisible())
    await stalled.abort()
    await page.waitForFunction(()=>window.L.loaded)
    await page.locator('#tide [data-do=refresh]').click()
   }
   await page.locator('#tide .decktitle').waitFor({timeout:6000})
   assert.equal(posts,1)
   assert.match(await page.locator('#tide').innerText(),/192\.0\.2\.1/)
   const menuLink=page.locator('#topmenu a.menu')
   await menuLink.waitFor()
   assert.equal(await menuLink.count(),1)
   assert.equal(await page.locator('#topmenu').getByText('hidden').count(),0)
   assert.equal(await page.locator('#topmenu .dropdown-menu a').first().getAttribute('href'),'/cgi-bin/luci/admin/status/overview')
   await page.locator('#tabmenu .tabs a').first().waitFor()
   assert.equal(await page.locator('#tabmenu .tabs a').count(),1)
   const indicator=page.locator('#indicators [data-indicator=poll-status]')
   await indicator.waitFor()
   await indicator.click()
   await page.waitForFunction(()=>document.querySelector('#indicators [data-indicator=poll-status]')?.dataset.style==='inactive')
   await indicator.click()
   await page.waitForFunction(()=>document.querySelector('#indicators [data-indicator=poll-status]')?.dataset.style==='active')
   if(mode==='noheader'){
    await page.evaluate(()=>L.require('menu-bootstrap'))
    await page.waitForFunction(()=>!document.querySelector('[data-tide-backup]'))
    assert.equal(await menuLink.count(),1)
    assert.equal(await page.locator('#tabmenu .tabs a').count(),1)
   }
   if(mode==='details'){
    const sub=page.locator('#topmenu .dropdown-menu a').first()
    const shadow=()=>sub.evaluate(el=>getComputedStyle(el).textShadow)
    for(const dark of [false,true]){
     await page.evaluate(d=>document.documentElement.dataset.darkmode=d,dark)
     assert.equal(await shadow(),'none')
     await menuLink.hover()
     await sub.hover()
     assert.equal(await shadow(),'none')
     await sub.focus()
     assert.equal(await shadow(),'none')
     await sub.evaluate(el=>el.parentNode.classList.add('active'))
     assert.equal(await shadow(),'none')
     await sub.evaluate(el=>{el.parentNode.classList.remove('active');el.blur()})
     await page.mouse.move(0,0)
    }
    const link=page.getByText('查看端口与系统详情')
    await page.locator('#view:empty').waitFor({state:'attached'})
    await link.click()
    await page.waitForURL('**/?tide_native=1')
    await page.locator('#tide-native [role=status] span').waitFor()
    assert.equal(await page.locator('#tide').count(),0)
    assert.equal(await page.evaluate(()=>typeof window.findParent),'function')
    await page.locator('#tide-native h2').hover()
    details=true
    await page.getByText('重新加载').click()
    const system=page.locator('#view .cbi-section').filter({hasText:'System'}).first()
    await system.waitFor()
    await page.locator('#view .cbi-section').filter({hasText:'Port status'}).first().waitFor()
    assert(await page.locator('#tide-native [role=status]').isHidden())
    await page.getByText('返回网络概览').click()
    for(const entry of [root+'admin/status/overview',root]){
     if(entry===root)await page.goto(entry)
     await system.waitFor()
     await link.click()
     assert.equal(page.url(),entry)
     assert(await system.evaluate(node=>node.getBoundingClientRect().top<innerHeight))
     await page.evaluate(()=>{
      const section=document.createElement('div')
      section.className='cbi-section fade-in'
      section.innerHTML='<div><h3>Associated Stations</h3><table class="table assoclist" id="wifi_assoclist_table" style="min-width:852px"><tr class="tr"><td class="td">Example</td><td class="td">192.0.2.1</td><td class="td"><button>Details</button></td></tr></table></div>'
      const radio=document.createElement('div')
      radio.className='cbi-section fade-in'
      radio.innerHTML='<div class="network-status-table"><div class="ifacebox"><div class="ifacebox-head active">无线设备</div><div class="ifacebox-body left"><span>Channel 149 (5.745 GHz) · Country Code SG · Noise −98 dBm</span><div><span class="ifacebadge"><span>SSID: '+('Home-5G'.repeat(12))+'<br>2001:db8:ffff:ffff:ffff:ffff:ffff:ffff</span></span></div></div></div></div>'
      const leases=document.createElement('div')
      leases.className='cbi-section fade-in'
      leases.innerHTML='<div><table id="status_leases4" class="table leases" style="min-width:684px"><tr class="tr"><td class="td">'+('long-hostname'.repeat(5))+'</td><td class="td">192.0.2.9</td><td class="td"><button>Reserve IP</button></td></tr></table></div><div><table id="status_leases6" class="table leases6" style="min-width:684px"><tr class="tr"><td class="td">2001:db8:ffff:ffff:ffff:ffff:ffff:ffff</td></tr></table></div>'
      document.getElementById('view').append(section,radio,leases)
     })
     for(const width of [669,665,375,1351]){
      await page.setViewportSize({width,height:760})
      const dim=await page.locator('#wifi_assoclist_table').evaluate(table=>{
       const holder=table.parentElement
       holder.scrollLeft=500
       return [document.documentElement.scrollWidth,holder.scrollLeft]
      })
      assert.equal(dim[0],width)
      assert.equal(dim[1]>0,width<852)
      for(const sel of ['#status_leases4','#status_leases6']){
       const x=await page.locator(sel).evaluate(el=>{el.parentElement.scrollLeft=500;return el.parentElement.scrollLeft})
       assert.equal(x>0,width<684)
      }
      const clipping=await page.locator('.network-status-table :is(.ifacebox,.ifacebox-body,.ifacebadge,span)').evaluateAll(nodes=>nodes.filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>[el.className,el.scrollWidth,el.clientWidth]))
      assert.deepEqual(clipping,[])
      console.log(entry,width,'document / internal scroll',dim)
     }
    }
   }
   await page.locator('[data-do="space"]').click()
   await page.locator('dialog[open]').waitFor()
   await page.locator('[data-do="close"]').click()
   assert.deepEqual(errors,[])
   console.log(mode,'passed with a single POST and a responsive dashboard')
  }catch(e){
   console.error({posts,errors,calls,render:await page.evaluate(()=>[window.L?.loaded,document.body.innerText.slice(0,260)])})
   throw e
  }
 }finally{await browser.close()}
})()
