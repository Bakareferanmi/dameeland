type Env = {PUBLIC_API_ORIGIN?: string}

const defaultApi = 'https://dameeland-api.bakareferanmi96.workers.dev'

// dameen.app/download/dameen.apk streams the installer stored in R2 through the API, so the link stays on our own domain.
export async function onRequest(context: {request: Request; env?: Env}) {
  const method = context.request.method === 'HEAD' ? 'HEAD' : 'GET'
  const response = await fetch(new URL('/api/download/android', context.env?.PUBLIC_API_ORIGIN || defaultApi), {method})
  const headers = new Headers(response.headers)
  headers.set('X-Content-Type-Options', 'nosniff')
  return new Response(method === 'HEAD' ? null : response.body, {status: response.status, headers})
}
