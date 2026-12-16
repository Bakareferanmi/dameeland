import React,{useEffect,useRef,useState} from 'react'
import {AdFrame,type AdAudience,type AdPlacement,type AdRenderer} from '@dameeland/core/ads'

// Google AdSense. The publisher ID is public and built in. A placement stays off until its slot ID (VITE_ADSENSE_SLOT_*) is set at build time.
const env=import.meta.env as Record<string,string|undefined>
const client=env.VITE_ADSENSE_CLIENT?.trim()||'ca-pub-7920592461952648'
const slots:Record<AdPlacement,string|undefined>={
  home:env.VITE_ADSENSE_SLOT_HOME?.trim(),
  peek:env.VITE_ADSENSE_SLOT_PEEK?.trim(),
  explore:env.VITE_ADSENSE_SLOT_EXPLORE?.trim(),
  learn:env.VITE_ADSENSE_SLOT_LEARN?.trim(),
}

let loader:Promise<void>|undefined
function loadAdSense(){
  if(!client)return Promise.reject(new Error('AdSense is not configured.'))
  loader??=new Promise<void>((resolve,reject)=>{
    const script=document.createElement('script')
    script.async=true
    script.crossOrigin='anonymous'
    script.src='https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client='+encodeURIComponent(client)
    script.onload=()=>resolve()
    script.onerror=()=>reject(new Error('Ads were blocked or could not load.'))
    document.head.appendChild(script)
  })
  return loader
}

// 1 = child, 2 = teen: Google then never serves personalised ads. Adults get the normal request.
const ageTreatment=(audience:AdAudience)=>audience==='child'?'1':audience==='teen'?'2':undefined

function Banner({placement,audience,slot}:{placement:AdPlacement;audience:AdAudience;slot:string}){
  const holder=useRef<HTMLElement|null>(null)
  const [hidden,setHidden]=useState(false)
  useEffect(()=>{
    let alive=true
    const unit=holder.current
    if(!unit)return
    const watch=new MutationObserver(()=>{if(unit.getAttribute('data-ad-status')==='unfilled')setHidden(true)})
    watch.observe(unit,{attributes:true,attributeFilter:['data-ad-status']})
    loadAdSense().then(()=>{
      if(!alive)return
      try{((window as unknown as {adsbygoogle:unknown[]}).adsbygoogle??=[]).push({})}catch{setHidden(true)}
    }).catch(()=>{if(alive)setHidden(true)})
    return ()=>{alive=false;watch.disconnect()}
  },[])
  // A blocked or empty ad collapses completely instead of leaving a labelled blank box.
  if(hidden)return null
  return <AdFrame flat={placement==='peek'}>
    {React.createElement('ins',{
      ref:(value:HTMLElement|null)=>{holder.current=value},
      className:'adsbygoogle',
      style:{display:'block',width:'100%',minHeight:60},
      'data-ad-client':client,
      'data-ad-slot':slot,
      'data-ad-format':'auto',
      'data-full-width-responsive':'true',
      'data-tag-for-age-treatment':ageTreatment(audience),
    })}
  </AdFrame>
}

export const WebAds:AdRenderer=({placement,audience})=>{
  const slot=slots[placement]
  if(!client||!slot)return null
  return <Banner key={placement+':'+slot+':'+audience} placement={placement} audience={audience} slot={slot}/>
}
