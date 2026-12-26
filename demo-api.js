/* Dedicated trial transport. No participant credentials in this bundle. */
(() => {
  const base = 'https://f80b-62-97-102-226.ngrok-free.app';
  window.SHOPPING_AGENT_API = base;
  const send = window.fetch.bind(window);
  window.fetch = (input, options = {}) => {
    const url = typeof input === 'string' ? input : input.url || input.href;
    if (!url || !url.startsWith(base + '/')) return send(input, options);
    const headers = new Headers(options.headers || input.headers);
    headers.set('ngrok-skip-browser-warning', '1');
    return send(input, {...options, headers, credentials:'omit', referrerPolicy:'no-referrer',redirect:'error'});
  };
  // Retry failed image loads as API requests. Never attach credentials.
  const loading = new Map();
  document.addEventListener('error', async e => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || !img.src.startsWith(base+'/api/catalog/image/')) return;
    const url=img.src;
    if(!loading.has(url)) loading.set(url, fetch(url).then(r=>{
      if(!r.ok || !/^image\/(jpeg|webp|png|avif)/.test(r.headers.get('Content-Type'))) throw Error();
      return r.blob();
    }).then(b=>URL.createObjectURL(b)));
    try {
      const src=await loading.get(url);
      if(img.src===url) img.src=src;
    } catch { loading.delete(url); }
  },true);
})();
