// Render the real luci-app-ttyd config view against a deterministic netifd snapshot.
// Network state is stubbed in-page; no router, credentials or external network.
const assert=require('node:assert/strict')
const path=require('node:path')

module.exports=async(page)=>{
 await page.waitForFunction(()=>typeof window.start==='function')
 await page.evaluate(async()=>{
  const net=await L.require('network')
  const device=(name,type,up,networks=[],v4=[],v6=[])=>({getName:()=>name,getType:()=>type,isUp:()=>up,getI18n:()=>type+' '+name,getNetworks:()=>networks,getIPAddrs:()=>v4,getIP6Addrs:()=>v6})
  const iface=(name,up)=>({getName:()=>name,isUp:()=>up})
  const lan=iface('lan',true),wan=iface('wan',true),wan6=iface('wan6',true),guest=iface('guest',false)
  net.getNetworks=()=>Promise.resolve([lan,wan,wan6,guest])
  net.getDevices=()=>Promise.resolve([
   device('br-lan','bridge',true,[lan],['192.168.123.1/24'],['fd00:1234:5678:9abc::1/64']),
   device('eth0','switch',true),
   device('lan1','ethernet',true),
   device('lan2','ethernet',false),
   device('lan3','ethernet',true),
   device('wan','ethernet',true,[wan,wan6],['203.0.113.10/24'],['2001:db8:1234:5678:9abc:def0:1234:5678/64']),
   device('wlan0','wifi',true,[lan]),
   device('wlan1','wifi',false)
  ])
  net.instantiateDevice=(name)=>{
   const key=name.replace(/^@/,''), iface=({lan,wan,wan6,guest})[key]
   return device(name,'alias',!!iface&&iface.isUp())
  }
 })
 await page.evaluate(()=>window.start())
 const field=page.locator('.cbi-value[data-name=interface]')
 await field.waitFor()
 const dropdown=field.locator('.cbi-dropdown')
 await dropdown.waitFor()
 const selected=process.env.TTYD_CONFIG_VALUE||'br-lan'
 assert.equal((await dropdown.innerText()).trim().split(/\s+/)[0],selected)
 await dropdown.locator('.open').click()
 const menu=page.locator('ul.dropdown')
 await menu.waitFor()
 const choices=await menu.locator('li').evaluateAll(els=>els.map(e=>e.dataset.value||''))
 const active=['','br-lan','eth0','lan1','lan3','wan','wlan0','@lan','@wan','@wan6']
 assert.deepEqual(choices.filter(v=>active.includes(v)),active)
 assert.deepEqual(choices.filter(v=>!active.includes(v)),active.includes(selected)?[]:[selected])
 assert.equal(await dropdown.evaluate(el=>L.dom.findClassInstance(el).getValue()),selected)
 const links=await menu.locator('li').evaluateAll(els=>els.map(e=>e.querySelector('.hide-close')?.textContent))
 for(const [i,value] of choices.entries()){
  if(!value)continue
  if(active.includes(value))assert(links[i]&&!/\d+\.\d+\.\d+\.\d+|:/.test(links[i]))
  else assert(links[i].includes(selected))
 }
 if(process.env.TIDE_SHOTS)await page.screenshot({path:path.join(process.env.TIDE_SHOTS,'ttyd-interface-'+selected.replace(/[^a-z0-9]/gi,'_')+'.png'),fullPage:true})
 console.log('ttyd interface picker:',active.length-1,'active entries, keeps '+selected)
}
