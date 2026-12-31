// Native LuCI process list with mocked data. Do not invoke process actions.
const assert=require('node:assert/strict')
const path=require('node:path')
module.exports=async page=>{
 await page.waitForFunction(()=>typeof window.start==='function')
 await page.evaluate(async()=>{
  const tr=window._
  const labels={'Hang Up':'挂起',Terminate:'关闭',Kill:'结束',Owner:'用户名',Command:'命令','CPU usage (%)':'CPU 使用率（%）','Memory usage (%)':'内存使用率（%）',Processes:'进程'}
  window._=(s,...args)=>labels[s]||tr(s,...args)
  document.body.dataset.page='admin-status-processes'
  await (await L.require('ui')).instantiateView('status/processes')
 })
 const table=page.locator('#view table.table')
 await table.waitFor()
 assert.equal(await table.locator('tr:has(button)').count(),4)
 for(const [width,dark] of [[1210,false],[1024,true],[901,false],[900,true],[855,false],[854,true],[721,false],[665,false],[540,false],[539,true],[375,true],[320,false]]){
  await page.setViewportSize({width,height:980})
  await page.evaluate(d=>document.documentElement.dataset.darkmode=d,dark)
  await page.mouse.move(0,0)
  if(process.env.TIDE_SHOTS)await table.screenshot({animations:'disabled',path:path.join(process.env.TIDE_SHOTS,'processes-'+width+'-'+dark+'.png')})
  for(const stress of [false,true]){
   const issues=await table.evaluate((t,stress)=>{
    const bad=[]
    const span=t.querySelector('tr:has(button) td:nth-child(3) span'),original=span.textContent
    if(stress)span.textContent='/usr/bin/service --config=/tmp/'+('longfilename'.repeat(16))
    if(document.documentElement.scrollWidth>innerWidth||t.scrollWidth>t.clientWidth+1)bad.push('overflow')
    for(const row of t.querySelectorAll('tr:has(button)')){
     const buttons=[...row.querySelectorAll('button')]
     if(buttons.length!==3||new Set(buttons.map(b=>b.offsetTop)).size!==1)bad.push('button row')
     for(const node of [row.cells[0],row.cells[3],row.cells[4],...buttons]){
      const r=document.createRange()
      r.selectNodeContents(node)
      if(r.getBoundingClientRect().height>22||node.scrollWidth>node.clientWidth+1||node.getBoundingClientRect().right>t.getBoundingClientRect().right+1)bad.push(node.textContent)
     }
     const cmd=row.cells[2]
     if(cmd.scrollWidth>cmd.clientWidth+1||cmd.scrollHeight>cmd.clientHeight+1)bad.push('clipped command')
     if(!stress&&innerWidth>=540&&innerWidth<=900&&row.offsetHeight>100)bad.push('tall compact row')
     if(!stress&&innerWidth>=1024&&row.offsetHeight>73)bad.push('tall row')
    }
    span.textContent=original
    return bad
   },stress)
   assert.deepEqual(issues,[],'processes '+width+' stress='+stress)
  }
 }
 console.log('Process list, long commands, PID, stats and inline actions passed')
}
