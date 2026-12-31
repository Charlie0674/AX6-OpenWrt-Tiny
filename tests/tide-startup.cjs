// Use LuCI's startup view with intercepted rc.list and rc.init calls.
const assert=require('node:assert/strict')
const path=require('node:path')
module.exports=async page=>{
 await page.waitForFunction(()=>typeof window.start==='function')
 await page.evaluate(async()=>{
  const tr=window._
  const labels={'Start priority':'启动优先级',Initscript:'启动脚本',Initscripts:'启动脚本',Enabled:'已启用',Disabled:'已禁用',Start:'启动',Restart:'重启',Reload:'重新加载',Stop:'停止',Startup:'启动项','Local Startup':'本地启动脚本'}
  window._=(s,...args)=>labels[s]||tr(s,...args)
  L.env.nodespec={satisfied:true,readonly:false}
  document.body.dataset.page='admin-system-startup'
  await (await L.require('ui')).instantiateView('system/startup')
 })
 const table=page.locator('#view [data-tab="init"] table')
 await table.waitFor()
 for(const [width,dark] of [[1210,false],[1024,true],[855,false],[665,false],[601,true],[600,false],[375,true],[320,false]]){
  await page.setViewportSize({width,height:940})
  await page.evaluate(d=>document.documentElement.dataset.darkmode=d,dark)
  await page.mouse.move(0,0)
  if(process.env.TIDE_SHOTS)await table.screenshot({animations:'disabled',path:path.join(process.env.TIDE_SHOTS,'startup-'+width+'-'+dark+'.png')})
  const issues=await table.evaluate(table=>{
   const bad=[]
   if(document.documentElement.scrollWidth>innerWidth||table.scrollWidth>table.clientWidth+1)bad.push('overflow')
   for(const row of table.querySelectorAll('tr:has(button)')){
    const buttons=[...row.querySelectorAll('button')]
    if(buttons.length!==5)bad.push('missing action')
    const rects=buttons.map(b=>b.getBoundingClientRect())
    for(const [i,b] of buttons.entries()){
     if(b.scrollWidth>b.clientWidth+1||rects[i].height>44||rects[i].width<32||rects[i].right>table.getBoundingClientRect().right+1)bad.push(b.textContent)
    }
    const lines=new Set(rects.map(r=>Math.round(r.top)))
    if(lines.size!==(innerWidth<=600?2:1))bad.push('layout')
   }
   return bad
  })
  assert.deepEqual(issues,[],'startup '+width)
 }
 const first=table.locator('tr:has(button)').first()
 for(const [i,action] of [[0,'disable'],[0,'enable'],[1,'start'],[2,'restart'],[3,'reload'],[4,'stop']]){
  const request=page.waitForRequest(r=>r.url().includes('/ubus/')&&r.postData()?.includes('"init"'))
  await first.locator('button').nth(i).click()
  const req=(await request).postDataJSON()
  const call=(Array.isArray(req)?req:[req]).find(r=>r.params[1]==='rc'&&r.params[2]==='init')
  assert.deepEqual(call.params[3],{name:'sysfixtime',action})
 }
 await page.getByText('本地启动脚本',{exact:true}).click()
 await page.locator('#view textarea').waitFor()
 console.log('Startup controls, action bindings and local startup tab passed')
}
