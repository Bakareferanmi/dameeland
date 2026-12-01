import {isChristmas} from '../../../packages/core/season'

// Serves public/manifest.webmanifest, swapping in the Christmas icons while the season lasts.
// Installed web apps pick up the new icon the next time Chrome refreshes the manifest, and go back after 31 Dec.
// _headers does not apply to Function responses, so the cache header is set here.
interface Env {ASSETS: {fetch(request: Request): Promise<Response>}}

export async function onRequestGet(context: {request: Request; env: Env}) {
  const source = await context.env.ASSETS.fetch(new Request(new URL('/manifest.webmanifest', context.request.url)))
  if (!source.ok) return new Response('Manifest unavailable.', {status: 503})
  const manifest = await source.json() as {icons?: {src: string}[]}
  if (isChristmas() && manifest.icons) manifest.icons = manifest.icons.map(icon => ({...icon, src: icon.src.replace(/\.png$/, '-xmas.png')}))
  return new Response(JSON.stringify(manifest), {headers: {'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'no-cache, must-revalidate'}})
}
