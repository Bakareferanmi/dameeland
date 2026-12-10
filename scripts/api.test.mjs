// Local runs: put DISABLE_AUTH_LIMITS=true in apps/api/.dev.vars so many signups do not hit the sign-in rate limit. Never set it in production.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFile} from 'node:fs/promises'

const base=process.env.TEST_API_URL??'http://localhost:8787'
async function request(path,{token,method='GET',body,form,status=200}={}){
  const response=await fetch(base+'/api'+path,{
    method,
    headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},
    body:form??(body?JSON.stringify(body):undefined),
  })
  assert.equal(response.status,status,method+' '+path+' '+(response.ok?'':await response.clone().text()))
  return response.json()
}
const birthOn=offset=>{
  const day=new Date(Date.now()+offset*86400000)
  return '2008-'+String(day.getUTCMonth()+1).padStart(2,'0')+'-'+String(day.getUTCDate()).padStart(2,'0')
}
const create=async(name,role='student')=>{
  const email=randomUUID()+'@example.test'
  const password='example-passphrase-42'
  const [firstName,lastName]=name.toLowerCase().split(' ')
  const username='u_'+randomUUID().replaceAll('-','').slice(0,16)
  const result=await request('/auth/signup',{method:'POST',body:{firstName,lastName,username,email,password,role,dob:birthOn(100)},status:201})
  return {...result,email,password,username}
}
const oneMessage=socket=>new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(new Error('Timed out waiting for Durable Object broadcast')),5000)
  socket.addEventListener('message',event=>{clearTimeout(timer);resolve(JSON.parse(event.data))},{once:true})
})
const socketTicket=async(path,token)=>(await request(path+'-ticket',{token,method:'POST'})).ticket
const openSocket=(path,token,origin,ticket)=>new Promise(async(resolve,reject)=>{
  const socket=new WebSocket(base.replace(/^http/,'ws')+'/api'+path,{
    protocols:['dameeland','ticket.'+(ticket??await socketTicket(path,token))],
    headers:origin?{Origin:origin}:{},
  })
  const timer=setTimeout(()=>{socket.close();reject(new Error('WebSocket handshake timed out'))},5000)
  socket.addEventListener('open',()=>{clearTimeout(timer);resolve(socket)},{once:true})
  socket.addEventListener('error',()=>{clearTimeout(timer);reject(new Error('WebSocket handshake failed'))},{once:true})
})
test('profile edits, lesson progress, and shared post lookup use saved account data',async()=>{
  const account=await create('Dameen Test')
  const visitor=await create('Dameen Visitor')
  const token=account.token
  const bio='📚'.repeat(50)
  const profile={name:'Dameen Updated',bio}
  await request('/me/profile',{token,method:'PUT',body:{...profile,bio:bio+'!'},status:400})
  const saved=await request('/me/profile',{token,method:'PUT',body:profile})
  assert.equal(saved.name,profile.name)
  assert.equal(saved.username,account.username)
  assert.equal((await request('/people/'+account.user.id,{token:visitor.token})).bio,bio)
  const lesson='/me/lessons/quadratics'
  await request(lesson,{token,method:'PUT',body:{answer:1},status:400})
  await request(lesson,{token,method:'PUT',body:{answers:[1,1,0,0,0]},status:400})
  await request(lesson,{token,method:'PUT',body:{answers:[0,0,1]},status:400})
  assert.deepEqual(await request('/me/lessons',{token}),[])
  // Four of five correct is enough to pass; saving twice is harmless.
  for(let attempt=0;attempt<2;attempt++)await request(lesson,{token,method:'PUT',body:{answers:[0,0,1,2,0]}})
  assert.deepEqual(await request('/me/lessons',{token}),['quadratics'])
  assert.deepEqual(await request('/me/lessons',{token:visitor.token}),[])
  // Earlier app versions send a single answer to the first question.
  await request('/me/lessons/percentages',{token:visitor.token,method:'PUT',body:{answer:1}})
  assert.deepEqual(await request('/me/lessons',{token:visitor.token}),['percentages'])
  const form=new FormData()
  form.append('body','A post opened from a shared link')
  const post=await request('/posts',{token,method:'POST',form,status:201})
  const path='/posts/'+post.id
  await request(path,{status:401})
  assert.equal((await request(path,{token:visitor.token})).id,post.id)
})
test('a group with recent messages stays at the top of the chat list even with many unused direct chats',async()=>{
  const owner=await create('Group Owner'),friend=await create('Group Friend')
  const group=await request('/groups',{token:owner.token,method:'POST',body:{name:'Study Group',members:[friend.user.id]},status:201})
  await request('/rooms/'+group.id+'/messages',{token:friend.token,method:'POST',body:{body:'latest group message'},status:201})
  // Opening a chat from someone's profile creates a room even if nothing is ever sent in it.
  for(let index=0;index<25;index++){
    const other=await create('Empty Chat '+index)
    await request('/rooms',{token:owner.token,method:'POST',body:{target:other.user.id}})
  }
  const first=await request('/rooms?paged=1',{token:owner.token})
  assert.equal(first.items[0].id,group.id,'the group with the newest message is first')
  assert.equal(first.items.length,20)
  const all=await request('/rooms',{token:owner.token})
  assert.equal(all.findIndex(room=>room.id===group.id),0)
  const messages=await request('/rooms/'+group.id+'/messages?paged=1',{token:owner.token})
  assert.equal(messages.items.length,1)
})
test('graded practice sessions are saved per subject and cannot be forged',async()=>{
  const account=await create('Practice Taker')
  const token=account.token
  await request('/me/practice',{status:401})
  assert.deepEqual(await request('/me/practice',{token}),[])
  const post=body=>request('/me/practice',{token,method:'POST',body,status:400})
  await post({topic:'Nonsense',answers:[{id:'quadratics:0',answer:0}]})
  await post({topic:'Physics',answers:[{id:'quadratics:0',answer:0}]})
  await post({topic:'Mathematics',answers:[{id:'quadratics:0',answer:0},{id:'quadratics:0',answer:0}]})
  await post({topic:'Mathematics',answers:[{id:'missing:0',answer:0}]})
  await post({topic:'Mathematics',answers:[]})
  const mixed=await request('/me/practice',{token,method:'POST',body:{topic:'Mixed',answers:[{id:'quadratics:0',answer:0},{id:'speed:0',answer:2},{id:'speed:1',answer:2}]}})
  assert.deepEqual(mixed,{correct:2,total:3})
  const stats=(await request('/me/practice',{token})).sort((a,b)=>a.subject.localeCompare(b.subject))
  assert.deepEqual(stats,[{subject:'Mathematics',correct:1,total:1,sessions:1},{subject:'Physics',correct:1,total:2,sessions:1}])
})
test('username cooldown, public preview, presence, and personal analytics',async()=>{
  const account=await create('Profile Owner')
  const other=await create('Another User')
  const current=account.username
  const updated='new_'+randomUUID().replaceAll('-','').slice(0,12)
  const token=account.token
  assert.equal((await request('/public/profiles/'+current)).username,current)
  const changed=await request('/me/username',{token,method:'PUT',body:{username:updated}})
  assert.equal(changed.username,updated)
  assert.ok(Date.parse(changed.usernameNextChangeAt)>Date.now()+2*86400000)
  await request('/public/profiles/'+current,{status:404})
  assert.equal((await request('/public/profiles/'+updated)).id,account.user.id)
  await request('/me/username',{token:other.token,method:'PUT',body:{username:updated},status:409})
  await request('/me/username',{token,method:'PUT',body:{username:'next_'+updated},status:429})
  await request('/me/presence',{token,method:'PUT',body:{online:true}})
  assert.equal((await request('/people/'+account.user.id+'/presence',{token:other.token})).online,true)
  const analytics=await request('/me/analytics',{token})
  assert.deepEqual(analytics,{posts:0,followers:0,following:0,likes:0,reposts:0,comments:0,invites:0})
  await request('/me/presence',{token,method:'PUT',body:{online:false}})
  assert.equal((await request('/people/'+account.user.id+'/presence',{token:other.token})).online,false)
})
test('public search only lists profiles and posts their owners opted in',async()=>{
  const owner=await create('Search Owner')
  const visitor=await create('Search Visitor')
  const token=owner.token
  const profile='/public/profiles/'+owner.username
  const sitemap=async(section,status=200)=>{
    const response=await fetch(base+'/api/public/sitemap'+(section?'?section='+section:''))
    assert.equal(response.status,status)
    if(response.ok)assert.match(response.headers.get('Content-Type'),/application\/xml/)
    return response.text()
  }
  const setProfile=searchPublic=>request('/me/profile',{token,method:'PUT',body:{name:'Search Owner',bio:'My short bio',searchPublic}})
  const setPost=(id,searchPublic,accessToken=token,status=200)=>request('/posts/'+id+'/search-visibility',{token:accessToken,method:'PUT',body:{searchPublic},status})
  assert.equal((await request(profile)).searchPublic,false)
  assert.match(await sitemap(),/<sitemapindex/)
  assert.match(await sitemap('site'),/<loc>https:\/\/dameen\.app\/about\/<\/loc>/)
  await sitemap('profiles-0',404)
  const privatePost=await request('/posts',{token,method:'POST',body:{body:'Members only'},status:201})
  assert.equal((await request('/public/posts/'+privatePost.id)).searchPublic,false)
  await setPost(privatePost.id,true,visitor.token,404)
  assert.equal((await request('/public/posts/'+privatePost.id)).searchPublic,false)

  assert.equal((await setProfile(true)).searchPublic,true)
  assert.equal((await setProfile(undefined)).searchPublic,true)
  assert.equal((await request('/me',{token})).searchPublic,true)
  assert.match(await sitemap(),/section=profiles-1/)
  const profileUrls=await sitemap('profiles-1')
  assert.ok(profileUrls.includes('/u/'+owner.username))
  assert.ok(!profileUrls.includes('/u/'+visitor.username))

  const form=new FormData()
  form.append('body','Visible <text> and media')
  form.append('searchPublic','true')
  form.append('image',new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jA5sAAAAASUVORK5CYII=','base64')],{type:'image/png'}),'photo.png')
  const post=await request('/posts',{token,method:'POST',form,status:201})
  assert.equal((await request('/posts/'+post.id,{token:visitor.token})).searchPublic,true)
  const published=await request('/public/posts/'+post.id)
  assert.equal(published.body,'Visible <text> and media')
  assert.equal(published.username,owner.username)
  assert.equal(published.email,undefined)
  assert.equal(published.comments,undefined)
  assert.equal((await fetch(published.media)).status,200)
  assert.match(await sitemap(),/section=posts-1/)
  const postUrls=await sitemap('posts-1')
  assert.ok(postUrls.includes('/p/'+post.id))
  assert.ok(!postUrls.includes('/p/'+privatePost.id))

  assert.equal((await setPost(post.id,false)).searchPublic,false)
  assert.equal((await request('/public/posts/'+post.id)).searchPublic,false)
  assert.equal((await fetch(published.media)).status,404)
  assert.equal((await request('/posts/'+post.id,{token:visitor.token})).body,published.body)
  assert.equal((await setProfile(false)).searchPublic,false)
  assert.equal((await request(profile)).searchPublic,false)
  await setPost(privatePost.id,true)
  assert.equal((await request('/public/posts/'+privatePost.id)).body,'Members only')
  assert.ok(!(await sitemap('posts-1')).includes('/p/'+post.id))
})
test('API preflight allows both production sites and rejects unknown origins',async()=>{
  for(const origin of ['https://dameen.app','https://dameeland.pages.dev','https://untrusted.example']){
    const response=await fetch(base+'/api/health',{
      method:'OPTIONS',
      headers:{Origin:origin,'Access-Control-Request-Method':'GET','Access-Control-Request-Headers':'Authorization'},
    })
    assert.equal(response.status,204)
    assert.equal(response.headers.get('Access-Control-Allow-Origin'),origin==='https://untrusted.example'?null:origin)
  }
})
test('chat WebSockets allow both production sites and native clients',async()=>{
  const ada=await create('Ada Qa')
  const tobi=await create('Tobi Qa')
  const room=await request('/rooms',{token:ada.token,method:'POST',body:{target:tobi.user.id}})
  const path='/rooms/'+room.id+'/socket'
  await assert.rejects(openSocket(path,tobi.token,'https://untrusted.example'),/handshake failed/)
  // Phone apps send the API's own address as their Origin.
  for(const origin of ['https://dameen.app','https://dameeland.pages.dev',undefined,base]){
    const socket=await openSocket(path,tobi.token,origin)
    socket.close()
  }
  // Tickets are single use, bound to one room, and the session token itself is not accepted in their place.
  const used=await socketTicket(path,tobi.token)
  ;(await openSocket(path,tobi.token,undefined,used)).close()
  await assert.rejects(openSocket(path,tobi.token,undefined,used),/handshake failed/)
  await assert.rejects(openSocket(path,tobi.token,undefined,tobi.token),/handshake failed/)
  const otherRoom=await request('/rooms',{token:tobi.token,method:'POST',body:{target:(await create('Third Qa')).user.id}})
  await assert.rejects(openSocket(path,tobi.token,undefined,await socketTicket('/rooms/'+otherRoom.id+'/socket',tobi.token)),/handshake failed/)
  const outsider=await create('Out Sider')
  await request(path+'-ticket',{token:outsider.token,method:'POST',status:404})
  await request(path+'-ticket',{method:'POST',status:401})
})
test('typing hints reach the other person in the room, never echo back, and ignore unknown states',async()=>{
  const ada=await create('Ada Typist')
  const tobi=await create('Tobi Typist')
  const room=await request('/rooms',{token:ada.token,method:'POST',body:{target:tobi.user.id}})
  const path='/rooms/'+room.id+'/socket'
  const sender=await openSocket(path,ada.token)
  const listener=await openSocket(path,tobi.token)
  const echoes=[]
  sender.addEventListener('message',event=>echoes.push(event.data))
  let heard=oneMessage(listener)
  sender.send(JSON.stringify({type:'typing',state:'shouting'}))
  sender.send(JSON.stringify({type:'typing',state:'typing'}))
  assert.deepEqual(await heard,{type:'typing',user:ada.user.id,state:'typing'})
  // Stopping is never held back, even right after the previous hint.
  heard=oneMessage(listener)
  sender.send(JSON.stringify({type:'typing',state:'idle'}))
  assert.deepEqual(await heard,{type:'typing',user:ada.user.id,state:'idle'})
  // Switching straight from typing to recording is not held back either.
  heard=oneMessage(listener)
  sender.send(JSON.stringify({type:'typing',state:'typing'}))
  assert.deepEqual(await heard,{type:'typing',user:ada.user.id,state:'typing'})
  heard=oneMessage(listener)
  sender.send(JSON.stringify({type:'typing',state:'recording'}))
  assert.deepEqual(await heard,{type:'typing',user:ada.user.id,state:'recording'})
  assert.deepEqual(echoes,[])
  sender.close()
  listener.close()
})
test('message read receipts and call invitations work outside an open chat',async()=>{
  const caller=await create('Call Sender')
  const callee=await create('Call Receiver')
  const stranger=await create('Call Stranger')
  const room=await request('/rooms',{token:caller.token,method:'POST',body:{target:callee.user.id}})
  const sent=await request('/rooms/'+room.id+'/messages',{token:caller.token,method:'POST',body:{body:'Hello'},status:201})
  assert.equal(sent.readAt,undefined)
  assert.equal((await request('/rooms/'+room.id+'/messages',{token:caller.token}))[0].readAt,undefined)
  await request('/rooms/'+room.id+'/read',{token:stranger.token,method:'PUT',status:404})
  const receipt=await request('/rooms/'+room.id+'/read',{token:callee.token,method:'PUT'})
  assert.deepEqual(receipt.ids,[sent.id])
  assert.ok(Date.parse((await request('/rooms/'+room.id+'/messages',{token:caller.token}))[0].readAt))
  assert.deepEqual((await request('/rooms/'+room.id+'/read',{token:callee.token,method:'PUT'})).ids,[])

  const id=randomUUID().replaceAll('-','')
  const signal={kind:'offer',id,video:true,sdp:'v=0\r\n'}
  await request('/rooms/'+room.id+'/calls',{token:stranger.token,method:'POST',body:{signal},status:404})
  await request('/rooms/'+room.id+'/calls',{token:caller.token,method:'POST',body:{signal},status:201})
  const incoming=(await request('/calls/incoming',{token:callee.token})).find(item=>item.id===id)
  assert.equal(incoming.person.id,caller.user.id)
  assert.equal(incoming.video,true)
  assert.equal(incoming.offer,signal.sdp)
  assert.equal((await request('/calls/'+id,{token:caller.token})).state,'offered')
  await request('/calls/'+id,{token:stranger.token,status:404})
  const notificationPage=await request('/notifications',{token:callee.token})
  const callNotice=notificationPage.items.find(item=>item.entityId==='call:'+id)
  assert.equal(callNotice.kind,'call')
  assert.equal((await request('/notifications/'+callNotice.id,{token:callee.token})).entityId,'call:'+id)
  await request('/notifications/'+callNotice.id,{token:stranger.token,status:404})
  assert.ok(notificationPage.items.length<=12)
  assert.ok(notificationPage.nextCursor===null||typeof notificationPage.nextCursor==='string')
  await request('/notifications?cursor=invalid',{token:callee.token,status:400})
  await request('/calls/'+id+'/ringing',{token:caller.token,method:'PUT',status:404})
  await request('/calls/'+id+'/ringing',{token:callee.token,method:'PUT'})
  assert.equal((await request('/calls/'+id,{token:caller.token})).state,'ringing')
  const answer={kind:'answer',id,sdp:'v=0\r\n'}
  await request('/calls/'+id+'/answer',{token:callee.token,method:'PUT',body:{signal:answer}})
  assert.equal((await request('/calls/'+id,{token:caller.token})).answer,answer.sdp)
  await request('/calls/'+id+'/connected',{token:caller.token,method:'PUT'})
  assert.ok(Date.parse((await request('/calls/'+id,{token:callee.token})).connectedAt))
  await request('/calls/'+id+'/end',{token:callee.token,method:'PUT'})
  assert.equal((await request('/calls/'+id,{token:caller.token})).state,'ended')
  const completed=(await request('/rooms/'+room.id+'/messages',{token:caller.token})).find(item=>item.call?.id===id)
  assert.equal(completed.call.outcome,'completed')
  assert.equal(completed.call.video,true)
  assert.ok(completed.call.durationSeconds>=0)
  const missedId=randomUUID().replaceAll('-','')
  await request('/rooms/'+room.id+'/calls',{token:caller.token,method:'POST',body:{signal:{...signal,id:missedId,video:false}},status:201})
  await request('/calls/'+missedId+'/end',{token:caller.token,method:'PUT'})
  const missed=(await request('/rooms/'+room.id+'/messages',{token:callee.token})).find(item=>item.call?.id===missedId)
  assert.equal(missed.call.outcome,'missed')
  assert.equal(missed.body,'Missed voice call')
  assert.equal((await request('/rooms',{token:callee.token})).find(item=>item.id===room.id).lastActivity,'Missed voice call')
  assert.equal((await request('/rooms',{token:caller.token})).find(item=>item.id===room.id).lastActivity,'No answer')
  assert.deepEqual(await request('/calls/incoming',{token:callee.token}),[])
})
test('local Worker persists accounts, social activity, media, and private realtime chat',async()=>{
  await request('/health')
  await request('/feed',{status:401})
  await request('/auth/signup',{method:'POST',body:{firstName:'Ada',username:'incomplete',email:'incomplete@example.test',password:'example-passphrase-42'},status:400})
  const dobSignup={firstName:'Dob',lastName:'Check',username:'dob_'+randomUUID().replaceAll('-','').slice(0,12),email:randomUUID()+'@example.test',password:'example-passphrase-42'}
  for(const dob of [undefined,'','2008-13-01','2008-02-30','1899-12-31','2999-01-01','15/05/2008',20080515])
    assert.match((await request('/auth/signup',{method:'POST',body:{...dobSignup,dob},status:400})).error,/date of birth/i)
  const dobAccount=await request('/auth/signup',{method:'POST',body:{...dobSignup,dob:'2008-05-15'},status:201})
  assert.equal(dobAccount.user.dob,'2008-05-15')
  assert.equal(dobAccount.user.birthday,'05-15')
  if(process.env.TEST_GOOGLE_START==='1'){
    const start=await request('/google/start',{method:'POST',body:{role:'tech'}})
    const url=new URL(start.url)
    assert.equal(url.origin,'https://accounts.google.com')
    assert.equal(url.searchParams.get('state'),start.state)
    assert.equal(url.searchParams.get('code_challenge_method'),'S256')
    const payload={state:start.state,exchange:start.exchange}
    assert.deepEqual(await request('/google/exchange',{method:'POST',body:payload,status:202}),{pending:true})
    await request('/google/exchange',{method:'POST',body:{...payload,exchange:'0'.repeat(64)},status:410})
    const cancelled=await fetch(base+'/api/google/callback?error=access_denied&state='+start.state)
    assert.equal(cancelled.status,400)
    await request('/google/exchange',{method:'POST',body:payload,status:400})
  }else{
    await request('/google/start',{method:'POST',body:{role:'student'},status:503})
  }
  const ada=await create('Ada Qa')
  assert.equal(ada.user.name,'Ada Qa')
  assert.equal(ada.user.username,ada.username)
  assert.deepEqual(await request('/auth/username?username='+ada.username.toUpperCase()),{available:false})
  assert.deepEqual(await request('/auth/username?username=unused_'+randomUUID().slice(0,8)),{available:true})
  await request('/auth/username?username=a!',{status:400})
  const duplicate=await request('/auth/signup',{method:'POST',body:{firstName:'Other',lastName:'User',username:ada.username.toUpperCase(),email:randomUUID()+'@example.test',password:ada.password,dob:birthOn(100)},status:409})
  assert.equal(duplicate.error,'That username is taken.')
  const tobi=await create('Tobi QA','tech')
  const outsider=await create('Outside QA')
  assert.equal(tobi.user.role,'student')
  assert.equal(tobi.user.verified,false)
  assert.equal(tobi.user.isAdmin,false)
  await request('/admin/overview',{status:401})
  await request('/admin/overview',{token:tobi.token,status:403})
  await request('/admin/accounts',{token:tobi.token,status:403})
  await request('/admin/accounts/'+tobi.user.id,{token:tobi.token,method:'PUT',body:{role:'tech',verified:true},status:403})
  if(process.env.TEST_ADMIN_TOKEN){
    const token=process.env.TEST_ADMIN_TOKEN
    assert.equal((await request('/me',{token})).isAdmin,true)
    const matches=await request('/admin/accounts?q='+tobi.username,{token})
    assert.deepEqual(matches.accounts.map(account=>account.person.id),[tobi.user.id])
    const change=(role,verified)=>request('/admin/accounts/'+tobi.user.id,{token,method:'PUT',body:{role,verified}})
    const initial=await request('/admin/overview',{token})
    assert.ok(initial.users>=3&&initial.newUsers>=3&&initial.activeUsers>=3)
    assert.ok(initial.activity.some(item=>item.kind==='signup'&&item.id===tobi.user.id))
    const promoted=await change('tech',false)
    assert.equal(promoted.person.role,'tech')
    assert.equal(promoted.person.verified,true)
    assert.equal((await request('/me',{token:tobi.token})).verified,true)
    assert.equal((await request('/admin/overview',{token})).techUsers,initial.techUsers+1)
    assert.equal((await change('student',true)).person.verified,true)
    assert.equal((await change('student',false)).person.verified,false)
    const gold=await request('/admin/accounts/'+tobi.user.id,{token,method:'PUT',body:{role:'student',verified:false,teacher:true}})
    assert.equal(gold.person.teacher,true)
    assert.equal(gold.person.detail,'Teacher')
    assert.equal((await request('/me',{token:tobi.token})).teacher,true)
    assert.equal((await change('student',false)).person.teacher,true)
    await request('/admin/accounts/'+tobi.user.id,{token,method:'PUT',body:{role:'student',verified:false,teacher:'yes'},status:400})
    assert.ok((await request('/admin/overview',{token})).teacherUsers>=1)
    assert.equal((await request('/admin/accounts/'+tobi.user.id,{token,method:'PUT',body:{role:'student',verified:false,teacher:false}})).person.teacher,false)
  }
  await request('/admin/accounts/'+tobi.user.id,{token:tobi.token,method:'PUT',body:{role:'student',verified:false,teacher:true},status:403})
  await request('/auth/signup',{method:'POST',body:{...ada,firstName:'Ada',lastName:'QA',dob:birthOn(100)},status:409})
  await request('/auth/login',{method:'POST',body:{email:ada.email,password:'incorrect passphrase'},status:401})
  const login=await request('/auth/login',{method:'POST',body:ada})
  assert.equal((await request('/me',{token:login.token})).id,ada.user.id)
  assert.notEqual(login.token,ada.token)

  const byUsername=await request('/auth/login',{method:'POST',body:{identifier:'@'+ada.username.toUpperCase(),password:ada.password}})
  assert.equal(byUsername.user.id,ada.user.id)
  await request('/auth/login',{method:'POST',body:{identifier:ada.username,password:'incorrect passphrase'},status:401})
  if(process.env.TEST_RECOVERY_UNCONFIGURED==='1')await request('/auth/recovery/request',{method:'POST',body:{email:ada.email,kind:'password'},status:503})
  const recoveryCode=process.env.TEST_RECOVERY_CODE
  if(recoveryCode){
    const email='recovery@example.test'
    const password='new-recovery-passphrase'
    const reset={email,code:recoveryCode.toUpperCase(),password}
    await request('/auth/recovery/reset',{method:'POST',body:{...reset,email:ada.email},status:400})
    await request('/auth/recovery/reset',{method:'POST',body:reset})
    await request('/auth/recovery/reset',{method:'POST',body:reset,status:400})
    await request('/me',{token:process.env.TEST_RECOVERY_SESSION,status:401})
    const recovered=await request('/auth/login',{method:'POST',body:{identifier:'recovery_qa',password}})
    assert.equal(recovered.user.username,'recovery_qa')
  }

  const file=await readFile(new URL('../packages/core/assets/dameeland-logo.png',import.meta.url))
  const photoForm=()=>{const form=new FormData();form.append('image',new Blob([file],{type:'image/png'}),'profile.png');return form}
  await request('/me/photos/avatar',{method:'PUT',form:photoForm(),status:401})
  await request('/me/photos/avatar',{token:ada.token,method:'PUT',body:{image:'not a file'},status:400})
  const avatar=await request('/me/photos/avatar',{token:ada.token,method:'PUT',form:photoForm()})
  const covered=await request('/me/photos/cover',{token:ada.token,method:'PUT',form:photoForm()})
  assert.equal(covered.avatar,avatar.avatar)
  assert.ok(covered.cover)
  assert.deepEqual(Buffer.from(await (await fetch(covered.cover)).arrayBuffer()),file)
  const replaced=await request('/me/photos/avatar',{token:ada.token,method:'PUT',form:photoForm()})
  assert.notEqual(replaced.avatar,avatar.avatar)
  assert.equal((await fetch(avatar.avatar)).status,404)
  assert.equal((await request('/me',{token:ada.token})).avatar,replaced.avatar)
  const form=new FormData()
  form.append('body','Maths notes from the local test')
  form.append('image',new Blob([file],{type:'image/png'}),'notes.png')
  const post=await request('/posts',{token:ada.token,method:'POST',form,status:201})
  assert.equal((await request('/feed?following=1',{token:tobi.token})).some(p=>p.id===post.id),false)
  const followPath='/people/'+ada.user.id+'/follow'
  const adaStats=followPath+'-stats'
  const tobiStats='/people/'+tobi.user.id+'/follow-stats'
  assert.deepEqual(await request(adaStats,{token:tobi.token}),{followers:0,following:0,followedByViewer:false,followsViewer:false})
  await request(adaStats,{status:401})
  await request('/stories',{status:401})
  await request('/stories',{token:ada.token,method:'POST',body:{text:'   '},status:400})
  const story=await request('/stories',{token:ada.token,method:'POST',body:{text:'Study session after school'},status:201})
  assert.equal(Date.parse(story.expires)-Date.parse(story.created),12*60*60*1000)
  const photoStoryForm=new FormData()
  photoStoryForm.append('text','Notes')
  photoStoryForm.append('image',new Blob([file],{type:'image/png'}),'story.png')
  // Accounts without a verified badge can only have one story at a time.
  await request('/stories',{token:ada.token,method:'POST',form:photoStoryForm,status:429})
  const photoStory=await request('/stories',{token:tobi.token,method:'POST',form:photoStoryForm,status:201})
  assert.deepEqual(Buffer.from(await (await fetch(photoStory.image)).arrayBuffer()),file)
  assert.deepEqual((await request('/stories',{token:tobi.token})).filter(group=>group.author.id===ada.user.id),[])
  const ownStories=await request('/stories',{token:ada.token})
  assert.equal(ownStories[0].author.id,ada.user.id)
  assert.equal(ownStories[0].stories.length,1)
  await request('/people/missing/follow-stats',{token:tobi.token,status:404})
  await request(followPath,{token:tobi.token,method:'PUT',body:{active:true}})
  assert.equal((await request('/people?q='+ada.username,{token:tobi.token})).find(person=>person.id===ada.user.id).followsViewer,false)
  await request('/people/'+tobi.user.id+'/follow',{token:ada.token,method:'PUT',body:{active:true}})
  assert.equal((await request(tobiStats,{token:ada.token})).followsViewer,true)
  assert.equal((await request('/people?q='+tobi.username,{token:ada.token})).find(person=>person.id===tobi.user.id).followsViewer,true)
  await request('/people/'+tobi.user.id+'/follow',{token:ada.token,method:'PUT',body:{active:false}})
  const seen=await request('/stories',{token:tobi.token})
  assert.deepEqual(seen.find(group=>group.author.id===ada.user.id)?.stories.map(item=>item.id),[story.id])
  const storyPath='/stories/'+ada.user.id+'/'+story.id+'/like'
  assert.deepEqual(await request(storyPath,{token:tobi.token,method:'PUT',body:{active:true}}),{likes:1,liked:true})
  assert.equal((await request('/stories',{token:tobi.token})).find(group=>group.author.id===ada.user.id).stories[0].liked,true)
  assert.deepEqual(await request(storyPath,{token:tobi.token,method:'PUT',body:{active:false}}),{likes:0,liked:false})
  await request('/stories/'+story.id,{token:tobi.token,method:'DELETE',status:404})
  await request('/stories/'+photoStory.id,{token:tobi.token,method:'DELETE'})
  assert.equal((await fetch(photoStory.image)).status,404)
  assert.deepEqual((await request('/stories',{token:tobi.token})).find(group=>group.author.id===ada.user.id)?.stories.map(item=>item.id),[story.id])
  await request('/stories/'+story.id,{token:ada.token,method:'DELETE'})
  assert.deepEqual((await request('/stories',{token:tobi.token})).filter(group=>group.author.id===ada.user.id),[])
  const followers=await request('/people/'+ada.user.id+'/connections/followers',{token:tobi.token})
  assert.deepEqual(followers.people.map(person=>person.id),[tobi.user.id])
  const followingList=await request('/people/'+tobi.user.id+'/connections/following',{token:tobi.token})
  assert.equal(followingList.people[0].avatar,replaced.avatar)
  assert.equal(followingList.nextCursor,null)
  assert.deepEqual((await request('/people/'+tobi.user.id+'/connections/following?cursor='+ada.user.id,{token:tobi.token})).people,[])
  const active=(await request('/feed?following=1',{token:tobi.token})).find(p=>p.id===post.id)
  const image=await fetch(active.media)
  assert.equal(image.headers.get('content-type'),'image/png')
  assert.deepEqual(Buffer.from(await image.arrayBuffer()),file)
  assert.ok((await request('/people?q=Ada%20QA',{token:tobi.token})).some(p=>p.id===ada.user.id&&p.following))
  await request(followPath,{token:tobi.token,method:'PUT',body:{active:true}})
  assert.deepEqual(await request(adaStats,{token:tobi.token}),{followers:1,following:0,followedByViewer:true,followsViewer:false})
  assert.deepEqual(await request(tobiStats,{token:tobi.token}),{followers:0,following:1,followedByViewer:false,followsViewer:false})
  await request(followPath,{token:tobi.token,method:'PUT',body:{active:false}})
  assert.deepEqual(await request(adaStats,{token:tobi.token}),{followers:0,following:0,followedByViewer:false,followsViewer:false})
  assert.equal((await request(tobiStats,{token:tobi.token})).following,0)
  const postPath='/posts/'+post.id
  for(let attempt=0;attempt<2;attempt++) await request(postPath+'/like',{token:tobi.token,method:'PUT',body:{active:true}})
  await request(postPath+'/repost',{token:tobi.token,method:'PUT',body:{active:true}})
  const comment=await request(postPath+'/comments',{token:tobi.token,method:'POST',body:{body:'This helped!'},status:201})
  const updated=(await request('/feed',{token:tobi.token})).find(p=>p.id===post.id)
  assert.deepEqual([updated.likes,updated.comments,updated.reposts,updated.liked],[1,1,1,true])
  assert.equal((await request(postPath+'/comments',{token:ada.token}))[0].id,comment.id)
  const reply=await request(postPath+'/comments',{token:ada.token,method:'POST',body:{body:'Glad it helped',parentId:comment.id},status:201})
  assert.equal(reply.parentId,comment.id)
  assert.equal(reply.replyTo,tobi.username)
  const replyNotice=(await request('/notifications',{token:tobi.token})).items.find(item=>item.entityId==='comment:'+post.id+':'+comment.id)
  assert.equal(replyNotice.kind,'comment')
  await request('/notifications/'+replyNotice.id+'/read',{token:tobi.token,method:'PUT'})
  assert.equal((await request('/notifications',{token:tobi.token})).items.find(item=>item.id===replyNotice.id).read,true)
  assert.deepEqual(await request('/comments/'+reply.id+'/like',{token:tobi.token,method:'PUT',body:{active:true}}),{likes:1,liked:true})
  assert.equal((await request(postPath+'/comments',{token:tobi.token})).find(item=>item.id===reply.id).liked,true)
  assert.deepEqual(await request('/comments/'+reply.id+'/like',{token:tobi.token,method:'PUT',body:{active:false}}),{likes:0,liked:false})
  await request(postPath+'/comments',{token:ada.token,method:'POST',body:{body:'Invalid parent',parentId:'missing'},status:404})

  const commentsPath=postPath+'/comments'
  const gif=await request(commentsPath,{token:tobi.token,method:'POST',body:{gif:'cheer'},status:201})
  const sticker=await request(commentsPath,{token:tobi.token,method:'POST',body:{body:'Nice work',sticker:'nice'},status:201})
  const commentPhotoForm=new FormData()
  commentPhotoForm.set('image',new Blob([file],{type:'image/png'}),'comment.png')
  const photo=await request(commentsPath,{token:tobi.token,method:'POST',form:commentPhotoForm,status:201})
  await request(commentsPath,{token:tobi.token,method:'POST',body:{gif:'__proto__'},status:400})
  await request(commentsPath,{token:tobi.token,method:'POST',body:{gif:'cheer',sticker:'nice'},status:400})
  await request(commentsPath,{token:tobi.token,method:'POST',body:{body:' '},status:400})
  await request('/posts/missing/comments',{token:tobi.token,method:'POST',form:commentPhotoForm,status:404})
  const stored=await request(commentsPath,{token:ada.token})
  assert.deepEqual(stored.find(item=>item.id===gif.id).attachment,{kind:'gif',id:'cheer'})
  assert.deepEqual(stored.find(item=>item.id===sticker.id).attachment,{kind:'sticker',id:'nice'})
  assert.deepEqual(stored.find(item=>item.id===photo.id).attachment,photo.attachment)
  assert.equal(stored.find(item=>item.id===photo.id).author.id,tobi.user.id)
  const commentImage=await fetch(photo.attachment.url)
  assert.equal(commentImage.headers.get('content-type'),'image/png')
  assert.deepEqual(Buffer.from(await commentImage.arrayBuffer()),file)
  assert.equal((await request('/feed',{token:tobi.token})).find(item=>item.id===post.id).comments,5)

  if(process.env.TEST_ADMIN_TOKEN){
    const token=process.env.TEST_ADMIN_TOKEN
    const current=await request('/admin/overview',{token})
    const monthly=await request('/admin/overview?days=30',{token})
    assert.equal(current.series.length,7)
    assert.equal(monthly.series.length,30)
    assert.equal(current.series.at(-1).day,new Date(current.updatedAt).toISOString().slice(0,10))
    assert.ok(current.series.reduce((sum,day)=>sum+day.likes,0)>=1)
    assert.ok(current.series.reduce((sum,day)=>sum+day.reposts,0)>=1)
    assert.ok(current.series.reduce((sum,day)=>sum+day.comments,0)>=4)
    await request(postPath+'/like',{token:tobi.token,method:'PUT',body:{active:false}})
    const refreshed=await request('/admin/overview',{token})
    assert.equal(refreshed.likes,current.likes-1)
    assert.equal(refreshed.series.reduce((sum,day)=>sum+day.likes,0),current.series.reduce((sum,day)=>sum+day.likes,0)-1)
  }

  const room=await request('/rooms',{token:ada.token,method:'POST',body:{target:tobi.user.id}})
  assert.equal((await request('/rooms',{token:tobi.token,method:'POST',body:{target:ada.user.id}})).id,room.id)
  const roomPath='/rooms/'+room.id
  await request(roomPath+'/messages',{token:outsider.token,status:404})
  await request(roomPath+'/messages',{token:outsider.token,method:'POST',body:{body:'intrusion'},status:404})
  const socket=await openSocket(roomPath+'/socket',tobi.token)
  try{
    const event=oneMessage(socket)
    const message=await request(roomPath+'/messages',{token:ada.token,method:'POST',body:{body:'Ready for the quiz?'},status:201})
    assert.equal((await event).id,message.id)
    assert.equal((await request(roomPath+'/messages',{token:tobi.token}))[0].body,'Ready for the quiz?')
  }finally{socket.close()}
  // Chat media is private: only the signed link the server hands to room members works, and it cannot be edited or reused for another file.
  const chatForm=()=>{const form=new FormData();form.append('image',new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jA5sAAAAASUVORK5CYII=','base64')],{type:'image/png'}),'chat.png');return form}
  const sentImage=await request(roomPath+'/messages',{token:ada.token,method:'POST',form:chatForm(),status:201})
  const signed=new URL(sentImage.chatMedia.url)
  assert.ok(signed.searchParams.get('sig')&&signed.searchParams.get('exp'),'chat media link is signed')
  assert.equal((await fetch(signed)).status,200)
  assert.match((await fetch(signed)).headers.get('Cache-Control'),/private/)
  const bare=new URL(signed);bare.search=''
  assert.equal((await fetch(bare)).status,404)
  const forged=new URL(signed);forged.searchParams.set('sig','0'.repeat(32))
  assert.equal((await fetch(forged)).status,404)
  const stretched=new URL(signed);stretched.searchParams.set('exp',String(Number(signed.searchParams.get('exp'))+86400000))
  assert.equal((await fetch(stretched)).status,404)
  const listedImage=(await request(roomPath+'/messages',{token:tobi.token})).find(item=>item.id===sentImage.id)
  assert.equal((await fetch(listedImage.chatMedia.url)).status,200)
  // Video and audio are checked by their first bytes, not by the type the client declares.
  const avForm=(field,bytes,type,name)=>{const form=new FormData();form.append(field,new Blob([bytes],{type}),name);return form}
  const mp4=Buffer.concat([Buffer.from([0,0,0,24]),Buffer.from('ftypmp42'),Buffer.alloc(16)])
  await request(roomPath+'/messages',{token:ada.token,method:'POST',form:avForm('video',Buffer.from('<script>alert(1)</script>'),'video/mp4','x.mp4'),status:400})
  await request(roomPath+'/messages',{token:ada.token,method:'POST',form:avForm('audio',Buffer.from('<html></html>'),'audio/webm','x.webm'),status:400})
  await request(roomPath+'/messages',{token:ada.token,method:'POST',form:avForm('video',Buffer.from('ID3'+'x'.repeat(30)),'video/mp4','x.mp4'),status:400})
  const sentVideo=await request(roomPath+'/messages',{token:ada.token,method:'POST',form:avForm('video',mp4,'video/x-made-up','clip.mp4'),status:201})
  assert.equal((await fetch(sentVideo.chatMedia.url)).headers.get('Content-Type'),'video/mp4')
  // Browsers always ask for video with a Range header and reject the reply if Content-Range is malformed, so check each range form.
  for(const [asked,expected,length] of [['bytes=0-9','bytes 0-9/'+mp4.length,10],['bytes=0-','bytes 0-'+(mp4.length-1)+'/'+mp4.length,mp4.length],['bytes=10-','bytes 10-'+(mp4.length-1)+'/'+mp4.length,mp4.length-10],['bytes=-5','bytes '+(mp4.length-5)+'-'+(mp4.length-1)+'/'+mp4.length,5]]){
    const ranged=await fetch(sentVideo.chatMedia.url,{headers:{Range:asked}})
    assert.equal(ranged.status,206,asked)
    assert.equal(ranged.headers.get('Content-Range'),expected,asked)
    assert.equal((await ranged.arrayBuffer()).byteLength,length,asked)
  }
  const sentVoice=await request(roomPath+'/messages',{token:ada.token,method:'POST',form:avForm('audio',Buffer.from([0x1a,0x45,0xdf,0xa3,...Buffer.alloc(24)]),'audio/webm;codecs=opus','voice.webm'),status:201})
  assert.equal((await fetch(sentVoice.chatMedia.url)).headers.get('Content-Type'),'audio/webm')
  const caller=await openSocket(roomPath+'/socket',ada.token)
  const callee=await openSocket(roomPath+'/socket',tobi.token)
  try{
    const id='testcall123456'
    const offer={kind:'offer',id,video:true,sdp:'v=0\r\n'}
    const incoming=oneMessage(callee)
    caller.send(JSON.stringify({type:'call',signal:offer}))
    assert.deepEqual(await incoming,{type:'call',signal:offer})
    const answer={kind:'answer',id,sdp:'v=0\r\n'}
    const accepted=oneMessage(caller)
    callee.send(JSON.stringify({type:'call',signal:answer}))
    assert.deepEqual(await accepted,{type:'call',signal:answer})
    const ended=oneMessage(callee)
    caller.send(JSON.stringify({type:'call',signal:{kind:'end',id}}))
    assert.deepEqual(await ended,{type:'call',signal:{kind:'end',id}})
  }finally{caller.close();callee.close()}
  await request('/logout',{token:login.token,method:'POST'})
  await request('/me',{token:login.token,status:401})
  // Birthdays: only month and day are visible to other people, and a wish is a message sent once a year.
  assert.equal((await request('/me',{token:ada.token})).dob,birthOn(100))
  const peopleView=await request('/people/'+ada.user.id+'/follow-stats',{token:tobi.token})
  assert.equal(peopleView.dob,undefined)
  await request('/me/birthday',{token:ada.token,method:'PUT',body:{dob:'2008-02-30'},status:400})
  const today=birthOn(0)
  assert.equal((await request('/me/birthday',{token:ada.token,method:'PUT',body:{dob:today}})).dob,today)
  await request(followPath,{token:tobi.token,method:'PUT',body:{active:true}})
  const listed=await request('/birthdays',{token:tobi.token})
  const entry=listed.find(item=>item.person.id===ada.user.id)
  assert.equal(entry.wished,false)
  assert.equal(entry.person.birthday,today.slice(5))
  assert.equal(entry.person.dob,undefined)
  await request('/people/'+tobi.user.id+'/birthday-wish',{token:ada.token,method:'POST',status:400})
  await request('/people/'+ada.user.id+'/birthday-wish',{token:ada.token,method:'POST',status:404})
  const wish=await request('/people/'+ada.user.id+'/birthday-wish',{token:tobi.token,method:'POST',status:201})
  await request('/people/'+ada.user.id+'/birthday-wish',{token:tobi.token,method:'POST',status:409})
  assert.equal((await request('/birthdays',{token:tobi.token})).find(item=>item.person.id===ada.user.id).wished,true)
  const wishMessages=await request('/rooms/'+wish.room+'/messages',{token:ada.token})
  assert.match(wishMessages.at(-1).body,/^Happy birthday, Ada/)
})

test('feed pages with a before cursor and people search ranks shortlisted accounts',async()=>{
  const author=await create('Pager Author')
  const reader=await create('Pager Reader')
  const ids=[]
  for(const text of ['one','two','three']){
    ids.push((await request('/posts',{token:author.token,method:'POST',body:{body:text},status:201})).id)
    await new Promise(done=>setTimeout(done,5))
  }
  const first=await request('/feed?limit=2',{token:reader.token})
  assert.equal(first.length,2)
  const older=await request('/feed?limit=2&before='+first.at(-1).createdAt,{token:reader.token})
  assert.ok(older.every(post=>post.createdAt<first.at(-1).createdAt))
  assert.ok(!older.some(post=>first.some(seen=>seen.id===post.id)))
  const found=await request('/people?q='+encodeURIComponent(author.username),{token:reader.token})
  assert.ok(found.some(person=>person.id===author.user.id))
  assert.ok(!found.some(person=>person.id===reader.user.id))
})
