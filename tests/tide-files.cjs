// Real filemanager, session expiry and notification UI. The runner intercepts all RPC.
const assert=require('node:assert/strict')
const path=require('node:path')
module.exports=async page=>{
 await page.waitForFunction(()=>typeof window.start==='function')
 await page.evaluate(()=>{
  const tr=window._
  const labels={'File Manager: ':'文件管理器：','File Manager':'文件管理器','Editor':'编辑','Settings':'设置','Help':'帮助','Name':'名称','Permissions':'权限','Type':'类型','Size':'大小','Actions':'操作','Last Modified':'上次修改','Modification Time':'修改时间','Modified':'修改时间','Directory':'目录','File':'文件','No file selected.':'未选择文件。','Upload File':'上传文件','Create Folder':'新建文件夹','Create File':'新建文件','Dismiss':'关闭','Session expired':'会话已过期','Log in…':'登录…','A new login is required since the authentication session expired.':'由于身份验证会话已过期，需要重新登录。'}
  window._=s=>labels[s]||tr(s)
  window.start()
 })
 const manager=page.locator('#file-manager-container')
 await page.locator('#file-list .file-link').first().waitFor()
 const shot=async(el,name)=>{
  if(process.env.TIDE_SHOTS)await el.screenshot({animations:'disabled',path:path.join(process.env.TIDE_SHOTS,name+'.png')})
 }
 const pathbox=page.locator('#path-input')
 for(const [width,dark] of [[1160,false],[1160,true],[375,true],[320,false]]){
  const suffix='-'+width+'-'+dark
  await page.setViewportSize({width,height:860})
  await page.evaluate(d=>document.documentElement.dataset.darkmode=d,dark)
  await page.mouse.move(0,0)
  await shot(manager,'files'+suffix)
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
  assert(await manager.locator('.file-manager-header h2').evaluate(h=>h.offsetHeight<=parseFloat(getComputedStyle(h).lineHeight)+1))
  assert(await manager.locator('#file-table').evaluate(table=>{
   const row=table.querySelector('tr:has(.select-checkbox)')
   return [...table.tHead.rows[0].cells].every((th,i)=>th.offsetLeft===row.cells[i].offsetLeft)
  }),'file table column alignment')
  const input=await pathbox.boundingBox(),go=await page.locator('#go-button').boundingBox()
  assert.equal(input.height,go.height)
  assert.equal(input.y,go.y)
  assert(go.x+go.width<=width)
  for(const id of ['editor','settings','help','filemanager']){
   await page.locator('#tab-'+id+' a').click()
   await page.locator('#content-'+id).waitFor()
   assert.equal(await page.locator('#tab-group .cbi-tab-active').count(),1)
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width,id)
  }
  await page.evaluate(async()=>{const ui=await L.require('ui');ui.addNotification(null,E('p','文件已上传。'),'info')})
  const info=page.locator('#maincontent>.alert-message.info').last()
  await shot(info,'notice'+suffix)
  assert.equal(await info.evaluate(n=>getComputedStyle(n).backgroundImage),'none')
  await info.locator('button').click()
  await info.waitFor({state:'detached'})
  await page.evaluate(()=>{
   try{L.notifySessionExpiry()}catch(e){if(!String(e).includes('SessionError'))throw e}
  })
  const modal=page.locator('#modal_overlay .modal')
  await modal.waitFor()
  assert.equal(await modal.locator('.alert-message.warning').evaluate(n=>getComputedStyle(n).backgroundImage),'none')
  assert(await modal.evaluate(n=>n.scrollWidth<=n.clientWidth&&n.getBoundingClientRect().right<=innerWidth))
  await shot(modal,'expired'+suffix)
  await page.evaluate(async()=>{(await L.require('ui')).hideModal()})
 }
 await page.locator('#select-all-checkbox').check()
 assert.equal(await page.locator('#tide-unsaved').count(),0)
 await page.locator('#select-all-checkbox').uncheck()
 for(const key of ['Enter','click']){
  await pathbox.fill('/tmp/'+(key==='Enter'?'logs':'run'))
  const ready=page.waitForRequest(r=>r.url().includes('/ubus/')&&r.postData()?.includes('"stat"'))
  if(key==='Enter')await pathbox.press('Enter')
  else await page.locator('#go-button').click()
  await ready
  assert.equal(await page.locator('#tide-unsaved').count(),0)
 }
 console.log('File Manager layout, tabs, Enter/Go, alerts and native session expiry passed')
}
