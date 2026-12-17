import React from 'react'
import {View} from 'react-native'
import {Copy,useDesign} from './ui'
import type {AdAudience} from './adAudience'

export type {AdAudience} from './adAudience'
export type AdPlacement='home'|'peek'|'explore'|'learn'
/** Each platform supplies one of these. It returns null until that platform's ad IDs are configured. */
export type AdRenderer=React.ComponentType<{placement:AdPlacement;audience:AdAudience}>

/** The labelled box every ad sits in, so people can always tell an ad from a post. */
export function AdFrame({children,flat=false}:{children:React.ReactNode;flat?:boolean}){
  const {theme}=useDesign()
  return <View accessibilityLabel="Advertisement" style={{width:'100%',gap:4,paddingVertical:flat?4:0}}>
    <Copy size={11} weight={700} color={theme.muted}>Sponsored</Copy>
    <View style={{width:'100%',minHeight:60,overflow:'hidden',borderRadius:flat?0:14,backgroundColor:theme.card}}>{children}</View>
  </View>
}

export function AdSlot({placement}:{placement:AdPlacement}){
  const {renderAd:Ad,adAudience}=useDesign()
  if(!Ad)return null
  return <Ad placement={placement} audience={adAudience}/>
}
