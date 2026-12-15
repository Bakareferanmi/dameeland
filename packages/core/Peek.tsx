import {CommentAction} from './Comments'
import React,{useCallback,useEffect,useRef,useState} from 'react'
import {ActivityIndicator,FlatList,Modal,Platform,Pressable,ScrollView,View} from 'react-native'
import {peekCaptionMax,peekReportReasons,peekVideoLimit,verifiedPeekVideoLimit,type Peek,type PeekComment,type PeekPage,type PeekReportReason,type Person} from './index'
import {Avatar,Button,Copy,Field,Icon,IconButton,LinkedText,displayHandle,row,spread,useDesign} from './ui'

type Call=<T,>(path:string,options?:RequestInit)=>Promise<T>
type Viewable={item:unknown;isViewable:boolean}
type PeekMedia={name:string;uri:string;data:Blob|{uri:string;name:string;type:string};kind?:'image'|'video'|'audio';duration?:number}
/** Full-bleed looping video. The web build uses a <video> element; the phone app passes its own player. */
export type ReelPlayer=React.ComponentType<{uri:string;active:boolean;paused:boolean;muted:boolean;onError?:()=>void}>
type Props={
  call:Call; user:Person; verified:boolean; demo:boolean; focusId?:string
  pickMedia?:()=>Promise<PeekMedia|null>; pickCamera?:(options?:{maxDuration?:number})=>Promise<PeekMedia|null>
  renderReel?:ReelPlayer; share?:(url:string,details?:{title:string;message:string})=>Promise<void>
  notify:(message:string,kind?:'error')=>void; fail:(error:unknown)=>void; onProfile?:(person:Person)=>void
}
const white='#FFFFFF'
const shade='#00000066'
export const peekLink=(id:string)=>'https://dameen.app/?peek='+encodeURIComponent(id)
const reasonLabel:Record<PeekReportReason,string>={spam:'Spam or scam',inappropriate:'Inappropriate content',harassment:'Bullying or harassment',other:'Something else'}
const count=(value:number)=>value>=1e6?(value/1e6).toFixed(1).replace(/\.0$/,'')+'M':value>=1e3?(value/1e3).toFixed(1).replace(/\.0$/,'')+'K':String(value)

function WebReel({uri,active,paused,muted,onError}:React.ComponentProps<ReelPlayer>){
  const ref=useRef<HTMLVideoElement|null>(null)
  useEffect(()=>{if(ref.current)ref.current.muted=muted},[muted])
  useEffect(()=>{
    const video=ref.current
    if(!video)return
    if(active&&!paused){
      // A browser may refuse sound before the person has tapped anything. Fall back to muted playback rather than a frozen video.
      void video.play().catch(()=>{if(!video.muted){video.muted=true;void video.play().catch(()=>{})}})
    }else{video.pause();if(!active)video.currentTime=0}
  },[active,paused])
  return React.createElement('video',{ref,src:uri,loop:true,playsInline:true,muted,preload:active?'auto':'metadata',onError,'aria-hidden':true,
    style:{width:'100%',height:'100%',objectFit:'cover',backgroundColor:'#000',display:'block'}})
}

function Sheet({title,onClose,children}:{title:string;onClose:()=>void;children:React.ReactNode}){
  const {theme}=useDesign()
  return <Modal visible transparent animationType="slide" onRequestClose={onClose}>
    <View style={{flex:1,justifyContent:'flex-end',backgroundColor:'#000000AA'}}>
      <Pressable accessibilityRole="button" accessibilityLabel={'Close '+title} style={{flex:1}} onPress={onClose}/>
      <View accessibilityLabel={title} style={{width:'100%',maxWidth:560,alignSelf:'center',maxHeight:'82%',backgroundColor:theme.card,borderTopLeftRadius:22,borderTopRightRadius:22,padding:16,gap:12}}>
        <View style={spread}><Copy weight={800} size={18}>{title}</Copy><IconButton name="close" label={'Close '+title} onPress={onClose}/></View>
        {children}
      </View>
    </View>
  </Modal>
}

function CommentsSheet({peek,me,call,fail,onClose,onCount}:{peek:Peek;me:Person;call:Call;fail:(error:unknown)=>void;onClose:()=>void;onCount:(delta:number)=>void}){
  const {theme}=useDesign()
  const callRef=useRef(call);callRef.current=call
  const failRef=useRef(fail);failRef.current=fail
  const [reply,setReply]=useState<PeekComment|null>(null)
  const [pending,setPending]=useState<Set<string>>(new Set())
  const [items,setItems]=useState<PeekComment[]|null>(null)
  const [draft,setDraft]=useState('')
  const [busy,setBusy]=useState(false)
  useEffect(()=>{
    let alive=true
    callRef.current<PeekComment[]>('/peeks/'+peek.id+'/comments').then(list=>{if(alive)setItems(list)}).catch(error=>{if(alive){setItems([]);failRef.current(error)}})
    return ()=>{alive=false}
  },[peek.id])
  const post=async()=>{
    const body=draft.trim()
    if(!body||busy||!items)return
    setBusy(true)
    try{
      const saved=await call<PeekComment>('/peeks/'+peek.id+'/comments',{method:'POST',body:JSON.stringify({body,parentId:reply?.id})})
      setItems(list=>[...(list??[]),saved]);setDraft('');setReply(null);onCount(1)
    }catch(error){fail(error)}finally{setBusy(false)}
  }
  const like=async(item:PeekComment)=>{
    if(pending.has(item.id))return
    setPending(ids=>new Set(ids).add(item.id))
    try{
      const result=await call<{likes:number;liked:boolean}>('/peeks/'+peek.id+'/comments/'+item.id+'/like',{method:'PUT',body:JSON.stringify({active:!item.liked})})
      setItems(list=>list?.map(entry=>entry.id===item.id?{...entry,...result}:entry)??null)
    }catch(error){fail(error)}
    finally{setPending(ids=>{const next=new Set(ids);next.delete(item.id);return next})}
  }
  const remove=async(item:PeekComment)=>{
    try{
      await call('/peeks/'+peek.id+'/comments/'+item.id,{method:'DELETE'})
      setItems(list=>(list??[]).filter(entry=>entry.id!==item.id).map(entry=>entry.parentId===item.id?{...entry,parentId:undefined,replyTo:undefined}:entry))
      setReply(current=>current?.id===item.id?null:current)
      onCount(-1)
    }
    catch(error){fail(error)}
  }
  return <Sheet title="Comments" onClose={onClose}>
    {items===null?<ActivityIndicator color={theme.purple}/>:items.length===0?<Copy color={theme.muted}>No comments yet. Be the first.</Copy>
      :<ScrollView style={{maxHeight:340}} keyboardShouldPersistTaps="handled" contentContainerStyle={{gap:14}}>
        {items.map(item=><View key={item.id} style={{...row,alignItems:'flex-start',marginLeft:item.parentId?24:0}}>
          <Avatar person={item.author} size={34}/>
          <View style={{flex:1,minWidth:0,gap:2}}>
            <Copy size={12} weight={800}>{displayHandle(item.author)}</Copy>
            {item.replyTo&&<Copy size={12} color={theme.muted}>Replying to {item.replyTo}</Copy>}
            <LinkedText>{item.body}</LinkedText>
            <View style={{...row,gap:2,marginLeft:-10,flexWrap:'wrap'}}>
              <CommentAction icon={item.liked?'heartOn':'heart'} label={item.liked?'Unlike comment':'Like comment'} count={item.likes} active={item.liked} pressed={item.liked} disabled={pending.has(item.id)} onPress={()=>void like(item)}/>
              <CommentAction icon="cm" label={'Reply to '+displayHandle(item.author)} text="Reply" disabled={busy} onPress={()=>setReply(item)}/>
              {(item.author.id===me.id||peek.author.id===me.id)&&<Pressable accessibilityRole="button" accessibilityLabel={'Delete comment by '+displayHandle(item.author)} onPress={()=>void remove(item)} style={{minHeight:32,justifyContent:'center'}}><Copy size={12} weight={700} color={theme.muted}>Delete</Copy></Pressable>}
            </View>
          </View>
        </View>)}
      </ScrollView>}
    {reply&&<View style={spread}>
      <Copy size={13} color={theme.purple}>Replying to {displayHandle(reply.author)}</Copy>
      <Pressable accessibilityRole="button" disabled={busy} onPress={()=>setReply(null)} style={{padding:8}}><Copy>Cancel reply</Copy></Pressable>
    </View>}
    <Field label={reply?'Add a reply':'Add a comment'} value={draft} onChangeText={setDraft} maxLength={500} placeholder="Say something nice" returnKeyType="send" onSubmitEditing={()=>void post()}/>
    <Button label={busy?'Posting…':reply?'Post reply':'Post comment'} disabled={busy||!items||!draft.trim()} onPress={()=>void post()}/>
  </Sheet>
}

function ShareSheet({peek,call,share,notify,fail,onClose}:{peek:Peek;call:Call;share?:Props['share'];notify:Props['notify'];fail:Props['fail'];onClose:()=>void}){
  const {theme}=useDesign()
  const callRef=useRef(call);callRef.current=call
  const [rooms,setRooms]=useState<{id:string;person:Person}[]|null>(null)
  const [busy,setBusy]=useState(false)
  const link=peekLink(peek.id)
  useEffect(()=>{
    let alive=true
    callRef.current<{id:string;person:Person}[]>('/rooms').then(list=>{if(alive)setRooms(list)}).catch(()=>{if(alive)setRooms([])})
    return ()=>{alive=false}
  },[])
  const send=async(room:{id:string;person:Person})=>{
    if(busy)return
    setBusy(true)
    try{
      await call('/rooms/'+room.id+'/messages',{method:'POST',body:JSON.stringify({body:'Watch this Peek by '+displayHandle(peek.author)+' on dameen: '+link})})
      notify('Sent to '+(room.person.group?room.person.name:displayHandle(room.person)));onClose()
    }catch(error){fail(error)}finally{setBusy(false)}
  }
  return <Sheet title="Share Peek" onClose={onClose}>
    {share&&<Button label="Share link" leading="sh" variant="secondary" disabled={busy} onPress={()=>{void share(link,{title:'Peek by '+displayHandle(peek.author),message:'Watch this Peek on dameen'}).then(()=>onClose()).catch(fail)}}/>}
    <Copy weight={800}>Send in a chat</Copy>
    {rooms===null?<ActivityIndicator color={theme.purple}/>:rooms.length===0?<Copy color={theme.muted}>You have no chats yet. Start one from Messages, or use Share link.</Copy>
      :<ScrollView style={{maxHeight:300}} contentContainerStyle={{gap:8}}>{rooms.slice(0,30).map(room=><Button key={room.id} label={room.person.group?room.person.name:displayHandle(room.person)} variant="secondary" leading="send" disabled={busy} onPress={()=>void send(room)}/>)}</ScrollView>}
  </Sheet>
}

function MoreSheet({peek,own,call,notify,fail,onClose,onGone}:{peek:Peek;own:boolean;call:Call;notify:Props['notify'];fail:Props['fail'];onClose:()=>void;onGone:()=>void}){
  const {theme}=useDesign()
  const [step,setStep]=useState<'menu'|'delete'|'report'>('menu')
  const [busy,setBusy]=useState(false)
  const run=async(work:()=>Promise<unknown>,done:string)=>{
    if(busy)return
    setBusy(true)
    try{await work();notify(done);onGone()}catch(error){fail(error)}finally{setBusy(false)}
  }
  if(step==='delete')return <Sheet title="Delete this Peek?" onClose={onClose}>
    <Copy color={theme.muted}>The video, its likes and its comments are removed for everyone. This can’t be undone.</Copy>
    <Button label={busy?'Deleting…':'Delete Peek'} variant="danger" disabled={busy} onPress={()=>void run(()=>call('/peeks/'+peek.id,{method:'DELETE'}),'Peek deleted.')}/>
    <Button label="Keep it" variant="secondary" onPress={onClose}/>
  </Sheet>
  if(step==='report')return <Sheet title="Report this Peek" onClose={onClose}>
    <Copy color={theme.muted}>It will be hidden from your feed and sent to an admin to review. Why are you reporting it?</Copy>
    {peekReportReasons.map(reason=><Button key={reason} label={reasonLabel[reason]} variant="secondary" disabled={busy} onPress={()=>void run(()=>call('/peeks/'+peek.id+'/report',{method:'POST',body:JSON.stringify({reason})}),'Thanks. This Peek is hidden and has been reported.')}/>)}
  </Sheet>
  return <Sheet title="Peek options" onClose={onClose}>
    {own?<Button label="Delete Peek" variant="danger" onPress={()=>setStep('delete')}/>:<Button label="Report Peek" variant="secondary" onPress={()=>setStep('report')}/>}
    <Button label="Cancel" variant="plain" onPress={onClose}/>
  </Sheet>
}

function CreateSheet({call,verified,pickMedia,pickCamera,notify,fail,onClose,onPosted}:{call:Call;verified:boolean;pickMedia?:Props['pickMedia'];pickCamera?:Props['pickCamera'];notify:Props['notify'];fail:Props['fail'];onClose:()=>void;onPosted:(peek:Peek)=>void}){
  const {theme}=useDesign()
  const limit=verified?verifiedPeekVideoLimit:peekVideoLimit
  const [media,setMedia]=useState<PeekMedia|null>(null)
  const [caption,setCaption]=useState('')
  const [busy,setBusy]=useState(false)
  const choose=async(source:'gallery'|'camera')=>{
    try{
      const picked=await (source==='camera'?pickCamera?.({maxDuration:limit}):pickMedia?.())
      if(!picked)return
      if(picked.kind!=='video')return notify('Peeks are videos. Choose a video.','error')
      if(!picked.duration||picked.duration>limit+.25)return notify('Peeks can be up to '+limit+' seconds'+(verified?'.':'. Verified accounts get '+verifiedPeekVideoLimit+'.'),'error')
      setMedia(picked)
    }catch(error){fail(error)}
  }
  const post=async()=>{
    if(!media||busy)return
    setBusy(true)
    try{
      const form=new FormData()
      form.append('caption',caption.trim())
      form.append('duration',String(media.duration))
      if(media.data instanceof Blob)form.append('video',media.data,media.name)
      else form.append('video',media.data as unknown as Blob)
      const peek=await call<Peek>('/peeks',{method:'POST',body:form})
      notify('Your Peek is live.');onPosted(peek)
    }catch(error){fail(error)}finally{setBusy(false)}
  }
  return <Sheet title="New Peek" onClose={busy?()=>{}:onClose}>
    <Copy color={theme.muted}>Short videos up to {limit} seconds.{verified?'':' Verified accounts can post '+verifiedPeekVideoLimit+'.'}</Copy>
    {media&&<View style={{...row,padding:12,borderRadius:14,backgroundColor:theme.chip}}><Icon name="vid" color={theme.purple}/><View style={{flex:1}}><Copy weight={800}>Video ready</Copy><Copy size={12} color={theme.muted}>{Math.round(media.duration??0)} seconds</Copy></View></View>}
    <View style={{...row,flexWrap:'wrap'}}>
      {pickMedia&&<Button label={media?'Choose another':'Choose video'} leading="image" variant="secondary" disabled={busy} onPress={()=>void choose('gallery')}/>}
      {pickCamera&&<Button label="Record" leading="vid" variant="secondary" disabled={busy} onPress={()=>void choose('camera')}/>}
    </View>
    {!pickMedia&&!pickCamera&&<Copy color={theme.muted}>This device can’t pick videos.</Copy>}
    <Field label="Caption" value={caption} onChangeText={setCaption} maxLength={peekCaptionMax} placeholder="Say something. @mention a friend" multiline/>
    <Button label={busy?'Posting…':'Post Peek'} disabled={!media||busy} onPress={()=>void post()}/>
  </Sheet>
}

function PeekItem({peek,height,active,near,paused,muted,own,Reel,onTap,onLike,onComments,onShare,onMore,onCreate,onProfile}:{
  peek:Peek;height:number;active:boolean;near:boolean;paused:boolean;muted:boolean;own:boolean;Reel?:ReelPlayer
  onTap:()=>void;onLike:()=>void;onComments:()=>void;onShare:()=>void;onMore:()=>void;onCreate:()=>void;onProfile?:()=>void
}){
  const [broken,setBroken]=useState(false)
  const {theme}=useDesign()
  const Player=Platform.OS==='web'?WebReel:Reel
  const rail=(name:'heart'|'heartOn'|'cm'|'sh',label:string,onPress:()=>void,value?:number,on=false)=><View style={{alignItems:'center'}}>
    <IconButton name={on?'heartOn':name} label={label} onPress={onPress} tint={on?theme.purple:white} size={28}/>
    {value!==undefined&&<Copy size={12} weight={800} color={white}>{count(value)}</Copy>}
  </View>
  return <View accessibilityLabel={'Peek by '+displayHandle(peek.author)} style={{height,width:'100%',backgroundColor:'#000',overflow:'hidden'}}
    {...(Platform.OS==='web'?{dataSet:{peekItem:'true'}}:{})}>
    {near&&Player&&!broken&&<Player uri={peek.video} active={active} paused={paused} muted={muted} onError={()=>setBroken(true)}/>}
    {broken&&<View style={{...StyleFill,alignItems:'center',justifyContent:'center',padding:24}}><Copy color={white} center>This Peek couldn’t be played.</Copy></View>}
    {near&&!Player&&<View style={{...StyleFill,alignItems:'center',justifyContent:'center',padding:24}}><Copy color={white} center>Update the app to watch Peeks.</Copy></View>}
    <Pressable accessibilityRole="button" accessibilityLabel={paused?'Play Peek':'Pause Peek'} onPress={onTap} style={StyleFill}/>
    {paused&&active&&<View pointerEvents="none" style={{...StyleFill,alignItems:'center',justifyContent:'center'}}><View style={{width:68,height:68,borderRadius:34,backgroundColor:shade,alignItems:'center',justifyContent:'center'}}><Icon name="play" color={white} size={32} strong/></View></View>}
    <View pointerEvents="box-none" style={{position:'absolute',right:6,bottom:18,gap:6,alignItems:'center'}}>
      {/* Posting lives at the top of the thumb-side rail, with a video icon and a caption, so it is not mistaken for the app's own "+" Create post button. */}
      <View style={{alignItems:'center',marginBottom:10}}>
        <IconButton name="vid" label="Post a Peek" solid onPress={onCreate}/>
        <Copy size={12} weight={800} color={white}>Post</Copy>
      </View>
      {rail('heart',peek.liked?'Unlike Peek':'Like Peek',onLike,peek.likes,peek.liked)}
      {rail('cm','Comments',onComments,peek.comments)}
      {rail('sh','Share Peek',onShare)}
      <Pressable accessibilityRole="button" accessibilityLabel={own?'Peek options':'Report or more options'} onPress={onMore} style={{minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center'}}><Copy color={white} size={24} weight={800}>⋯</Copy></Pressable>
    </View>
    <View pointerEvents="box-none" style={{position:'absolute',left:14,right:76,bottom:18,gap:8}}>
      <Pressable accessibilityRole="button" accessibilityLabel={'Open '+displayHandle(peek.author)+' profile'} disabled={!onProfile} onPress={onProfile} style={{...row,gap:9}}>
        <Avatar person={peek.author} size={38}/>
        <Copy color={white} weight={800} size={15}>{displayHandle(peek.author)}</Copy>
      </Pressable>
      {!!peek.caption&&<View style={{backgroundColor:shade,borderRadius:12,paddingHorizontal:10,paddingVertical:7}}><LinkedText color={white} linkColor="#D9CCFF" size={14}>{peek.caption}</LinkedText></View>}
    </View>
  </View>
}
const StyleFill={position:'absolute' as const,left:0,right:0,top:0,bottom:0}

export default function PeekScreen({call,user,verified,demo,focusId,pickMedia,pickCamera,renderReel,share,notify,fail,onProfile}:Props){
  const {theme}=useDesign()
  const callRef=useRef(call);callRef.current=call
  const failRef=useRef(fail);failRef.current=fail
  const list=useRef<FlatList<Peek>>(null)
  const [items,setItems]=useState<Peek[]>([])
  const [next,setNext]=useState<string|null>(null)
  const [status,setStatus]=useState<'loading'|'ready'|'error'>('loading')
  const [more,setMore]=useState(false)
  const [height,setHeight]=useState(0)
  const [activeId,setActiveId]=useState<string|undefined>()
  const [paused,setPaused]=useState(false)
  const [muted,setMuted]=useState(true)
  const [sheet,setSheet]=useState<{kind:'comments'|'share'|'more';id:string}|{kind:'create'}|null>(null)
  const [attempt,setAttempt]=useState(0)

  useEffect(()=>{
    if(demo)return
    let alive=true
    setStatus('loading')
    Promise.all([
      callRef.current<PeekPage>('/peeks?limit=8'),
      focusId?callRef.current<Peek>('/peeks/'+encodeURIComponent(focusId)).catch(()=>null):Promise.resolve(null),
    ]).then(([page,focus])=>{
      if(!alive)return
      setItems(focus?[focus,...page.items.filter(item=>item.id!==focus.id)]:page.items)
      setNext(page.next);setStatus('ready')
    }).catch(error=>{if(alive){setStatus('error');failRef.current(error)}})
    return ()=>{alive=false}
  },[demo,focusId,attempt])

  const loadMore=useCallback(()=>{
    if(!next||more)return
    setMore(true)
    callRef.current<PeekPage>('/peeks?limit=8&before='+encodeURIComponent(next)).then(page=>{
      setItems(current=>[...current,...page.items.filter(item=>!current.some(existing=>existing.id===item.id))])
      setNext(page.next)
    }).catch(error=>failRef.current(error)).finally(()=>setMore(false))
  },[next,more])

  const viewable=useRef(({viewableItems}:{viewableItems:Viewable[]})=>{
    const first=viewableItems.find(entry=>entry.isViewable)
    const id=(first?.item as Peek|undefined)?.id
    if(id){setActiveId(id);setPaused(false)}
  }).current
  const viewConfig=useRef({itemVisiblePercentThreshold:70}).current
  const activeIndex=Math.max(0,items.findIndex(item=>item.id===activeId))

  // On a computer, the arrow keys and J/K move between Peeks, like the other short-video apps.
  useEffect(()=>{
    if(Platform.OS!=='web'||sheet||!items.length)return
    const handler=(event:KeyboardEvent)=>{
      const target=event.target as HTMLElement|null
      if(target&&/^(input|textarea|select)$/i.test(target.tagName))return
      const step=event.key==='ArrowDown'||event.key==='j'?1:event.key==='ArrowUp'||event.key==='k'?-1:0
      if(!step)return
      const index=Math.min(items.length-1,Math.max(0,activeIndex+step))
      if(index===activeIndex)return
      event.preventDefault()
      list.current?.scrollToIndex({index,animated:true})
    }
    window.addEventListener('keydown',handler)
    return ()=>window.removeEventListener('keydown',handler)
  },[items.length,activeIndex,sheet])

  const patch=(id:string,change:(peek:Peek)=>Peek)=>setItems(current=>current.map(item=>item.id===id?change(item):item))
  const toggleLike=async(peek:Peek)=>{
    const wanted=!peek.liked
    patch(peek.id,item=>({...item,liked:wanted,likes:Math.max(0,item.likes+(wanted?1:-1))}))
    try{
      const result=await call<{likes:number;liked:boolean}>('/peeks/'+peek.id+'/like',{method:'PUT',body:JSON.stringify({active:wanted})})
      patch(peek.id,item=>({...item,liked:result.liked,likes:result.likes}))
    }catch(error){patch(peek.id,item=>({...item,liked:peek.liked,likes:peek.likes}));fail(error)}
  }
  const sheetPeek=sheet&&sheet.kind!=='create'?items.find(item=>item.id===sheet.id):undefined

  if(demo)return <View style={{flex:1,alignItems:'center',justifyContent:'center',padding:24,gap:10}}><Icon name="vid" size={34} color={theme.purple}/><Copy weight={800} size={18} center>Peek is for signed-in accounts</Copy><Copy color={theme.muted} center>Create an account to watch and post short videos.</Copy></View>

  return <View style={{flex:1,backgroundColor:'#000'}} onLayout={event=>setHeight(Math.round(event.nativeEvent.layout.height))}
    {...(Platform.OS==='web'?{dataSet:{peekFeed:'true'}}:{})}>
    {status==='loading'&&<View style={{flex:1,alignItems:'center',justifyContent:'center'}}><ActivityIndicator color={white}/></View>}
    {status==='error'&&<View style={{flex:1,alignItems:'center',justifyContent:'center',padding:24,gap:12}}><Copy color={white} center>Peeks couldn’t load.</Copy><Button label="Try again" variant="secondary" onPress={()=>setAttempt(value=>value+1)}/></View>}
    {status==='ready'&&items.length===0&&<View style={{flex:1,alignItems:'center',justifyContent:'center',padding:24,gap:12}}>
      <Icon name="vid" size={38} color={white}/><Copy color={white} weight={800} size={20} center>No Peeks yet</Copy><Copy color="#D9CCFF" center>Be the first to post a short video.</Copy>
      <Button label="Post a Peek" leading="plus" onPress={()=>setSheet({kind:'create'})}/>
    </View>}
    {status==='ready'&&items.length>0&&height>0&&<FlatList ref={list} data={items} keyExtractor={item=>item.id} extraData={[activeId,paused,muted,height]}
      pagingEnabled snapToInterval={height} snapToAlignment="start" decelerationRate="fast" disableIntervalMomentum showsVerticalScrollIndicator={false}
      getItemLayout={(_,index)=>({length:height,offset:height*index,index})} initialNumToRender={2} maxToRenderPerBatch={2} windowSize={3}
      onViewableItemsChanged={viewable} viewabilityConfig={viewConfig} onEndReached={loadMore} onEndReachedThreshold={1.5}
      onScrollToIndexFailed={info=>setTimeout(()=>list.current?.scrollToOffset({offset:info.index*height,animated:true}),60)}
      ListFooterComponent={more?<View style={{height,alignItems:'center',justifyContent:'center'}}><ActivityIndicator color={white}/></View>:undefined}
      renderItem={({item,index})=><PeekItem peek={item} height={height} active={item.id===(activeId??items[0].id)} near={Math.abs(index-activeIndex)<=1} paused={paused} muted={muted} own={item.author.id===user.id} Reel={renderReel}
        onTap={()=>setPaused(value=>!value)} onLike={()=>void toggleLike(item)} onComments={()=>setSheet({kind:'comments',id:item.id})} onShare={()=>setSheet({kind:'share',id:item.id})} onMore={()=>setSheet({kind:'more',id:item.id})} onCreate={()=>setSheet({kind:'create'})}
        onProfile={onProfile?()=>onProfile(item.author):undefined}/>}/>}
    {status!=='loading'&&<View pointerEvents="box-none" style={{position:'absolute',left:10,right:10,top:10,...spread}}>
      <Pressable accessibilityRole="button" accessibilityLabel={muted?'Turn sound on':'Turn sound off'} accessibilityState={{selected:!muted}} onPress={()=>setMuted(value=>!value)} style={{...row,gap:6,minHeight:40,paddingHorizontal:12,borderRadius:20,backgroundColor:shade}}>
        <View style={{opacity:muted?.55:1}}><Icon name="speaker" color={white} size={18} strong={!muted}/></View><Copy color={white} size={12} weight={800}>{muted?'Sound off':'Sound on'}</Copy>
      </Pressable>
    </View>}
    {sheet?.kind==='create'&&<CreateSheet call={call} verified={verified} pickMedia={pickMedia} pickCamera={pickCamera} notify={notify} fail={fail} onClose={()=>setSheet(null)}
      onPosted={peek=>{setItems(current=>[peek,...current.filter(item=>item.id!==peek.id)]);setSheet(null);setActiveId(peek.id);setStatus('ready');setTimeout(()=>list.current?.scrollToOffset({offset:0,animated:true}),60)}}/>}
    {sheet?.kind==='comments'&&sheetPeek&&<CommentsSheet peek={sheetPeek} me={user} call={call} fail={fail} onClose={()=>setSheet(null)} onCount={delta=>patch(sheetPeek.id,item=>({...item,comments:Math.max(0,item.comments+delta)}))}/>}
    {sheet?.kind==='share'&&sheetPeek&&<ShareSheet peek={sheetPeek} call={call} share={share} notify={notify} fail={fail} onClose={()=>setSheet(null)}/>}
    {sheet?.kind==='more'&&sheetPeek&&<MoreSheet peek={sheetPeek} own={sheetPeek.author.id===user.id} call={call} notify={notify} fail={fail} onClose={()=>setSheet(null)} onGone={()=>{setItems(current=>current.filter(item=>item.id!==sheetPeek.id));setSheet(null)}}/>}
  </View>
}
