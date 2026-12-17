import React,{useEffect,useRef,useState} from 'react'
import {Animated,Easing,Platform,View} from 'react-native'
import {Copy,Icon,row,useDesign} from './ui'

const native=Platform.OS!=='web'
const recordingRed='#E64661'

// Runs one value between low and high forever. The delay staggers neighbours so they don't move in step.
const swing=(value:Animated.Value,low:number,high:number,duration:number,delay=0)=>Animated.loop(Animated.sequence([
  Animated.delay(delay),
  Animated.timing(value,{toValue:high,duration,easing:Easing.inOut(Easing.quad),useNativeDriver:native,isInteraction:false}),
  Animated.timing(value,{toValue:low,duration,easing:Easing.inOut(Easing.quad),useNativeDriver:native,isInteraction:false}),
]))

function useLoops(make:()=>Animated.CompositeAnimation[],active:boolean){
  useEffect(()=>{
    if(!active)return
    const loops=make()
    loops.forEach(loop=>loop.start())
    return ()=>loops.forEach(loop=>loop.stop())
    // The loops are built once per mount; their values never change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[active])
}

function Dots({color}:{color:string}){
  const {reduced}=useDesign()
  const dots=useRef([0,1,2].map(()=>new Animated.Value(0))).current
  useLoops(()=>dots.map((dot,index)=>swing(dot,0,1,320,index*140)),!reduced)
  return <View style={{...row,gap:4,height:14}}>
    {dots.map((dot,index)=><Animated.View key={index} style={{width:7,height:7,borderRadius:4,backgroundColor:color,opacity:reduced?.7:dot.interpolate({inputRange:[0,1],outputRange:[.35,1]}),transform:[{translateY:reduced?0:dot.interpolate({inputRange:[0,1],outputRange:[1,-3]})}]}}/>)}
  </View>
}

// Bars that rise and fall like a sound level. Heights are fixed per bar so a still frame (reduced motion) still looks like a waveform.
const barHeights=[.45,.8,.55,1,.7,.4,.9,.6,.35,.85,.5,.75,.4,.95,.6,.45,.8,.55,.7,.35,.9,.5,.65,.4,.85,.55,.75,.45]
function Bars({count,height,color}:{count:number;height:number;color:string}){
  const {reduced}=useDesign()
  const bars=useRef(barHeights.map(()=>new Animated.Value(.3))).current
  useLoops(()=>bars.slice(0,count).map((bar,index)=>swing(bar,.3,1,260+(index*53)%220,(index*37)%240)),!reduced)
  return <View style={{...row,gap:3,height,flexShrink:1,overflow:'hidden'}}>
    {bars.slice(0,count).map((bar,index)=><Animated.View key={index} style={{width:3,height,borderRadius:2,backgroundColor:color,transform:[{scaleY:reduced?barHeights[index]:bar.interpolate({inputRange:[.3,1],outputRange:[.3*barHeights[index],barHeights[index]]})}]}}/>)}
  </View>
}

// Shown in the message list while the other person is typing or recording.
export function TypingBubble({state,label}:{state:'typing'|'recording';label:string}){
  const {theme}=useDesign()
  return <View accessibilityLiveRegion="polite" accessibilityLabel={label} style={{alignSelf:'flex-start',...row,gap:9,minHeight:38,paddingHorizontal:14,paddingVertical:9,borderRadius:18,borderBottomLeftRadius:6,backgroundColor:theme.chip,borderWidth:1,borderColor:theme.border}}>
    {state==='typing'
      ?<Dots color={theme.muted}/>
      :<><Icon name="mic" size={16} color={recordingRed}/><Bars count={7} height={16} color={recordingRed}/></>}
  </View>
}

const clock=(seconds:number)=>Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')

// Takes the place of the message box while a voice note is being recorded. It starts its timer when it appears.
export function RecordingStrip(){
  const {theme,reduced}=useDesign()
  const pulse=useRef(new Animated.Value(0)).current
  const [seconds,setSeconds]=useState(0)
  useLoops(()=>[swing(pulse,0,1,550)],!reduced)
  useEffect(()=>{
    const started=Date.now()
    const timer=setInterval(()=>setSeconds(Math.floor((Date.now()-started)/1000)),250)
    return ()=>clearInterval(timer)
  },[])
  return <View accessibilityLiveRegion="polite" accessibilityLabel="Recording voice note. Tap the microphone to stop." style={{...row,gap:10,minHeight:44,paddingHorizontal:15}}>
    <View style={{width:18,height:18,alignItems:'center',justifyContent:'center'}}>
      <Animated.View style={{position:'absolute',width:18,height:18,borderRadius:9,backgroundColor:recordingRed,opacity:reduced?0:pulse.interpolate({inputRange:[0,1],outputRange:[.45,0]}),transform:[{scale:reduced?1:pulse.interpolate({inputRange:[0,1],outputRange:[.6,1.5]})}]}}/>
      <View style={{width:9,height:9,borderRadius:5,backgroundColor:recordingRed}}/>
    </View>
    <Copy weight={800} size={14}>{clock(seconds)}</Copy>
    <View style={{flex:1,minWidth:0}}><Bars count={28} height={24} color={theme.purple}/></View>
  </View>
}

export type ReceiptStatus='sending'|'sent'|'seen'
const receiptLabel:Record<ReceiptStatus,string>={sending:'Sending message',sent:'Message sent',seen:'Message seen'}
// Matches the sky blue used for seen ticks; light enough to hold contrast on both the light and dark outgoing bubbles.
const seenBlue='#7FD4FF'
const sentGrey='#FFFFFFA6'
const tickSize=12
const tickStep=5

/**
 * Receipt for the viewer's own messages: nothing yet while sending, one grey tick once sent, two blue ticks once seen.
 * The box is always the same size, so a status change never moves the bubble. `entering` plays the sent
 * tick in when the message has only just been delivered (the pending bubble is swapped for the saved one).
 */
export function MessageReceipt({status,entering=false,hint}:{status:ReceiptStatus;entering?:boolean;hint?:string}){
  const {reduced}=useDesign()
  const sentIn=useRef(new Animated.Value(status==='sending'||(entering&&!reduced)?0:1)).current
  const seenIn=useRef(new Animated.Value(status==='seen'?1:0)).current
  const first=useRef(true)
  useEffect(()=>{
    const run=(value:Animated.Value,toValue:number,duration:number,delay=0)=>Animated.timing(value,{toValue,duration,delay,easing:Easing.out(Easing.cubic),useNativeDriver:native,isInteraction:false})
    const wasFirst=first.current
    first.current=false
    if(reduced){sentIn.setValue(status==='sending'?0:1);seenIn.setValue(status==='seen'?1:0);return}
    const motion:Animated.CompositeAnimation[]=[]
    if(status!=='sending'&&(!wasFirst||entering))motion.push(run(sentIn,1,160))
    else if(status==='sending')sentIn.setValue(0)
    else sentIn.setValue(1)
    if(status==='seen'&&!wasFirst)motion.push(run(seenIn,1,220,70))
    else seenIn.setValue(status==='seen'?1:0)
    const group=Animated.parallel(motion)
    group.start()
    return ()=>group.stop()
  },[status,reduced,entering,sentIn,seenIn])
  const pop={opacity:sentIn,transform:[{scale:sentIn.interpolate({inputRange:[0,1],outputRange:[.7,1]})}]}
  const second={opacity:seenIn,transform:[{scale:seenIn.interpolate({inputRange:[0,1],outputRange:[.7,1]})}]}
  const box=tickSize+tickStep
  return <View accessible accessibilityRole="image" accessibilityLabel={receiptLabel[status]} accessibilityHint={hint} style={{alignSelf:'flex-end',width:box,height:tickSize+2,justifyContent:'center'}}>
    {status==='sending'&&<View style={{position:'absolute',right:tickSize/2-2,width:4,height:4,borderRadius:2,backgroundColor:sentGrey,opacity:.6}}/>}
    {/* Front tick: always the sent tick; it stays in place and only changes colour when seen. */}
    <Animated.View style={{position:'absolute',left:tickStep,...pop}}>
      <Icon name="check" size={tickSize} color={sentGrey} strong/>
      <Animated.View style={{position:'absolute',opacity:seenIn}}><Icon name="check" size={tickSize} color={seenBlue} strong/></Animated.View>
    </Animated.View>
    {/* Second tick: only exists once seen, and arrives just after the colour starts to change. */}
    <Animated.View style={{position:'absolute',left:0,...second}}><Icon name="check" size={tickSize} color={seenBlue} strong/></Animated.View>
  </View>
}
