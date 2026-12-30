'use strict';
// Network-only navigations. Never handle credentials, callbacks, APIs, media,
// non-navigation traffic or other origins. Do not cache personalized pages.
const pages=new Set(['/','/index.html','/library','/library/','/install','/install/','/download','/download/','/admin','/admin/','/accounts']);
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET'||request.mode!=='navigate')return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin||!pages.has(url.pathname))return;
  event.respondWith(fetch(request).catch(()=>new Response(`<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Reconnect · PlayMatrix</title><style>
    body{margin:0;background:#0e1012;color:#f6f8fa;display:grid;place-items:center;min-height:100vh;font:16px/1.5 system-ui}
    main{max-width:26rem;padding:28px}strong{color:#72ebbb}p{color:#bdc5c2}
    a{display:inline-block;color:#09251d;background:#72ebbb;text-decoration:none;border-radius:12px;padding:12px 24px;font-weight:bold}
    </style></head><body><main><strong>PlayMatrix</strong><h1>Can't connect</h1><p>Check your internet connection and try again. PlayMatrix needs a connection to sign in and stream videos.</p>
    <a href="">Try again</a></main></body></html>`,{status:503,headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store'}})));
});
