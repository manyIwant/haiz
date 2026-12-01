// Asset-only service worker; keep the site working if registration fails.
export async function prepareAssetMirror() {
  const page = new URL(location.href);
  const mode = page.searchParams.get('assets');
  // Local regression runs must be deterministic and not depend on an external mirror.
  // Dedicated browser acceptance explicitly opts in with ?assets=mirror.
  if (!('serviceWorker' in navigator) || !window.isSecureContext || mode==='origin' ||
      (mode!=='mirror' && ['localhost','127.0.0.1','[::1]'].includes(page.hostname))) return false;
  const sw=navigator.serviceWorker;
  const url=new URL('../../haiz-asset-sw.js',import.meta.url);
  const scope=new URL('./',url);
  let timer, listener;
  try {
    const existing=await Promise.race([sw.getRegistration(scope.href),new Promise((_,reject)=>setTimeout(()=>reject(Error('registration lookup timeout')),1500))]);
    const current=existing?.active||existing?.waiting||existing?.installing;
    if(current && current.scriptURL!==url.href)return false;
    const ready=new Promise(resolve=>{
      listener=()=>{if(sw.controller?.scriptURL===url.href)resolve(true)};
      sw.addEventListener('controllerchange',listener);
      timer=setTimeout(()=>resolve(false),4500);
      listener();
    });
    const registration=sw.register(url.href,{scope:scope.href,updateViaCache:'none'}).catch(e=>{console.warn('[HAIZ assets] registration unavailable',e);return null});
    return await Promise.race([ready,registration.then(r=>r?ready:false)]);
  } catch(e){console.warn('[HAIZ assets] using original',e);return false}
  finally{clearTimeout(timer);if(listener)sw.removeEventListener('controllerchange',listener);}
}
