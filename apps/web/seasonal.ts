import {isChristmas} from '@dameeland/core/season'

// Christmas: swap the browser-tab and home-screen icons, and show the cap on the startup splash.
// After 31 Dec nothing here runs, so the original icons from index.html stay.
if(isChristmas()){
  document.documentElement.dataset.season='christmas'
  document.querySelectorAll('link[rel="icon"],link[rel="apple-touch-icon"]').forEach(link=>link.remove())
  for(const rel of ['icon','apple-touch-icon']){
    const link=document.createElement('link')
    link.rel=rel
    link.type='image/png'
    link.sizes='192x192'
    link.href='/icon-192-xmas.png?v=xmas26'
    document.head.appendChild(link)
  }
}
