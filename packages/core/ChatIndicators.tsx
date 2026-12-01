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
