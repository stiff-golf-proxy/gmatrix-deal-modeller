/** Inline script run before paint: resolves light / dark / system into data-theme on <html>. */
export const THEME_SCRIPT = `(function(){try{var p=localStorage.getItem('gm-theme')||'system';var m=window.matchMedia('(prefers-color-scheme: dark)');var r=p==='system'?(m.matches?'dark':'light'):p;document.documentElement.dataset.theme=r;document.documentElement.dataset.themePref=p;}catch(e){}})();`;
