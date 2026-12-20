const assert=require('node:assert/strict')
const path=require('node:path')
module.exports=async(page,root)=>{
 for(const mode of ['node','server','status','client','subscribe','readonly','create','fallback']){
  const name=mode==='fallback'?'client':['subscribe','readonly','create'].includes(mode)?'node':mode
  await page.setViewportSize({width:1160,height:1100})
  await page.goto(root)
  await page.waitForFunction(()=>typeof window.start==='function')
  await page.evaluate(async ({name,mode})=>{
   if(mode==='subscribe'||mode==='create')history.replaceState(null,'',mode==='subscribe'?'#tide-subscribe':'#tide-node')
   const tr=window._
   const labels={'Name':'名称','Apply':'应用','Applied':'已应用','Edit':'编辑','Delete':'删除','Remove':'移除','Type':'类型','Address':'地址','Port':'端口','Server settings':'服务器设置','Listen port':'监听端口','Enable':'启用','Firewall':'防火墙','This section contains no values yet':'尚无任何配置','Proxy IPv4 IP-s':'代理 IPv4 地址','Add':'添加','Import share links':'导入分享链接','Nodes':'节点','Subscriptions':'订阅','Edit nodes':'节点设置','Subscription URL-s':'订阅地址','Main node':'主节点','Cancel':'取消','Routing Settings':'路由设置','Node':'节点','Add a node':'添加节点'}
   window._=s=>labels[s]||tr(s)
   L.env.nodespec={satisfied:true,readonly:mode==='readonly'}
   document.body.dataset.page='admin-services-homeproxy-'+name
   await (await L.require('ui')).instantiateView('homeproxy/'+name)
  },{name,mode})
  await page.evaluate(name=>{
   const box=document.createElement('section')
   box.id='tide-quick';box.hidden=true;box.dataset.type=name==='client'?'proxy':'sub'
   const tabs=document.querySelector('#tabmenu')
   tabs.before(box);tabs.style.display=''
   window.rebuild=()=>{tabs.innerHTML='<ul class="tabs">'+['client','node','server','status'].map((key,i)=>'<li><a href="/admin/services/homeproxy/'+key+'">'+['客户端设置','节点设置','服务器设置','服务状态'][i]+'</a></li>').join('')+'</ul>'}
   if(name==='node')rebuild()
  },name)
  if(mode==='fallback')await page.locator('#tabmenu').evaluate(el=>el.remove())
  await page.addStyleTag({url:'/luci-static/tide/quick.css'})
  if(mode==='node')await page.evaluate(()=>{
   const start=performance.now()
   window.times=[]
   const observer=new MutationObserver(()=>{
    for(const lane of [0,1]){
     if(!times[lane]&&document.querySelector('.tide-delay[data-lane="'+lane+'"][data-test=ok]'))times[lane]=Math.round(performance.now()-start)
    }
    if(times[0]&&times[1])observer.disconnect()
   })
   observer.observe(document.querySelector('#view'),{childList:true,subtree:true,characterData:true})
  })
  await page.addScriptTag({url:'/luci-static/tide/quick.js'})
  if(mode==='fallback'){
   await page.locator('.tide-node-links a').first().waitFor()
   assert.match(await page.locator('.tide-node-links a').first().getAttribute('href'),/homeproxy\/node#tide-node$/)
   continue
  }
  for(let i=0;i<3;i++){
   await page.evaluate(()=>rebuild())
   await page.waitForFunction(()=>document.querySelectorAll('#tabmenu li').length===6)
   const links=page.locator('#tabmenu li.tide-extra a')
   assert.deepEqual(await links.allTextContents(),['网站分流','DNS 与去广告'])
   for(const [index,hash] of ['rules','dns'].entries()){
    assert.match(await links.nth(index).getAttribute('href'),new RegExp('/client#tide-'+hash+'$'))
    if(name==='client'){
     await links.nth(index).click()
     await page.locator(index?'#q-dns_server':'#q-domain').waitFor()
     await page.locator('#tabmenu a[href$="/client"]').click()
    }
   }
  }
  if(mode==='server'||mode==='status'){
   await page.locator('.tide-service[data-test=off]').waitFor()
   assert.equal(await page.locator('#service_status:visible').count(),0)
   if(mode==='status')continue
  }
  if(mode==='readonly'){
   await page.locator('#tabmenu a[href$="#tide-dns"]').waitFor({state:'attached'})
   assert.equal(await page.locator('.tide-nodes,.tide-node-links').count(),0)
   continue
  }
  if(mode==='subscribe'){
   await page.waitForFunction(()=>document.activeElement.closest('[data-name="subscription_url"]'))
   continue
  }
  if(mode==='create'){
   await page.locator('#modal_overlay [data-name="label"] input').first().waitFor()
   continue
  }
  const list=name==='client'
  if(name!=='server'){
   const conn=page.locator('.tide-check')
   await conn.waitFor()
   assert.equal(await page.locator('.tide-check-result').innerText(),'')
   await conn.evaluate(button=>{button.click();button.click()})
   await page.locator('.tide-check-result button').last().waitFor()
   await page.waitForFunction(()=>document.querySelector('.tide-check-result button:last-child')?.textContent.includes('98 ms'))
   assert.deepEqual(await page.locator('.tide-check-result button').allTextContents(),['百度 · 21 ms','ChatGPT · 165 ms','Claude · HTTP 403','Google · 连接超时','GitHub · 98 ms'])
   assert.equal(await page.locator('.tide-path').inputValue(),'router')
   await page.locator('.tide-check-result button').nth(2).click()
   await page.locator('.tide-check-result button').nth(2).evaluate(b=>new Promise(done=>{const wait=()=>b.disabled?requestAnimationFrame(wait):done();wait()}))
  }
  if(name==='node'){
   await page.locator('.tide-nodes').waitFor()
   await page.locator('.tide-delay[data-test=fail]').first().waitFor({timeout:4000})
   assert.deepEqual(await page.locator('.tide-delay').evaluateAll(bs=>bs.map(b=>b.firstChild.data)),['140 ms','712 ms','150 ms','REALITY 校验失败'])
   assert.equal(await page.locator('.tide-delay time:not(:empty)').count(),4)
   const times=await page.evaluate(()=>window.times)
   console.log('Mock TCP/HTTPS first display in ms',times)
   assert(times[0]<times[1])
   await page.locator('.tide-delay').last().click()
   await page.getByText('请核对节点参数和设备时间').waitFor()
   await page.locator('.tide-delay').first().click()
   const control=page.locator('.tide-switch')
   await page.evaluate(()=>{const label=document.createElement('span');label.id='tide-unsaved';document.body.append(label)})
   await control.click()
   assert.match(await page.locator('.tide-service').textContent(),/保存并应用/)
   await page.locator('#tide-unsaved').evaluate(el=>el.remove())
   await control.click()
   await page.locator('.tide-service[data-test=fail]').waitFor()
   assert.match(await page.locator('.tide-service').textContent(),/预检未通过，未启动 · REALITY/)
   if(process.env.TIDE_SHOTS)await page.locator('#cbi-homeproxy>h2').screenshot({path:path.join(process.env.TIDE_SHOTS,'preflight.png')})
   assert.equal(await control.getAttribute('aria-checked'),'false')
   const box=await control.boundingBox()
   await page.mouse.move(box.x+10,box.y+18)
   await page.mouse.down()
   await page.mouse.move(box.x+34,box.y+18,{steps:6})
   await page.mouse.up()
   await page.locator('.tide-service[data-test=ok]').waitFor()
   assert.equal(await page.locator('.tide-path').count(),0)
   await page.locator('.tide-check').click()
   await page.waitForFunction(()=>document.querySelector('.tide-check-result button:last-child')?.textContent.includes('98 ms'))
   assert.equal(await page.locator('.tide-path').inputValue(),'proxy')
   assert.equal(await page.locator('.tide-check-result button').nth(3).innerText(),'Google · 165 ms')
   await page.mouse.move(0,0)
   await page.locator('.tide-check').blur()
   if(process.env.TIDE_SHOTS)await page.locator('#cbi-homeproxy').screenshot({animations:'disabled',path:path.join(process.env.TIDE_SHOTS,'running.png')})
   await page.locator('.tide-path').selectOption('router')
   await page.waitForFunction(()=>document.querySelector('.tide-check-result button:last-child')?.textContent.includes('98 ms'))
   await page.locator('.tide-service[data-test=ok]').waitFor()
   assert.match(await page.locator('.tide-service').textContent(),/代理 HTTPS 94 ms/)
   assert.equal(await control.getAttribute('aria-checked'),'true')
   await control.press('Space')
   await page.locator('.tide-service[data-test=off]').waitFor()
   assert.equal(await control.getAttribute('aria-checked'),'false')
   assert.equal(await page.locator('.tide-nodes input').inputValue(),'node_1')
  }
  if(list){
   const links=page.locator('.tide-node-links a')
   await links.first().waitFor()
   assert.match(await links.nth(0).getAttribute('href'),/homeproxy\/node#tide-node$/)
   assert.match(await links.nth(1).getAttribute('href'),/homeproxy\/node#tide-subscribe$/)
   if(process.env.TIDE_SHOTS)await page.locator('#cbi-homeproxy>h2').screenshot({path:path.join(process.env.TIDE_SHOTS,'client-head.png')})
  }
  if(list){
   await page.getByText('Access Control',{exact:true}).first().click()
   await page.getByText('WAN IP Policy',{exact:true}).first().click()
  }
  const el=page.locator(list?'[data-name="wan_proxy_ipv4_ips"]':'.cbi-section-table').filter({visible:true}).first()
  await el.waitFor()
  for(const [width,dark] of [[665,false],[1160,false],[601,true],[854,false],[375,true],[320,false],[665,true],[600,false]]){
   await page.setViewportSize({width,height:1360})
   await page.evaluate(d=>document.documentElement.dataset.darkmode=d,dark)
   await page.mouse.move(0,0)
   await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
   const shot=list?el:el.locator('..')
   if(name==='node'&&process.env.TIDE_SHOTS&&[1160,375].includes(width))await page.locator('#cbi-homeproxy').screenshot({animations:'disabled',path:path.join(process.env.TIDE_SHOTS,'tools-'+width+'.png')})
   if(process.env.TIDE_SHOTS)await shot.screenshot({animations:'disabled',path:path.join(process.env.TIDE_SHOTS,name+'-'+width+'-'+dark+'.png')})
   const context=name+' '+width
   const result=await el.evaluate((el,{list,name})=>{
    const failures=[]
    const box=e=>e.getBoundingClientRect()
    if(document.documentElement.scrollWidth>innerWidth||el.scrollWidth>el.clientWidth+1)failures.push('overflow')
    if(list){
     const icon=getComputedStyle(el.querySelector('.item'),'::after')
     if(icon.display==='none'||parseFloat(icon.width)<36)failures.push('remove icon')
     const input=el.querySelector('.add-item input'),plus=el.querySelector('.add-item .cbi-button-add')
     if(Math.abs(box(input).top-box(plus).top)>1)failures.push('input alignment')
    }else{
     const row=el.tBodies[0].rows[0]
     if(innerWidth>600){
      if(Math.abs(box(el.tHead).width-box(el).width)>1)failures.push('header width')
      if(name==='node'&&[...row.cells].some((cell,i)=>Math.abs(box(cell).left-box(el.tHead.rows[0].cells[i]).left)>1))failures.push('column alignment')
     }
     if(name==='node'){
      const apply=row.querySelector('[data-name="_apply"]')
      if(innerWidth<=600&&getComputedStyle(apply,'::before').display!=='none')failures.push('duplicate caption')
      const buttons=[...row.querySelectorAll('.cbi-button')]
      if(buttons.length!==4||buttons.some(b=>box(b).right>box(el).right+1||Math.abs(box(b).top-box(buttons[0]).top)>2))failures.push('row actions')
     }else if(!el.querySelector('.placeholder'))failures.push('missing empty state')
    }
    return failures
   },{list,name})
   assert.deepEqual(result,[],context)
  }
  if(name==='node'){
   const create=page.locator('.tide-nodes')
   assert((await create.boundingBox()).y<(await el.boundingBox()).y)
   const add=create.getByText('＋ 添加节点',{exact:true})
   const key=create.locator('input')
   await key.fill('one');await key.press('End')
   assert(await add.isDisabled())
   await key.fill('node_1');await key.press('End')
   assert(await add.isEnabled())
   await add.click()
   await page.locator('#modal_overlay [data-name="label"] input').first().waitFor()
   await page.locator('#modal_overlay [data-modal-cancel]').first().click()
   await create.getByText('导入分享链接').click()
   await page.locator('#modal_overlay textarea').waitFor()
   await page.locator('#modal_overlay').getByText('取消').first().click()
   await create.getByText('添加订阅').click()
   await page.waitForFunction(()=>document.activeElement.closest('[data-name="subscription_url"]'))
   const url=page.locator('[data-name="subscription_url"] .add-item')
   await url.locator('input').first().fill('https://example.org/feed')
   await url.locator('.cbi-button-add').click()
   assert.equal(await page.locator('[data-name="subscription_url"] .item').count(),1)
   await page.evaluate(()=>L.dom.findClassInstance(document.getElementById('cbi-homeproxy')).reset())
   assert.equal(await page.locator('.tide-nodes').count(),1)
   assert.equal(await page.locator('.tide-check').count(),1)
  }
  if(list){
   const items=el.locator('.item'),item=items.first()
   const box=await item.boundingBox()
   await item.click({position:{x:16,y:16}})
   assert.equal(await items.count(),2)
   await item.click({position:{x:box.width-20,y:16}})
   assert.equal(await items.count(),1)
   assert.equal(await items.first().innerText(),'192.0.2.0/24')
   await el.locator('.add-item input').fill('198.51.100.0/24')
   await el.locator('.cbi-button-add').click()
   assert.equal(await items.count(),2)
  }
 }
 console.log('HomeProxy grid, empty server, mobile controls and dynamic list passed')
}
