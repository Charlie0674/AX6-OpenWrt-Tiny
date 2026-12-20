const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const scope={window:{},document:{getElementById:()=>null}}
vm.runInNewContext(fs.readFileSync('packages/luci-theme-tide/htdocs/luci-static/tide/lan.js','utf8'),scope)
const lan={proto:'static',ipaddr:'192.168.123.1',netmask:'255.255.255.0'}
const network={lan,guest:{proto:'static',ipaddr:'192.168.40.1/23'}}
const dhcp={lan:{'.type':'dhcp',interface:'lan',start:'100',limit:'150'}}
const active={address:lan.ipaddr,mask:24}
const runtime={interface:[
 {interface:'lan','ipv4-address':[active]},
 {interface:'wan','ipv4-address':[{address:'192.168.1.100',mask:24}],route:[{target:'0.0.0.0',mask:0},{target:'10.10.0.0',mask:16}]}
]}
let pending={},write,shown,fail,parallel
const calls={
 get:config=>({values:structuredClone(config==='network'?network:dhcp)}),
 dump:()=>runtime,
 changes:()=>({changes:pending}),
 set:(config,section,values)=>{
  write=JSON.parse(JSON.stringify({config,section,values}))
  if(config==='network'&&fail){
   if(parallel)pending.dhcp.push(['set','other','name','concurrent'])
   throw Error('simulated')
  }
  for(const [key,val] of Object.entries(values))(pending[config]??=[]).push(['set',section,key,String(val)])
 },
 revert:config=>{
  delete pending[config]
 }
}
const api=scope.window.tideLanAPI({declare:({method})=>calls[method]},{changes:{renderChangeIndicator:c=>shown=c}})
;(async()=>{
 const old=await api.load()
 const grow=old.preview(lan.ipaddr,23)
 assert.equal(grow.net,'192.168.122.0/23')
 assert.equal(grow.usable,'192.168.122.1 – 192.168.123.254')
 assert.equal(grow.allocation,'192.168.122.100 – 192.168.122.249')
 for(const bad of [0,7,15,24.2,31,32,NaN])await assert.rejects(api.stage(old,lan.ipaddr,bad))
 await assert.rejects(api.stage(old,lan.ipaddr,16),/重叠/)
 await assert.rejects(api.stage(old,lan.ipaddr,25),/DHCP/)
 for(const ip of ['8.8.8.8','172.32.1.1','192.168.1.2','10.10.11.1','192.168.41.1','192.168.123.8','192.168.0.0','10.1.2.255','10.1.2.100','10.1.2.249','10.01.2.1','10.x.0.1','10.1.0.1/8','10.1.256.1','<test>']){
  await assert.rejects(api.stage(old,ip))
 }
 assert.equal(old.preview('172.31.99.1').net,'172.31.99.0/24')
 pending={wireless:[['set','main','key','private']]}
 await assert.rejects(api.stage(old,'192.168.50.1'),/待应用/)
 pending={}
 dhcp.host={'.type':'host',ip:'192.168.123.6'}
 await assert.rejects(api.stage(old,'192.168.50.1'),/静态租约/)
 delete dhcp.host
 lan.proto='dhcp'
 await assert.rejects(api.load())
 lan.proto='static'
 lan.ipaddr=['192.168.123.1/24','172.20.1.1/24']
 await assert.rejects(api.load())
 lan.ipaddr='192.168.122.1'
 await assert.rejects(api.load(),/不一致/)
 active.address=lan.ipaddr
 await assert.rejects(api.stage(old,'192.168.50.1'),/已更改/)
 assert.equal(write,undefined)
 dhcp.pc={'.type':'host',ip:'192.168.122.99'}
 await api.stage(await api.load(),lan.ipaddr,23)
 assert.deepEqual(pending,{network:[['set','lan','netmask','255.255.254.0']]})
 pending={}
 await api.stage(await api.load(),'172.20.8.1',22)
 assert.deepEqual(write.values,{ipaddr:'172.20.8.1',netmask:'255.255.252.0'})
 assert.equal(pending.dhcp[0][3],'172.20.8.99')
 pending={}
 delete dhcp.pc
 await api.stage(await api.load(),'192.168.50.1')
 assert.deepEqual(write,{config:'network',section:'lan',values:{ipaddr:'192.168.50.1'}})
 assert.equal(shown,pending)
 pending={}
 lan.ipaddr=['192.168.122.1/23']
 delete lan.netmask
 active.mask=23
 const cidr=await api.load()
 assert.equal(cidr.preview('192.168.51.1').net,'192.168.50.0/23')
 await api.stage(cidr,'192.168.51.1')
 assert.deepEqual(write.values,{ipaddr:['192.168.51.1/23']})
 pending={}
 dhcp.nas={'.type':'host',ip:'192.168.123.104',mac:'aa:bb:cc:dd:ee:ff'}
 dhcp.tv={'.type':'host',ip:'192.168.122.102'}
 dhcp.guest={'.type':'host',ip:'192.168.40.2'}
 const home=await api.load()
 await assert.rejects(api.stage(home,'192.168.50.1',24),/超出/)
 await api.stage(home,'192.168.122.1',22)
 assert.deepEqual(write.values,{ipaddr:['192.168.122.1/22']})
 assert.equal(pending.dhcp,undefined)
 pending={}
 assert.equal(home.preview('192.168.50.1').moves.length,2)
 await api.stage(home,'192.168.50.1')
 assert.deepEqual(pending.dhcp,[['set','nas','ip','192.168.51.104'],['set','tv','ip','192.168.50.102']])
 pending={}
 dhcp.tv.ip='192.168.123.104'
 await assert.rejects(api.stage(home,'192.168.50.1'),/冲突/)
 dhcp.tv.ip='192.168.50.5'
 await assert.rejects(api.stage(home,'192.168.50.1'),/已有静态/)
 dhcp.tv.ip='192.168.122.10'
 await assert.rejects(api.stage(home,'192.168.50.10'),/冲突/)
 await assert.rejects(api.stage(home,'192.168.50.1'),/已更改/)
 dhcp.tv.ip='192.168.122.102'
 fail=true
 await assert.rejects(api.stage(home,'192.168.50.1'),/已取消/)
 assert.deepEqual(pending,{})
 parallel=true
 await assert.rejects(api.stage(home,'192.168.50.1'),/残留/)
 assert.equal(pending.dhcp.at(-1)[3],'concurrent')
 console.log('Passed subnet checks, conflicts, leases, stale state, scope and CIDR preservation')
})()
