// التذكير: ٣ إشعارات تشجيع باليوم (الصبح، بعد العصر، بعد العشاء — بتوقيت عمّان) — بس للي ضاف التطبيق على الشاشة الرئيسية.
// السيرفر (Vercel) بيعرف بس: عنوان الإشعارات للجهاز + كم اسم وصلت + آخر مرة حفظت. ما في أسماء ولا حسابات.
const API = 'https://asmaa-husna-push.vercel.app/api';
const VAPID = 'BCgxHWPPrXRWueiSMejEPSrzVbs58uHv2tAHTrOjk5LXm-WLDEVYIdHXQo3ykxyj4-Oqa9qQkjDKONq5bdIMkpg';
const KEY = 'asmaa-husna:push';

const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

let st = {};
try { st = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { st = {}; }
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch {} };

function b64u(s) {
  const p = (s + '='.repeat((4 - (s.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(p);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function post(path, data) {
  const r = await fetch(`${API}/${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data), keepalive: true,
  });
  let j = {};
  try { j = await r.json(); } catch {}
  return { status: r.status, ...j };
}

async function currentSub() {
  if (!supported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

// ---------- الحالة اللي بتظهر بالقائمة ----------
// 'on' | 'off' | 'denied' | 'install' (لازم يضيفه عالشاشة الرئيسية) | 'unsupported'
export async function pushState() {
  if (!supported()) return isIOS() && !isStandalone() ? 'install' : 'unsupported';
  if (!isStandalone() && !st.dev) return 'install';
  if (Notification.permission === 'denied') return 'denied';
  const sub = await currentSub().catch(() => null);
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

// ---------- تفعيل (لازم يتنادى مباشرة من كبسة — iOS بيرفض الطلب إذا ما كان من كبسة) ----------
export async function enablePush(getCount) {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return { ok: false, why: perm === 'denied' ? 'denied' : 'dismissed' };
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(VAPID) });
  const r = await post('sync', { subscription: sub.toJSON(), count: getCount(), lastPractice: st.lastPractice || 0 });
  if (r.status !== 200) return { ok: false, why: 'server' };
  st.endpoint = sub.endpoint; keep();
  return { ok: true };
}

export async function disablePush() {
  const sub = await currentSub().catch(() => null);
  const endpoint = (sub && sub.endpoint) || st.endpoint;
  if (sub) await sub.unsubscribe().catch(() => {});
  if (endpoint) await post('unsubscribe', { endpoint }).catch(() => {});
  delete st.endpoint; keep();
}

export async function testPush(getCount) {
  const sub = await currentSub();
  if (!sub) return { ok: false, why: 'off' };
  let r = await post('test', { endpoint: sub.endpoint });
  if (r.status === 404) { // السيرفر نسي الجهاز — بنرجع نسجّله ونجرب مرة
    await post('sync', { subscription: sub.toJSON(), count: getCount(), lastPractice: st.lastPractice || 0 });
    r = await post('test', { endpoint: sub.endpoint });
  }
  if (r.status === 429) return { ok: false, why: 'wait' };
  return { ok: !!r.ok, why: r.ok ? '' : 'send' };
}

// ---------- مزامنة التقدّم (عشان رسالة الليل تعرف وين وصلت، وما تذكّرك إذا حفظت اليوم) ----------
let timer = 0, pendingCount = null;
function flush() {
  clearTimeout(timer); timer = 0;
  if (pendingCount === null) return;
  const count = pendingCount; pendingCount = null;
  currentSub().then((sub) => {
    if (!sub || Notification.permission !== 'granted') return;
    if (st.endpoint !== sub.endpoint) { st.endpoint = sub.endpoint; keep(); }
    return post('sync', { subscription: sub.toJSON(), count, lastPractice: st.lastPractice || 0 });
  }).catch(() => {});
}

export function notePractice(count, practiced = true) {
  if (practiced) { st.lastPractice = Date.now(); keep(); }
  if (!st.endpoint) return; // التذكير مش مفعّل — ما في داعي نبعت إشي
  pendingCount = count;
  clearTimeout(timer);
  timer = setTimeout(flush, 20000); // مرة كل ٢٠ ثانية بالكثير — والباقي لما يسكّر التطبيق
}

// أول ما يفتح التطبيق: نرجّع نسجّل الاشتراك (لو السيرفر نسيه أو الجهاز غيّره)
export function resyncOnOpen(count) {
  if (!st.endpoint) return;
  pendingCount = count;
  flush();
}

document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

export const pushDev = (on) => { st.dev = on; keep(); }; // للتجربة على الكمبيوتر بس (?sim)
