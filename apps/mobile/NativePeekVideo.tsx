import React,{useEffect} from 'react'
import {VideoView,useVideoPlayer} from 'expo-video'

/** Full-screen looping Peek video. The shared Peek screen decides which one is active, paused or muted. */
export default function NativePeekVideo({uri,active,paused,muted,onError}:{uri:string;active:boolean;paused:boolean;muted:boolean;onError?:()=>void}){
  const player=useVideoPlayer(uri,instance=>{instance.loop=true;instance.muted=muted})
  useEffect(()=>{player.muted=muted},[muted,player])
  useEffect(()=>{if(active&&!paused)player.play();else player.pause()},[active,paused,player])
  useEffect(()=>{
    if(!onError)return
    const subscription=player.addListener('statusChange',({status})=>{if(status==='error')onError()})
    return ()=>subscription.remove()
  },[player,onError])
  // Android draws the default surface in its own window layer, which ignores the clipping of a scrolling list: videos bled into the
  // Peeks above and below and over the buttons. A texture view is an ordinary view, so each video stays inside its own Peek.
  return <VideoView player={player} nativeControls={false} contentFit="cover" surfaceType="textureView" style={{width:'100%',height:'100%',backgroundColor:'#000'}}/>
}
