const assert=require('node:assert/strict')
const path=require('node:path')
module.exports=async page=>{
 await page.waitForFunction(()=>typeof window.start==='function')
 await page.evaluate(()=>{
  L.env.nodespec={satisfied:true,readonly:false}
  document.body.dataset.page='admin-network-wireless'
  const slot=document.createElement('section')
  slot.id='tide-quick';slot.dataset.type='wifi';slot.hidden=true
  const view=document.getElementById('view')
  view.before(slot)
  view.innerHTML='<div style="height:1300px"></div><div class="cbi-page-actions"><button>保存</button></div>'
  L.env.apply_rollback=90
 })
 await page.addStyleTag({url:'/luci-static/tide/quick.css'})
 await page.addScriptTag({url:'/luci-static/tide/kit.js'})
 const panel=page.locator('#tide-quick')
 await page.evaluate(async()=>{await window.tideKit})
 assert.equal(await panel.locator('[data-preset]').count(),3,await panel.innerText())
 await panel.locator('[data-air=now]').click()
 await panel.locator('[data-region]').click()
 await panel.locator('[data-place=HK]').waitFor()
 assert.equal(await panel.locator('[data-place]').count(),4)
 assert.equal(await panel.locator('[data-place=SG]').count(),0)
 await panel.locator('[data-place=AU]').click()
 const bar=page.locator('#tide-wire-actions')
 await bar.waitFor()
 assert.match(await bar.innerText(),/AU · 信道 6 \/ 36/)
 if(process.env.TIDE_SHOTS){
  for(const width of [1160,375]){
   await page.setViewportSize({width,height:1050})
   await page.evaluate(d=>document.documentElement.dataset.darkmode=d,width<500)
   await page.mouse.move(0,0)
   assert(await panel.evaluate(e=>e.scrollWidth<=e.clientWidth+1))
   await panel.screenshot({animations:'disabled',path:path.join(process.env.TIDE_SHOTS,'region-'+width+'.png')})
  }
 }
 await bar.locator('.cbi-button-reset').click()
 await panel.locator('[data-preset=balance]').click()
 assert.match(await panel.innerText(),/18 dBm/)
 await panel.locator('[data-preset=game]').click()
 assert.match(await panel.innerText(),/23 dBm/)
 await panel.locator('[data-wide]').check()
 assert.match(await panel.innerText(),/DFS/)
 await panel.locator('[data-schedule]').check()
 await panel.locator('[data-client]').selectOption('02:11:22:33:44:55')
 assert.equal(await page.locator('.cbi-page-actions:visible').count(),1)
 for(const [width,dark] of [[1160,false],[375,true],[320,false]]){
  await page.setViewportSize({width,height:980})
  await page.evaluate(d=>document.documentElement.dataset.darkmode=d,dark)
  await page.mouse.move(0,0)
  if(process.env.TIDE_SHOTS)await panel.screenshot({animations:'disabled',path:path.join(process.env.TIDE_SHOTS,'game-'+width+'-'+dark+'.png')})
  assert(await panel.evaluate(e=>e.scrollWidth<=e.clientWidth+1))
  const bottom=await bar.boundingBox()
  await page.evaluate(()=>scrollTo(0,600))
  assert.equal((await bar.boundingBox()).y,bottom.y)
  assert(bottom.y+bottom.height<=980 && bottom.x+bottom.width<=width)
  await page.evaluate(()=>scrollTo(0,0))
  if(process.env.TIDE_SHOTS){
   const rect=await panel.boundingBox()
   await page.setViewportSize({width,height:Math.ceil(rect.y+rect.height+bottom.height+32)})
   const y=Math.floor(rect.y)-16
   await page.screenshot({clip:{x:0,y,width,height:page.viewportSize().height-y},animations:'disabled',path:path.join(process.env.TIDE_SHOTS,'dock-'+width+'-'+dark+'.png')})
  }
 }
 await bar.locator('.cbi-button-reset').click()
 await panel.locator('[data-preset=sleep]').click()
 assert.equal(await panel.locator('.q-checks strong').filter({hasText:'8 dBm'}).count(),2)
 await panel.locator('[data-auto]').check()
 for(const [width,dark] of [[1160,false],[760,false],[375,true],[320,false]]){
  await page.setViewportSize({width,height:900})
  await page.evaluate(d=>document.documentElement.dataset.darkmode=d,dark)
  await page.mouse.move(0,0)
  if(process.env.TIDE_SHOTS)await panel.screenshot({animations:'disabled',path:path.join(process.env.TIDE_SHOTS,'signal-'+width+'-'+dark+'.png')})
  assert(await panel.evaluate(e=>[e,...e.querySelectorAll('button,.q-foot,.q-checks')].every(x=>x.scrollWidth<=x.clientWidth+1)))
 }
 await panel.locator('[data-restore]').click()
 assert.equal(await panel.locator('[data-auto]').isChecked(),false)
 await panel.locator('[data-preset=sleep]').click()
 const requests=[]
 await page.route('**/admin/uci/*',r=>{
  const action=new URL(r.request().url()).pathname.split('/').pop()
  requests.push(action)
  return r.fulfill({json:{token:'test-only'}})
 })
 await bar.locator('[data-apply]').click()
 const keep=bar.getByText('信号正常，保留')
 await keep.waitFor({timeout:11000})
 assert.deepEqual(requests,['apply_rollback'])
 assert.equal(await bar.locator('button:visible').count(),1)
 await Promise.all([page.waitForEvent('load',{timeout:13000}),keep.click()])
 assert.deepEqual(requests,['apply_rollback','confirm'])
 console.log('Passed signal dock, reset, region, QoS and verified apply')
}
