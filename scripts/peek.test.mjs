// Needs the local Worker (npm run db:local, then npm run dev:api) with DISABLE_AUTH_LIMITS=true in apps/api/.dev.vars.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'

const base=process.env.TEST_API_URL??'http://localhost:8787'
async function request(path,{token,method='GET',body,form,status=200}={}){
  const response=await fetch(base+'/api'+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},body:form??(body?JSON.stringify(body):undefined)})
  assert.equal(response.status,status,method+' '+path+' '+await response.clone().text())
  return response.json()
}
const birth=()=>{const day=new Date(Date.now()+100*86400000);return '2008-'+String(day.getUTCMonth()+1).padStart(2,'0')+'-'+String(day.getUTCDate()).padStart(2,'0')}
const create=async name=>{
  const username='u_'+randomUUID().replaceAll('-','').slice(0,16)
  const [firstName,lastName]=name.toLowerCase().split(' ')
  const result=await request('/auth/signup',{method:'POST',body:{firstName,lastName,username,email:randomUUID()+'@example.test',password:'example-passphrase-42',role:'student',dob:birth()},status:201})
  return {...result,username}
}
// Only the first bytes matter to the server: an MP4 starts with a box whose type is "ftyp". The file is 200 KB so it is far past the 8 KB limit that applies to ordinary requests.
const mp4=()=>new Blob([Uint8Array.from([0,0,0,24,0x66,0x74,0x79,0x70,0x69,0x73,0x6f,0x6d,0,0,2,0,0x69,0x73,0x6f,0x6d,0x6d,0x70,0x34,0x31,...new Uint8Array(200000).fill(7)])],{type:'video/mp4'})
const peekForm=({caption='',duration=12,file=mp4(),field='video'}={})=>{
  const form=new FormData()
  form.set('caption',caption)
  form.set('duration',String(duration))
  form.set(field,file,'clip.mp4')
  return form
}
const post=(token,options,status=201)=>request('/peeks',{token,method:'POST',form:peekForm(options),status})

test('a Peek can be posted, is served as video, and rejects bad uploads',async()=>{
  const [ada,bee]=await Promise.all(['Ada One','Bee Two'].map(create))
  const peek=await post(ada.token,{caption:'hello peek @'+bee.username,duration:30})
  assert.equal(peek.caption,'hello peek @'+bee.username)
  assert.equal(peek.author.id,ada.user.id)
  assert.equal(peek.likes,0)
  assert.equal(peek.comments,0)
  const video=await fetch(peek.video)
  assert.equal(video.status,200)
  assert.equal(video.headers.get('content-type'),'video/mp4')
  assert.equal(video.headers.get('accept-ranges'),'bytes')
  await post(ada.token,{duration:31},400)
  await post(ada.token,{duration:0},400)
  await post(ada.token,{duration:Number.NaN},400)
  await post(ada.token,{file:new Blob(['this is not a video at all, just text'],{type:'video/mp4'})},400)
  await post(ada.token,{file:new Blob([new Uint8Array(40)],{type:'image/png'}),field:'video'},400)
  const form=new FormData();form.set('duration','10')
  await request('/peeks',{token:ada.token,method:'POST',form,status:400})
  await request('/peeks',{method:'POST',form:peekForm(),status:401})
  assert.equal((await request('/peeks/'+peek.id,{token:bee.token})).id,peek.id)
  await request('/peeks/'+randomUUID(),{token:bee.token,status:404})
  const mentions=await request('/notifications',{token:bee.token})
  assert.ok(JSON.stringify(mentions).includes('mentioned you in a Peek'),'tagged people are notified')
})

test('the feed puts followed people first, pages without repeats, and hides what you reported',async()=>{
  const [viewer,friend,stranger]=await Promise.all(['Vi Viewer','Fi Friend','Sam Stranger'].map(create))
  await request('/people/'+friend.user.id+'/follow',{token:viewer.token,method:'PUT',body:{active:true}})
  const friendOld=await post(friend.token,{caption:'friend first'})
  await new Promise(resolve=>setTimeout(resolve,15))
  const strangerNew=await post(stranger.token,{caption:'stranger newer'})
  const own=await post(viewer.token,{caption:'mine'})
  const page=await request('/peeks?limit=50',{token:viewer.token})
  const ids=page.items.map(item=>item.id)
  assert.ok(ids.indexOf(friendOld.id)<ids.indexOf(strangerNew.id),'a followed account outranks a newer stranger')
  assert.ok(ids.indexOf(own.id)<ids.indexOf(strangerNew.id),'your own Peeks get the same head start')
  const seen=new Set()
  let next='',pages=0
  do{
    const result=await request('/peeks?limit=2'+(next?'&before='+encodeURIComponent(next):''),{token:viewer.token})
    for(const item of result.items){assert.ok(!seen.has(item.id),'no Peek repeats across pages');seen.add(item.id)}
    next=result.next;pages++
  }while(next&&pages<200)
  assert.ok(seen.has(friendOld.id)&&seen.has(strangerNew.id)&&seen.has(own.id),'paging reaches every Peek')
  await request('/peeks/'+strangerNew.id+'/report',{token:viewer.token,method:'POST',body:{reason:'spam'}})
  const after=await request('/peeks?limit=50',{token:viewer.token})
  assert.ok(!after.items.some(item=>item.id===strangerNew.id),'a reported Peek leaves your feed')
  const others=await request('/peeks?limit=50',{token:friend.token})
  assert.ok(others.items.some(item=>item.id===strangerNew.id),'other people still see it')
})

test('likes and comments count, and only the right people can remove comments',async()=>{
  const [author,fan,bystander]=await Promise.all(['Al Author','Fay Fan','Bo Bystander'].map(create))
  const peek=await post(author.token,{caption:'react to me'})
  assert.deepEqual(await request('/peeks/'+peek.id+'/like',{token:fan.token,method:'PUT',body:{active:true}}),{likes:1,liked:true})
  assert.deepEqual(await request('/peeks/'+peek.id+'/like',{token:fan.token,method:'PUT',body:{active:true}}),{likes:1,liked:true},'liking twice is still one like')
  assert.deepEqual(await request('/peeks/'+peek.id+'/like',{token:bystander.token,method:'PUT',body:{active:true}}),{likes:2,liked:true})
  assert.deepEqual(await request('/peeks/'+peek.id+'/like',{token:fan.token,method:'PUT',body:{active:false}}),{likes:1,liked:false})
  await request('/peeks/'+peek.id+'/like',{token:fan.token,method:'PUT',body:{active:'yes'},status:400})
  await request('/peeks/'+randomUUID()+'/like',{token:fan.token,method:'PUT',body:{active:true},status:404})
  const asFan=await request('/peeks/'+peek.id,{token:fan.token})
  assert.equal(asFan.liked,false)
  assert.equal((await request('/peeks/'+peek.id,{token:bystander.token})).liked,true)

  await request('/peeks/'+peek.id+'/comments',{token:fan.token,method:'POST',body:{body:'   '},status:400})
  const first=await request('/peeks/'+peek.id+'/comments',{token:fan.token,method:'POST',body:{body:'so good'},status:201})
  const second=await request('/peeks/'+peek.id+'/comments',{token:bystander.token,method:'POST',body:{body:'agreed',parentId:first.id},status:201})
  assert.equal(first.author.id,fan.user.id)
  assert.equal(second.parentId,first.id)
  const path='/peeks/'+peek.id+'/comments'
  const like={token:author.token,method:'PUT',body:{active:true}}
  const action=path+'/'+first.id+'/like'
  assert.deepEqual(await request(action,like),{likes:1,liked:true})
  assert.deepEqual(await request(action,like),{likes:1,liked:true})
  assert.equal((await request(path,{token:fan.token}))[0].liked,false)
  const other=await post(fan.token,{caption:'another Peek'})
  const unrelated='/peeks/'+other.id+'/comments'
  await request(unrelated+'/'+first.id+'/like',{...like,status:404})
  await request(unrelated,{token:author.token,method:'POST',body:{body:'wrong Peek',parentId:first.id},status:404})
  const list=await request('/peeks/'+peek.id+'/comments',{token:author.token})
  assert.equal(list[0].liked,true)
  assert.equal(list[0].likes,1)
  assert.equal(list[1].parentId,first.id)
  assert.deepEqual(await request(action,{...like,body:{active:false}}),{likes:0,liked:false})
  assert.deepEqual(list.map(item=>item.body),['so good','agreed'])
  assert.equal((await request('/peeks/'+peek.id,{token:author.token})).comments,2)
  await request('/peeks/'+peek.id+'/comments/'+first.id,{token:bystander.token,method:'DELETE',status:404})
  await request('/peeks/'+peek.id+'/comments/'+first.id,{token:fan.token,method:'DELETE'})
  assert.equal((await request(path,{token:fan.token}))[0].parentId,undefined)
  await request('/peeks/'+peek.id+'/comments/'+second.id,{token:author.token,method:'DELETE'})
  assert.equal((await request('/peeks/'+peek.id+'/comments',{token:author.token})).length,0)
  const told=JSON.stringify(await request('/notifications',{token:author.token}))
  assert.ok(told.includes('liked your Peek')&&told.includes('commented on your Peek'),'the author is notified')
})

test('reports need a reason, cannot target your own Peek, and only the author can delete',async()=>{
  const [author,other]=await Promise.all(['Ann Author','Ola Other'].map(create))
  const peek=await post(author.token,{caption:'delete me'})
  await request('/peeks/'+peek.id+'/report',{token:other.token,method:'POST',body:{reason:'because'},status:400})
  await request('/peeks/'+peek.id+'/report',{token:other.token,method:'POST',body:{},status:400})
  await request('/peeks/'+peek.id+'/report',{token:author.token,method:'POST',body:{reason:'spam'},status:400})
  await request('/peeks/'+randomUUID()+'/report',{token:other.token,method:'POST',body:{reason:'spam'},status:404})
  await request('/peeks/'+peek.id+'/report',{token:other.token,method:'POST',body:{reason:'harassment'}})
  await request('/peeks/'+peek.id+'/report',{token:other.token,method:'POST',body:{reason:'harassment'}})
  await request('/admin/peek-reports',{token:other.token,status:403})
  await request('/peeks/'+peek.id,{token:other.token,method:'DELETE',status:404})
  assert.equal((await fetch(peek.video)).status,200,'a refused delete leaves the video')
  await request('/peeks/'+peek.id+'/comments',{token:other.token,method:'POST',body:{body:'bye'},status:201})
  await request('/peeks/'+peek.id,{token:author.token,method:'DELETE'})
  await request('/peeks/'+peek.id,{token:author.token,status:404})
  await request('/peeks/'+peek.id+'/comments',{token:author.token}).then(list=>assert.deepEqual(list,[]))
  assert.equal((await fetch(peek.video)).status,404,'the video file is removed with the Peek')
  assert.ok(!(await request('/peeks?limit=50',{token:other.token})).items.some(item=>item.id===peek.id))
})

test('a person can post ten Peeks a day',async()=>{
  const poster=await create('Pat Poster')
  for(let index=0;index<10;index++)await post(poster.token,{caption:'clip '+index})
  const refused=await request('/peeks',{token:poster.token,method:'POST',form:peekForm(),status:429})
  assert.match(refused.error,/10 Peeks a day/)
})
