// Runs at the top of every page, before React: on a phone the browser's own install bar is held back, so that our
// install card can open the same install window at a better moment. Computers keep the browser's way.
export const INSTALL_SCRIPT = `addEventListener('beforeinstallprompt',function(e){if(!matchMedia('(max-width: 900px) and (pointer: coarse)').matches)return;e.preventDefault();window.__install=e;dispatchEvent(new Event('sec-install'))});addEventListener('appinstalled',function(){window.__install=null;dispatchEvent(new Event('sec-install'))})`;
