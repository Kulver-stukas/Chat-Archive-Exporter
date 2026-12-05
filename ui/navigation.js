/* Common browser-local navigation. Only explicit main-tab choices persist. */
(function(root){'use strict';
 const MAIN=new Set(['current','all','library','configuration','monitor']),SERVICE=new Set(['tools','settings','trash','migration']);
 const normalize=m=>m==='activity'?'monitor':m;
 const key=p=>'cae.ui.navigation.v1.'+p;
 const valid=p=>typeof p==='string'&&/^[a-z][a-z0-9_-]{0,63}$/.test(p);
 async function restore(p){if(!valid(p))return 'current';const k=key(p),v=(await chrome.storage.local.get(k))[k];return MAIN.has(v)?v:'current';}
 function remember(p,m){m=normalize(m);if(!valid(p)||!MAIN.has(m))return Promise.resolve();return chrome.storage.local.set({[key(p)]:m});}
 const intentKey=w=>'cae.ui.intent.'+w;
 function intent(provider,windowId,mode,extra={}){return {...extra,mode:normalize(mode),providerId:provider,windowId,at:Date.now(),nonce:crypto.randomUUID()};}
 function accepts(i,p,w,now=Date.now()){return !!i&&i.providerId===p&&i.windowId===w&&typeof i.nonce==='string'&&Number.isFinite(i.at)&&i.at<=now+1000&&now-i.at<30000&&(MAIN.has(i.mode)||SERVICE.has(i.mode));}
 // Keep a bounded session history, not only the last nonce: an older event
 // must not be replayed after a newer intent. Serialize same-document consumers.
 let consuming=Promise.resolve();
 function consume(i,p,w){const task=consuming.catch(()=>{}).then(async()=>{const now=Date.now();if(!accepts(i,p,w,now))return false;const k='cae.ui.consumed.'+w+'.'+p,prior=(await chrome.storage.session.get(k))[k];const rows=(Array.isArray(prior)?prior:typeof prior==='string'?[{nonce:prior,at:now}]:[]).filter(x=>x&&typeof x.nonce==='string'&&Number.isFinite(x.at)&&now-x.at<31000);if(rows.some(x=>x.nonce===i.nonce))return false;rows.push({nonce:i.nonce,at:i.at});await chrome.storage.session.set({[k]:rows.slice(-64)});return true;});consuming=task;return task;}
 root.CAEUINavigation={restore,remember,normalize,intent,intentKey,consume,accepts,isMain:m=>MAIN.has(normalize(m))};
 if(typeof module!=='undefined')module.exports=root.CAEUINavigation;
})(globalThis);
