/* Run the actual adapter in isolation from any router. */
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const adapter=fs.readFileSync('packages/luci-theme-tide/htdocs/luci-static/tide/wifi.js','utf8')
const owner='02:00:00:00:AA:01',guest='02:00:00:00:BB:02',existing='02:00:00:00:CC:03'
function fixture({peer='192.168.1.100',readonly=false}={}){
 const scope={window:{},document:{getElementById:()=>({dataset:{peer}})}}
 vm.runInNewContext(adapter,scope)
 const writes=[],seen=[]
 const config={'.type':'wifi-iface',device:'radio1',mode:'ap',network:'lan',ssid:'Home',macfilter:'deny',maclist:[existing]}
 const state={pending:{},config,writes,seen,station:true,ssid:'Home'}
 const hosts=async()=>({
  [owner]:{name:'my device',ipaddrs:['192.168.1.100']},
  [guest]:{name:'<test>',ipaddrs:['192.168.1.200']},
  [existing]:{name:'offline',ipaddrs:['192.168.1.201']}
 })
 const rpc={declare:({object,method,reject})=>async(...args)=>{
  assert(reject)
  switch(object+'.'+method){
   case 'luci-rpc.getWirelessDevices':return {...(state.second?{radio0:{interfaces:[{section:'ap0',ifname:'phy0-ap0',config:{mode:'ap'},iwinfo:{ssid:state.second.ssid,frequency:2412}}]}}:{}),radio1:{interfaces:[{section:'@wifi-iface[0]',ifname:'phy1-ap0',config:{mode:'ap'},iwinfo:{ssid:state.ssid,frequency:5180}}]}}
   case 'iwinfo.assoclist':
    if(args[0]==='phy0-ap0')return {results:[]}
    assert.equal(args[0],'phy1-ap0')
    if(state.noSignal)throw Error('Radio inaccessible')
    return {results:[{mac:owner},...(state.station?[{mac:guest.toLowerCase(),signal:-61}]:[])]}
   case 'uci.get':assert.deepEqual(args,['wireless','wifi-iface']);return {values:{cfg001:config,...(state.second?{ap0:state.second}:{}),...state.extra}}
   case 'uci.changes':return {changes:state.pending}
   case 'uci.set':case 'uci.delete':
    if(state.fail||state.failSecond&&args[1]==='ap0')throw Error('Write failed')
    writes.push([method,...JSON.parse(JSON.stringify(args))])
    state.pending={wireless:[['set','cfg001','macfilter','deny']]}
    return 0
   default:throw Error('Unexpected call '+object+'.'+method)
  }
 }}
 const ui={changes:{renderChangeIndicator:c=>seen.push(c),displayChanges:()=>seen.push('review')}}
 const wifi=scope.window.tideWifi(rpc,ui,{satisfied:true,readonly},hosts)
 state.read=async()=>wifi.read(await hosts(),true)
 state.stage=wifi.stage
 return state
}
;(async()=>{
 const f=fixture()
 const first=await f.read()
 assert.equal(first.onlineCount,2)
 assert.equal(first.clients[2].wifi,undefined)
 assert.equal(first.clients[0].self,true)
 assert.equal(first.clients[1].name,'<test>')
 assert.equal(first.clients[1].link,'5 GHz')
 assert.equal(first.blocked.length,1)
 await assert.rejects(f.stage(first.clients[0]))
 await assert.rejects(f.stage(first.clients[2]))
 assert.equal(f.writes.length,0)
 const target=first.clients[1]
 const review=await f.stage(target)
 assert.deepEqual(f.writes,[['set','wireless','cfg001',{macfilter:'deny',maclist:[existing,guest]}]])
 assert.equal(f.seen.length,1)
 review()
 assert.equal(f.seen[1],'review')
 await assert.rejects(f.stage(target))
 assert.equal(f.writes.length,1)
 for(const [key,value] of [['macfilter','allow'],['macfile','/external'],['macfilter',''],['device','radio0'],['mode','sta'],['maclist',['bad']]]){
  const t=fixture()
  t.config[key]=value
  await assert.rejects(t.stage(target))
  assert.equal(t.writes.length,0)
 }
 for(const t of [fixture({readonly:true}),fixture({peer:''}),fixture({peer:'192.168.1.200'}),fixture({peer:'10.0.0.1'})]){
  await assert.rejects(t.stage(target))
  assert.equal(t.writes.length,0)
 }
 for(const other of [{pending:{firewall:[[]]}},{ssid:'Another'},{station:false},{noSignal:true},{fail:true}]){
  const t=Object.assign(fixture(),other)
  await assert.rejects(t.stage(target))
  assert.equal(t.writes.length,0)
 }
 const newList=fixture()
 delete newList.config.macfilter;delete newList.config.maclist
 await assert.rejects(newList.stage(target))
 await newList.stage((await newList.read()).clients[1])
 assert.deepEqual(newList.writes,[['set','wireless','cfg001',{macfilter:'deny',maclist:[guest]}]])
 const last=fixture()
 await last.stage((await last.read()).blocked[0])
 assert.deepEqual(last.writes,[['delete','wireless','cfg001',['maclist','macfilter']]])
 const multiple=fixture()
 multiple.config.maclist.push(guest)
 await multiple.stage((await multiple.read()).blocked[0])
 assert.deepEqual(multiple.writes,[['set','wireless','cfg001',{macfilter:'deny',maclist:[guest]}]])
 const pair=fixture()
 pair.second={...pair.config,device:'radio0',ssid:'Home-2.4G',maclist:[],macfilter:''}
 const both=(await pair.read()).clients[1]
 assert.equal(both.excluded,'')
 pair.second.network='guest'
 await assert.rejects(pair.stage(both))
 assert.equal(pair.writes.length,0)
 const changed=(await pair.read()).clients[1]
 pair.second.macfilter='allow'
 await assert.rejects(pair.stage(changed))
 assert.equal((await pair.read()).clients[1].excluded,'Home-2.4G')
 pair.second.macfilter=''
 await pair.stage(changed)
 assert.deepEqual(pair.writes,[['set','wireless','cfg001',{macfilter:'deny',maclist:[existing,guest]}],['set','wireless','ap0',{macfilter:'deny',maclist:[guest]}]])
 const multi=fixture()
 multi.extra={
  guest:{...multi.config,ssid:'Guests',network:'guest',macfilter:'',maclist:[]},
  iot:{...multi.config,ssid:'IoT',network:'iot',device:'radio0',disabled:'1'},
  sta:{...multi.config,mode:'sta'},mesh:{...multi.config,mode:'mesh'},
  allow:{...multi.config,ssid:'Allow only',macfilter:'allow'},
  file:{...multi.config,ssid:'External',macfile:'/etc/list'}
 }
 const online=(await multi.read()).clients[1]
 assert.equal(online.excluded,'Allow only、External')
 await multi.stage(online)
 assert.deepEqual(multi.writes.map(row=>row[2]),['cfg001','guest','iot'])
 assert.deepEqual(multi.writes[2][3].maclist,[existing,guest])
 const old=fixture()
 old.extra={guest:{...old.config,ssid:'Guest',network:'guest',maclist:[],macfilter:''}}
 const entry=(await old.read()).blocked[0]
 assert(entry.extend)
 assert.equal(entry.coverage,'部分 Wi-Fi')
 await old.stage(entry,true)
 assert.deepEqual(old.writes,[['set','wireless','guest',{macfilter:'deny',maclist:[existing]}]])
 const protectedSelf=fixture()
 protectedSelf.config.maclist=[owner]
 protectedSelf.extra=old.extra
 await assert.rejects(protectedSelf.stage((await protectedSelf.read()).blocked[0],true))
 assert.equal(protectedSelf.writes.length,0)
 const changes=fixture()
 const before=(await changes.read()).clients[1]
 changes.extra=old.extra
 await assert.rejects(changes.stage(before))
 assert.equal(changes.writes.length,0)
 const undo=fixture()
 undo.second={...undo.config,device:'radio0'}
 const merged=(await undo.read()).blocked
 assert.equal(merged.length,1)
 assert.equal(merged[0].coverage,'全部 Wi-Fi')
 await undo.stage(merged[0])
 assert.equal(undo.writes.length,2)
 assert(undo.writes.every(w=>w[0]==='delete'))
 const partial=fixture()
 partial.second={...partial.config,device:'radio0'}
 partial.failSecond=true
 await assert.rejects(partial.stage((await partial.read()).clients[1]),/撤销/)
 assert.equal(partial.writes.length,1)
 assert.equal(partial.seen.length,1)
 console.log('Passed Wi-Fi lookup, staged changes, scope limits, self, read-only, conflict, and unblock tests')
})()
