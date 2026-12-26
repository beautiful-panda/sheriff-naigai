'use strict'
const root = new URL('./', self.location).href
const id = '16affb16f9d65bae'
const prefix = 'naigai-moonbay-'
const version = prefix + id
const extras = ['manifest.webmanifest','icon-192.png','icon-512.png'].map(path=>new URL(path,root).href)
async function stage(cache) {
  const response=await fetch(root+'?rev='+id,{cache:'no-cache',credentials:'omit'})
  if (!response.ok || response.redirected || !response.headers.get('Content-Type')?.includes('text/html')) throw Error('Not a game page')
  const html=await response.clone().text()
  if (!html.includes('name="naigai-revision" content="'+id+'"') || !html.includes('id="naigai-core"') || !html.includes('<!-- naigai-complete -->')) throw Error('Incomplete game')
  await cache.put(root,response)
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(version)
  await stage(cache)
  // A slow shortcut icon should never hold the complete playable game offline.
  const controller=new AbortController()
  const timeout=setTimeout(()=>controller.abort(),2200)
  await Promise.allSettled(extras.map(url=>cache.add(new Request(url,{credentials:'omit',cache:'reload',signal:controller.signal}))))
  clearTimeout(timeout)
  await self.skipWaiting()
})()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  await self.clients.claim()
  for (const name of await caches.keys()) if(name.startsWith(prefix)&&name!==version) await caches.delete(name)
})()))
self.addEventListener('message',event=>{
  const legacy=event.data==='naigai-ready'
  if((!legacy && event.data?.type!=='naigai-ready') || !event.ports[0])return
  event.waitUntil((async()=>{
    let ok=false
    try{
      const cache=await caches.open(version)
      if(!await cache.match(root))await stage(cache)
      ok=!!await cache.match(root)
    }catch{}
    event.ports[0].postMessage({ok,id})
    // The previous worker served its stale game even for a versioned invitation.
    // Upgrade only that old page, once the new offline copy is actually ready.
    if(ok && legacy && event.source?.url===root+'?v=3'){
      await event.source.navigate(event.source.url)
    }
  })())
})
self.addEventListener('fetch',event=>{
  const req=event.request
  if(req.method!=='GET')return
  const url=new URL(req.url)
  const path=url.origin+url.pathname
  const home=req.mode==='navigate' && (path===root || path===root+'index.html')
  if(!home && !extras.includes(path))return
  event.respondWith((async()=>{
    try {
      const hit=await caches.match(home?root:path,{cacheName:version,ignoreVary:true})
      if(hit)return hit
    }catch{}
    return fetch(req)
  })())
})
