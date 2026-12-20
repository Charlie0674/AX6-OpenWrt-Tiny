const assert=require('node:assert/strict')
const path=require('node:path')
module.exports=async(page,root)=>{
 for(const name of ['node','server','client']){
  await page.goto(root)
  await page.waitForFunction(()=>typeof window.start==='function')
  await page.evaluate(async name=>{
   const tr=window._
   const labels={'Name':'名称','Apply':'应用','Applied':'已应用','Edit':'编辑','Delete':'删除','Remove':'移除','Type':'类型','Address':'地址','Port':'端口','Server settings':'服务器设置','Listen port':'监听端口','Enable':'启用','Firewall':'防火墙','This section contains no values yet':'尚无任何配置','Proxy IPv4 IP-s':'代理 IPv4 地址','Add':'添加','Import share links':'导入分享链接'}
   window._=s=>labels[s]||tr(s)
   L.env.nodespec={satisfied:true,readonly:false}
   document.body.dataset.page='admin-services-homeproxy-'+name
   await (await L.require('ui')).instantiateView('homeproxy/'+name)
  },name)
  const list=name==='client'
  if(list){
   await page.getByText('Access Control',{exact:true}).first().click()
   await page.getByText('WAN IP Policy',{exact:true}).first().click()
  }
  const el=page.locator(list?'[data-name="wan_proxy_ipv4_ips"]':'.cbi-section-table').filter({visible:true}).first()
  await el.waitFor()
  for(const [width,dark] of [[665,false],[1160,false],[601,true],[854,false],[375,true],[320,false],[665,true],[600,false]]){
   await page.setViewportSize({width,height:940})
   await page.evaluate(d=>document.documentElement.dataset.darkmode=d,dark)
   await page.mouse.move(0,0)
   await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
   const shot=list?el:el.locator('..')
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
