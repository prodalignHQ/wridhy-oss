/**
 * Builds the "Sync <vendor>" bookmark for a provider whose source is `browser`.
 *
 * The bookmark runs on the vendor's own site, in the user's logged-in tab. It does three things:
 *
 *   1. opens Wridhy's /sync/<provider> page in a small window (this is where the user picks a date range);
 *   2. when that page says go, runs the provider's `script` here, with the visitor's own session;
 *   3. hands the records it returns to that window, which sends them to the Wridhy API.
 *
 * Wridhy and the vendor's page talk only through `postMessage`, and each side checks the other's
 * origin, so nothing is posted to any other site and no cookie or token ever leaves the vendor's tab.
 * The script is embedded as code (not eval'ed), so it does not need a page that allows `unsafe-eval`.
 */

/** Messages between the vendor page (the bookmark) and Wridhy's sync window. `wridhy: 1` marks ours. */
export type SyncMessage =
  | { wridhy: 1; type: 'ready' }
  | { wridhy: 1; type: 'start'; from: string; to: string; skip?: string[] }
  | { wridhy: 1; type: 'progress'; text: string }
  | { wridhy: 1; type: 'records'; records: unknown[]; notice?: string | null; skipped?: number }
  | { wridhy: 1; type: 'error'; message: string }

export function buildBookmarklet(opts: { appOrigin: string; providerId: string; vendorOrigin: string; script: string }): string {
  const { appOrigin, providerId, vendorOrigin, script } = opts
  const code = `(function(){
var APP=${JSON.stringify(appOrigin)},VENDOR=${JSON.stringify(vendorOrigin)},PID=${JSON.stringify(providerId)};
if(location.origin!==VENDOR){alert('Open '+VENDOR+' and log in first, then click this bookmark there.');return}
var win=window.open(APP+'/sync/'+encodeURIComponent(PID),'wridhy-sync','popup=yes,width=560,height=720');
if(!win){alert('Your browser blocked the Wridhy window. Allow pop-ups for this site, then click the bookmark again.');return}
function say(m){try{win.postMessage(Object.assign({wridhy:1},m),APP)}catch(e){}}
var run=async function(args){${script}\n};
window.addEventListener('message',async function h(ev){
 var d=ev.data;
 if(ev.origin!==APP||ev.source!==win||!d||d.wridhy!==1||d.type!=='start')return;
 window.removeEventListener('message',h);
 try{
  var out=await run({from:d.from,to:d.to,skip:Array.isArray(d.skip)?d.skip:[],progress:function(t){say({type:'progress',text:String(t)})}});
  say({type:'records',records:Array.isArray(out)?out:out.records,notice:Array.isArray(out)?null:(out.notice||null),skipped:Array.isArray(out)?0:(out.skipped||0)});
 }catch(e){say({type:'error',message:String(e&&e.message||e)})}
});
})()`
  return 'javascript:' + encodeURIComponent(code)
}
