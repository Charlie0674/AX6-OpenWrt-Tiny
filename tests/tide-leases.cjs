// Exercise native LuCI DHCP renderer, including sortable headers and translated field labels.
const assert=require('node:assert/strict')
const path=require('node:path')
module.exports=async page=>{
 await page.waitForFunction(()=>typeof window.start==='function')
 await page.evaluate(async()=>{
  const tr=window._
  const labels={'DHCP Leases':'DHCP 租约','Active DHCPv4 Leases':'已分配的 DHCPv4 租约','Active DHCPv6 Leases':'已分配的 DHCPv6 租约','Hostname':'主机名','IPv4 address':'IPv4 地址','IPv6 addresses':'IPv6 地址','MAC address':'MAC 地址','IAID':'身份关联标识符','Remaining time':'剩余时间','Actions':'操作','Reserve IP':'设为静态','Forget lease':'释放租约'}
  window._=s=>labels[s]||tr(s)
  L.hasViewPermission=()=>true
  const mod=await L.require('view.status.include.40_dhcp')
  const card=E('div',{class:'cbi-section fade-in'},[
   E('div',{class:'cbi-title'},E('h3',{style:'display:flex;justify-content:space-between'},[mod.title,E('span',{class:'label','data-indicator':'poll-status'},'隐藏')])),
   E('div',{},mod.renderLeases({
    dhcp_leases4:['Studio-Mac','xiaomi-airp-mp5_mibt4E78','LivingRoom-TV'].map((hostname,i)=>({hostname,ipaddr:'192.168.123.'+[132,160,247][i],macaddr:'02:12:34:56:ab:0'+i,expires:14748+i*612})),
    dhcp_leases6:[{hostname:'Studio-Mac',ip6addr:'2001:db8:ad:ad::132',duid:'00010001234567ab02123456ab00',iaid:'1638819',expires:4124}]
   },{getHostnameByMACAddr:mac=>mac.endsWith('1')?'xiaomi-airp-mp5_mibt4E78.lan':null},{}))
  ])
  document.getElementById('view').replaceChildren(card)
 })
 const card=page.locator('#view .cbi-section')
 for(const [width,dark] of [[1210,false],[1024,true],[855,false],[375,true],[320,false]]){
  await page.setViewportSize({width,height:950})
  await page.evaluate(d=>document.documentElement.dataset.darkmode=d,dark)
  if(process.env.TIDE_SHOTS)await card.screenshot({animations:'disabled',path:path.join(process.env.TIDE_SHOTS,'leases-'+width+'-'+dark+'.png')})
  const result=await card.evaluate(card=>{
   const box=card.lastElementChild
   const title=card.querySelector('.cbi-title h3')
   const left=e=>e.getBoundingClientRect().left+parseFloat(getComputedStyle(e).paddingLeft)
   const first=card.querySelector('#status_leases4 .td')
   const edge=card.querySelector('#status_leases4 .td:last-child button').getBoundingClientRect().right
   const start=innerWidth<=854?first.getBoundingClientRect().left:left(first)
   if(Math.abs(start-left(title))>1||Math.abs(card.getBoundingClientRect().right-edge-(left(title)-card.getBoundingClientRect().left))>1)throw Error('Uneven lease table insets '+[innerWidth,start,left(title),card.getBoundingClientRect().right-edge])
   const broken=[...card.querySelectorAll('#status_leases4 .td[data-title="IPv4 地址"],#status_leases4 .td[data-title="MAC 地址"],th.th')].filter(td=>{
    const r=document.createRange()
    r.selectNodeContents(td)
    return r.getBoundingClientRect().height>parseFloat(getComputedStyle(td).lineHeight)+2
   })
   return [document.documentElement.scrollWidth,Math.round(left(title)-left(box.querySelector('h3'))),broken.map(td=>td.textContent),box.scrollWidth-box.clientWidth]
  })
  assert.deepEqual(result.slice(0,3),[width,0,[]])
  assert.equal(result[3],0)
 }
 console.log('DHCPv4 and DHCPv6 layout passed')
}
