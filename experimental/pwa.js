if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(new URL('./sw.js', document.baseURI), {scope:'./',updateViaCache:'none'}).catch(e=>console.warn('HAIZ PWA registration',e));
  }, {once:true});
}
