// سؤال «شو اللي بعد…؟» لما يعلق: ٤ خيارات، واحد صح و٣ قراب منه عشان يفكّر فعلاً.
// والأسماء الصعبة: اللي علق فيها بتنحفظ، وبترجعله بتسخين قصير أول ما يفتح التطبيق بيوم جديد.
import { NAMES } from './names.js';

const plain = (s) => s.replace(/[ً-ٰ۟]/g, '').replace(/[أإآ]/g, 'ا');
const core = (i) => { const p = plain(NAMES[i].n); return p.startsWith('ال') ? p.slice(2) : p; };

// مولّد أرقام عشوائية بثبات (عشان الفحوصات)
export function rng(seed = Date.now()) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

// السؤال: «شو اللي بعد X؟» — أو «شو أول اسم؟» للاسم الأول
export function questionFor(t) {
  return t > 0 ? { text: 'شو اللي بعد', after: NAMES[t - 1].n } : { text: 'شو أول اسم؟', after: '' };
}

// t = الاسم الصح. revealed = اللي بيّنوا (بنفضّل خيارات لسّا مغبّشة عشان ما ينحذفوا بالنظر)
export function optionsFor(t, revealed = new Set(), rand = Math.random) {
  const N = NAMES.length;
  const banned = new Set([t, t - 1]);
  const picked = [];
  const take = (i) => {
    if (i < 0 || i >= N || banned.has(i) || picked.includes(i)) return false;
    picked.push(i); return true;
  };
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const hiddenFirst = (a) => [...a.filter((i) => !revealed.has(i)), ...a.filter((i) => revealed.has(i))];

  // ١) اللي بعده مباشرة — أكثر لخبطة طبيعية بالترتيب
  take(t + 1);
  // ٢) نفس أول حرف (الواجد/الواحد، القابض/القادر…)
  const c = core(t)[0];
  const same = hiddenFirst(shuffle([...Array(N).keys()].filter((i) => i !== t && core(i)[0] === c)));
  for (const i of same) if (take(i)) break;
  // ٣) قريب منه بالقائمة (قبل أو بعد بـ ٢–٦)، أو الاسم المقابل إله
  const near = hiddenFirst(shuffle([2, 3, 4, 5, 6, -2, -3, -4, -5, -6].map((d) => t + d)));
  for (const i of near) { if (picked.length >= 3) break; take(i); }
  // احتياط: أي اسم
  for (const i of shuffle([...Array(N).keys()])) { if (picked.length >= 3) break; take(i); }
  return shuffle([t, ...picked.slice(0, 3)]);
}

// جواب بالصوت: كم مرة انقال كل خيار. بنعدّ المطابق بالزبط أول؛ والتقريبي (فرق حرف)
// بس إذا ما في ولا خيار مطابق، وبيطابق خيار واحد بس — عشان الحكيم/الحليم ما يتلخبطوا.
// العدّ نفسه من Session.countOptions بـ match.js
export function spokenChoice(opts, before, now) {
  const exact = opts.filter((_, j) => now.exact[j] > before.exact[j]);
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return null; // قال أكثر من خيار — بنستنّى
  const near = opts.filter((_, j) => now.near[j] > before.near[j]);
  return near.length === 1 ? near[0] : null;
}

// ---------- الأسماء الصعبة ----------
// weak = { [idx]: { n: كم مرة علق, last: آخر مرة (ms), ok: كم مرة قاله صح لحاله بعدها } }
export const GRADUATE = 2; // مرتين صح بدون مساعدة → بيطلع من القائمة

export function markStuck(weak, i, now = Date.now()) {
  const w = weak[i] || { n: 0, last: 0, ok: 0 };
  weak[i] = { n: w.n + 1, last: now, ok: 0 };
  return weak;
}

export function markClean(weak, i) {
  if (!weak[i]) return false;
  weak[i].ok = (weak[i].ok || 0) + 1;
  if (weak[i].ok >= GRADUATE) { delete weak[i]; return true; }
  return false;
}

// أصعب الأسماء أول: اللي علق فيها أكثر، وبعدين الأحدث
export function hardest(weak, limit = 3, before = Infinity) {
  return Object.entries(weak)
    .map(([i, w]) => ({ i: Number(i), ...w }))
    .filter((w) => w.last < before && w.i >= 0 && w.i < NAMES.length)
    .sort((a, b) => b.n - a.n || b.last - a.last)
    .slice(0, limit)
    .map((w) => w.i);
}

export function localDay(ms = Date.now()) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function startOfDay(ms = Date.now()) { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); }
