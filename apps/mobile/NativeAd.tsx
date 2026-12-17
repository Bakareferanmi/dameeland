import React,{useEffect,useState} from 'react'
import {Platform} from 'react-native'
import {AdFrame,type AdAudience,type AdPlacement,type AdRenderer} from '@dameeland/core/ads'

// Google AdMob banners, Android only. Nothing shows until you set the banner unit IDs at build time (EXPO_PUBLIC_ADMOB_BANNER_*).
// In a development build the Google test banner shows instead, so you can check the layout before your account is approved.
type AdsModule=typeof import('react-native-google-mobile-ads')
const units:Record<AdPlacement,string|undefined>={
  home:process.env.EXPO_PUBLIC_ADMOB_BANNER_HOME?.trim(),
  peek:process.env.EXPO_PUBLIC_ADMOB_BANNER_PEEK?.trim(),
  explore:process.env.EXPO_PUBLIC_ADMOB_BANNER_EXPLORE?.trim(),
  learn:process.env.EXPO_PUBLIC_ADMOB_BANNER_LEARN?.trim(),
}

// An over-the-air update can reach an older app build that does not contain the ads module yet. Loading it must never crash that build.
let loaded:AdsModule|null|undefined
function adsModule():AdsModule|null{
  if(loaded!==undefined)return loaded
  try{loaded=Platform.OS==='android'?require('react-native-google-mobile-ads') as AdsModule:null}catch{loaded=null}
  return loaded
}

let initialized:Promise<boolean>|undefined
function start(audience:AdAudience){
  const ads=adsModule()
  if(!ads)return Promise.resolve(false)
  return Promise.resolve().then(async()=>{
    const mobileAds=ads.default()
    // Under-13s are child-directed and under-18s are under the age of consent: both stop personalised ads. Re-applied on every banner so a change of account is respected.
    await mobileAds.setRequestConfiguration({
      tagForChildDirectedTreatment:audience==='child',
      tagForUnderAgeOfConsent:audience!=='adult',
      maxAdContentRating:ads.MaxAdContentRating.PG,
    })
    initialized??=mobileAds.initialize().then(()=>true)
    return initialized
  }).catch(()=>false)
}

function Banner({placement,audience,unit}:{placement:AdPlacement;audience:AdAudience;unit:string}){
  const [state,setState]=useState<'loading'|'ready'|'failed'>('loading')
  useEffect(()=>{
    let alive=true
    void start(audience).then(ok=>{if(alive)setState(ok?'ready':'failed')})
    return ()=>{alive=false}
  },[audience])
  const ads=adsModule()
  if(!ads||state==='failed')return null
  if(state==='loading')return null
  const {BannerAd,BannerAdSize}=ads
  return <AdFrame flat={placement==='peek'}>
    <BannerAd unitId={unit} size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
      requestOptions={{requestNonPersonalizedAdsOnly:audience!=='adult'}}
      onAdFailedToLoad={()=>setState('failed')}/>
  </AdFrame>
}

export const NativeAds:AdRenderer=({placement,audience})=>{
  if(Platform.OS!=='android')return null
  const ads=adsModule()
  if(!ads)return null
  const unit=units[placement]??(__DEV__?ads.TestIds.ADAPTIVE_BANNER:undefined)
  if(!unit)return null
  return <Banner key={placement+':'+unit} placement={placement} audience={audience} unit={unit}/>
}
