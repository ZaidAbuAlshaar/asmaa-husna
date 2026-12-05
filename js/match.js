// محرّك المطابقة: بياخذ النص اللي طلّعه التعرّف على الصوت، بيفلتر الحكي الجانبي،
// وبيقرّر أي اسم انقال، ولا اسم غلط، ولا مجرد حكي.
import { NAMES, NOT_IN_LIST, CHATTER_AL } from './names.js';

export function normalize(s) {
  return String(s)
    .replace(/[ً-ٰٟـ]/g, '') // تشكيل + تطويل + ألف خنجرية
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ء/g, '')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/وو/g, 'و')
    .replace(/[^ء-ي\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenize(s) {
  const n = normalize(s);
  return n ? n.split(' ') : [];
}

function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

// ---------- فهرس الأسماء ----------
const SINGLE = new Map(); // كلمة -> رقم الاسم
const MULTI = [];         // { compact, words, idx }
NAMES.forEach((x, i) => {
  [x.n, ...(x.alt || [])].forEach((form) => {
    const toks = tokenize(form);
    if (toks.length === 1) SINGLE.set(toks[0], i);
    else MULTI.push({ compact: toks.join(''), words: toks.length, idx: i });
  });
});
const SINGLE_KEYS = [...SINGLE.keys()];
const NOT_IN = new Set(NOT_IN_LIST.map(normalize));
const CHAT_AL = new Set(CHATTER_AL.map(normalize));
const NEUTRAL = new Set(['و', 'يا', 'ثم', 'اه', 'ااه', 'ام', 'امم', 'ممم', 'هم']);

const ALLAH = normalize('الله');

// ctx.expected = أرقام الأسماء اللي منطقي تنقال هسه (الاسم اللي عليه الدور واللي حوله).
// المطابقة التقريبية (غلطة حرف وحدة) مسموحة بس لهدول — عشان كلمة عادية مثل
// "الكلام" ما تنحسب "السلام" إلا إذا السلام فعلاً عليه الدور.
function matchSingle(word, ctx) {
  if (SINGLE.has(word)) return { idx: SINGLE.get(word), exact: true };
  // "والرحمن" -> "الرحمن" (إلا "والله" لأنها حلفان بالحكي)
  if (word.startsWith('وال') && word !== 'والله') {
    const w2 = word.slice(1);
    if (SINGLE.has(w2)) return { idx: SINGLE.get(w2), exact: true };
  }
  if (!word.startsWith('ال') || word.length < 6) return null; // "ال" + ٤ أحرف على الأقل
  if (CHAT_AL.has(word) || NOT_IN.has(word)) return null;
  const expected = ctx.expected || [];
  let hit = null;
  for (const idx of expected) {
    if (idx <= 0) continue; // "الله" ما بتنطابق تقريبياً أبداً
    for (const form of [NAMES[idx].n, ...(NAMES[idx].alt || [])]) {
      const k = normalize(form);
      if (k.includes(' ')) continue;
      if (lev(word, k) <= 1) { hit = idx; break; }
    }
    if (hit !== null) break;
  }
  return hit === null ? null : { idx: hit, exact: false };
}

// يحوّل الكلمات لقطع: name | wrong | chat | neutral
export function analyze(tokens, ctx = {}) {
  const items = [];
  let i = 0;
  while (i < tokens.length) {
    let hit = null;
    for (let w = Math.min(4, tokens.length - i); w >= 2 && !hit; w--) {
      const compact = tokens.slice(i, i + w).join('');
      for (const m of MULTI) {
        if (compact === m.compact || (compact.length >= 8 && lev(compact, m.compact) <= 2)) {
          hit = { kind: 'name', idx: m.idx, start: i, end: i + w - 1, word: tokens.slice(i, i + w).join(' ') };
          break;
        }
      }
    }
    if (hit) { items.push(hit); i = hit.end + 1; continue; }
    const t = tokens[i];
    const item = { start: i, end: i, word: t };
    if (NEUTRAL.has(t)) item.kind = 'neutral';
    else {
      const m = matchSingle(t, ctx);
      if (m) { item.kind = 'name'; item.idx = m.idx; item.exact = m.exact; }
      else if (NOT_IN.has(t) || (t.startsWith('وال') && NOT_IN.has(t.slice(1)))) {
        item.kind = 'wrong'; item.known = true;
      } else item.kind = 'chat';
    }
    items.push(item);
    i++;
  }
  return items;
}

// ---------- جلسة الحفظ ----------
export class Session {
  constructor(state, on = {}) {
    this.on = on;
    this.load(state);
    this.streams = new Map(); // مفتاح النتيجة -> آخر كلمة تم اعتمادها
  }

  load(s) {
    this.revealed = new Set(s?.revealed || []);
    this.lastSaid = s?.lastSaid ?? -1;
    this.slips = s?.slips || 0;
    this.hints = s?.hints || 0;
    this.wrongs = s?.wrongs || 0;
    this.startedAt = s?.startedAt || null;
    this.finishedAt = s?.finishedAt || null;
  }

  dump() {
    return {
      revealed: [...this.revealed], lastSaid: this.lastSaid, slips: this.slips,
      hints: this.hints, wrongs: this.wrongs, startedAt: this.startedAt, finishedAt: this.finishedAt,
    };
  }

  // الاسم اللي عليه الدور
  target() {
    for (let i = this.lastSaid + 1; i < NAMES.length; i++) if (!this.revealed.has(i)) return i;
    for (let i = 0; i < NAMES.length; i++) if (!this.revealed.has(i)) return i;
    return -1;
  }

  ctx() {
    const t = this.target();
    const exp = [t, t + 1, this.lastSaid + 1, this.lastSaid + 2]
      .filter((i, j, a) => i >= 0 && i < NAMES.length && !this.revealed.has(i) && a.indexOf(i) === j);
    return { expected: exp };
  }

  resetStreams() { this.streams.clear(); }

  // key = رقم النتيجة من التعرّف على الصوت؛ النص ممكن يكبر ويتعدّل لحد ما يصير final
  feed(key, transcript, isFinal) {
    const tokens = tokenize(transcript);
    let ptr = this.streams.get(key) ?? 0;
    const lastTok = tokens.length - 1;
    // آخر الكلام ممكن يكون بداية اسم من كذا كلمة ("ذو الجلال و…") — نستنّى يكمل
    let pendingFrom = Infinity;
    if (!isFinal) {
      for (let j = Math.max(0, lastTok - 3); j <= lastTok; j++) {
        const tail = tokens.slice(j).join('');
        if (MULTI.some((m) => m.compact.length > tail.length && m.compact.startsWith(tail))) {
          pendingFrom = j; break;
        }
      }
    }

    const nameish = (x) => x && (x.kind === 'name' || x.kind === 'wrong');

    // بعد كل اسم بينحسب، الاسم المتوقّع بيتغيّر — فبنعيد التحليل
    for (let guard = 0; guard < 300; guard++) {
      const sig = analyze(tokens, this.ctx()).filter((x) => x.kind !== 'neutral');
      let commit = null;
      for (let s = 0; s < sig.length; s++) {
        const it = sig[s];
        if (it.start < ptr || !nameish(it)) continue;
        if (it.end >= pendingFrom) break;
        const stable = isFinal || it.end < lastTok; // الكلمة الأخيرة ممكن تتغيّر، نستنّاها
        if (!stable) break;
        const prev = sig[s - 1], next = sig[s + 1];
        const alone = sig.length === 1 && isFinal;
        const ok = it.kind === 'name'
          ? nameish(prev) || nameish(next) || (alone && it.idx !== 0)
          : (prev && prev.kind === 'name') || (next && next.kind === 'name') || alone;
        if (ok) { commit = it; break; }
        if (!isFinal && !next) break; // لسّا ما وصلت الكلمة اللي بعدها؟ نستنّى
      }
      if (!commit) return;
      ptr = commit.end + 1;
      this.streams.set(key, ptr);
      if (commit.kind === 'name') this.say(commit.idx, commit.word);
      else {
        this.wrongs++;
        this.on.wrong?.(commit.word);
        return; // بنوقف هون لحد ما يكبس كمّل
      }
    }
  }

  say(k, heard) {
    if (this.revealed.has(k)) { this.on.repeat?.(k); return; }
    if (!this.startedAt) this.startedAt = Date.now();
    let slip = false;
    if (k === this.lastSaid + 1) this.lastSaid = k;
    else if (k > this.lastSaid) { slip = true; this.slips++; this.lastSaid = k; }
    // k < lastSaid: رجع يعبّي اسم فاته — مش لخبطة جديدة
    this.revealed.add(k);
    if (this.revealed.size === NAMES.length) this.finishedAt = Date.now();
    this.on.reveal?.(k, { slip, heard });
  }
}
