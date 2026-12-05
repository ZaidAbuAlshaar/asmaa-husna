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

// "ال" اختيارية: "رحمن" = "الرحمن"، و"المالك الملك" = "مالك الملك"
export function stripAl(t) {
  if (t.startsWith('وال') && t.length > 4) return 'و' + t.slice(3);
  if (t.startsWith('ال') && t.length > 3) return t.slice(2);
  return t;
}
const coreCompact = (toks) => toks.map(stripAl).join('');
const MIN_BARE = 3; // كلمة بدون "ال" لازم تكون ٣ أحرف على الأقل (عشان "حق" و"بر" و"حي" بالحكي)

// ---------- فهرس الأسماء ----------
const SINGLE = new Map(); // كلمة -> رقم الاسم
const CORE = new Map();   // الكلمة بدون "ال" -> رقم الاسم
const MULTI = [];         // { compact (بدون ال), words, idx }
const SINGLE_FORMS = NAMES.map(() => []); // رقم الاسم -> طرق كتابته (كلمة وحدة)
NAMES.forEach((x, i) => {
  [x.n, ...(x.alt || [])].forEach((form) => {
    const toks = tokenize(form);
    if (toks.length === 1) {
      SINGLE.set(toks[0], i);
      SINGLE_FORMS[i].push(toks[0]);
      const c = stripAl(toks[0]);
      if (i !== 0 && c !== toks[0] && c.length >= MIN_BARE) CORE.set(c, i); // "الله" بدون ال = "له" — لا
    } else MULTI.push({ compact: coreCompact(toks), words: toks.length, idx: i });
  });
});
const NOT_IN = new Set(NOT_IN_LIST.map(normalize));
const NOT_IN_CORE = new Set(NOT_IN_LIST.map(normalize).map(stripAl).filter((c) => c.length >= MIN_BARE));

// كلمة بدون "ال" بتطابق اسم؟ ("رحيم"، "ورحيم")
function matchBare(w) {
  if (w.startsWith('ال')) return null;
  if (CORE.has(w)) return CORE.get(w);
  if (w.startsWith('و') && CORE.has(w.slice(1))) return CORE.get(w.slice(1));
  return null;
}
const CHAT_AL = new Set(CHATTER_AL.map(normalize));
// كلمات حشو ما بتقطع سلسلة الأسماء ("الرحمن يعني الرحيم")
const NEUTRAL = new Set(['و', 'يا', 'ثم', 'اه', 'ااه', 'ام', 'امم', 'ممم', 'هم', 'طيب', 'يعني',
  'خلص', 'ايوه', 'اه', 'اي', 'ها', 'هاا', 'شو', 'كمان', 'بعدين', 'هسه', 'اوكي'].map(normalize));

// أقرب اسم متوقّع بفرق حرف واحد (لغير "الله")
function nearExpected(word, expected) {
  for (const idx of expected) {
    if (idx <= 0) continue;
    for (const k of SINGLE_FORMS[idx]) if (lev(word, k) <= 1) return idx;
  }
  return null;
}

// ctx.expected = أرقام الأسماء اللي منطقي تنقال هسه (اللي عليه الدور واللي بعده).
// المطابقة التقريبية (غلطة حرف وحدة) مسموحة بس لهدول — عشان كلمة عادية مثل
// "الكلام" ما تنحسب "السلام" إلا إذا السلام فعلاً عليه الدور.
function matchSingle(word, ctx) {
  const expected = ctx.expected || [];
  let w = word;
  // "والرحمن" -> "الرحمن" (إلا "والله" لأنها حلفان بالحكي)
  if (w.startsWith('وال') && w !== 'والله' && SINGLE.has(w.slice(1))) w = w.slice(1);
  if (SINGLE.has(w)) {
    const idx = SINGLE.get(w);
    // التعرّف أحياناً بيكتب اسم قريب بدل المتوقّع (الواحد بدل الواجد) — نفضّل المتوقّع
    if (expected.length && !expected.includes(idx) && idx !== 0) {
      const alt = nearExpected(w, expected);
      if (alt !== null) return { idx: alt, exact: false };
    }
    return { idx, exact: true };
  }
  const bare = matchBare(w);
  if (bare !== null) return { idx: bare, exact: true, bare: true };
  if (!w.startsWith('ال') || w.length < 6) return null; // "ال" + ٤ أحرف على الأقل
  if (CHAT_AL.has(w) || NOT_IN.has(w)) return null;
  const hit = nearExpected(w, expected);
  return hit === null ? null : { idx: hit, exact: false };
}

// يحوّل الكلمات لقطع: name | wrong | chat | neutral
export function analyze(tokens, ctx = {}) {
  const items = [];
  let i = 0;
  while (i < tokens.length) {
    let hit = null;
    for (let w = Math.min(4, tokens.length - i); w >= 2 && !hit; w--) {
      const compact = coreCompact(tokens.slice(i, i + w));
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
      if (m) { item.kind = 'name'; item.idx = m.idx; item.exact = m.exact; item.bare = !!m.bare; }
      else if (NOT_IN.has(t) || (t.startsWith('وال') && NOT_IN.has(t.slice(1)))) {
        item.kind = 'wrong'; item.known = true;
      } else if (!t.startsWith('ال') && (NOT_IN_CORE.has(t) || (t.startsWith('و') && NOT_IN_CORE.has(t.slice(1))))) {
        item.kind = 'wrong'; item.bare = true; // "منعم" بدون ال — بس إذا كان محاط بأسماء
      } else item.kind = 'chat';
    }
    items.push(item);
    i++;
  }
  return items;
}

// ---------- جلسة الحفظ ----------
// lastSaid = أبعد اسم وصله (لحساب اللخبطة)
// cursor   = آخر اسم قاله فعلاً، حتى لو رجع يعبّي اسم فاته (لتحديد اللي عليه الدور)
export class Session {
  constructor(state, on = {}) {
    this.on = on;
    this.load(state);
    this.streams = new Map(); // مفتاح النتيجة -> { ptr, lastWord, lastLen }
  }

  load(s) {
    this.revealed = new Set(s?.revealed || []);
    this.lastSaid = s?.lastSaid ?? -1;
    this.cursor = s?.cursor ?? this.lastSaid;
    this.slips = s?.slips || 0;
    this.hints = s?.hints || 0;
    this.wrongs = s?.wrongs || 0;
    this.startedAt = s?.startedAt || null;
    this.finishedAt = s?.finishedAt || null;
  }

  dump() {
    return {
      revealed: [...this.revealed], lastSaid: this.lastSaid, cursor: this.cursor, slips: this.slips,
      hints: this.hints, wrongs: this.wrongs, startedAt: this.startedAt, finishedAt: this.finishedAt,
    };
  }

  // الاسم اللي عليه الدور: أول اسم مخفي بعد آخر اسم انقال
  target() {
    for (let i = this.cursor + 1; i < NAMES.length; i++) if (!this.revealed.has(i)) return i;
    for (let i = 0; i < NAMES.length; i++) if (!this.revealed.has(i)) return i;
    return -1;
  }

  missed() {
    const out = [];
    for (let i = 0; i < this.lastSaid; i++) if (!this.revealed.has(i)) out.push(i);
    return out;
  }

  ctx() {
    const t = this.target();
    const exp = [t, t + 1, this.cursor + 1, this.cursor + 2, this.lastSaid + 1]
      .filter((i, j, a) => i >= 0 && i < NAMES.length && !this.revealed.has(i) && a.indexOf(i) === j);
    return { expected: exp, accept: new Set([...exp, ...this.missed()]) };
  }

  resetStreams() { this.streams.clear(); }

  // وقت "عيدها ٧ مرات": الكلام اللي انقال بنعتبره مقروء، عشان التكرار ما يتحلّل كأسماء جديدة
  markConsumed(key, transcript) {
    const tokens = tokenize(transcript);
    this.streams.set(key, { ptr: tokens.length, lastWord: tokens.slice(-1).join(''), lastLen: tokens.length ? 1 : 0 });
  }

  // كم مرة انقال الاسم k بهاد النص (مع أو بدون ال، أو بفرق حرف)
  static countName(k, transcript) {
    return analyze(tokenize(transcript), { expected: [k] }).filter((x) => x.kind === 'name' && x.idx === k).length;
  }

  // للسؤال: عدّ مطابق بالزبط، وعدّ تقريبي — لكل خيار. stable=false بيتجاهل آخر كلمة (لسّا ممكن تتغيّر)
  static countOptions(opts, transcript, stable) {
    let tokens = tokenize(transcript);
    if (!stable) tokens = tokens.slice(0, -1);
    const plain = analyze(tokens, {});
    return {
      exact: opts.map((i) => plain.filter((x) => x.kind === 'name' && x.idx === i && x.exact !== false).length),
      near: opts.map((i) => analyze(tokens, { expected: [i] }).filter((x) => x.kind === 'name' && x.idx === i).length),
    };
  }

  // key = رقم النتيجة من التعرّف على الصوت؛ النص ممكن يكبر ويتعدّل لحد ما يصير final
  feed(key, transcript, isFinal) {
    const tokens = tokenize(transcript);
    const st = this.streams.get(key) || { ptr: 0, lastWord: '', lastLen: 0 };
    let ptr = st.ptr;
    // Safari أحياناً بيعدّل كلمات قبل اللي اعتمدناها ("يا الله" -> "يالله") — نرجع نلاقي مكاننا بالمحتوى
    if (st.lastLen && tokens.slice(ptr - st.lastLen, ptr).join('') !== st.lastWord) {
      let best = -1;
      for (let j = 0; j + st.lastLen <= tokens.length; j++) {
        if (tokens.slice(j, j + st.lastLen).join('') === st.lastWord &&
            (best < 0 || Math.abs(j + st.lastLen - st.ptr) < Math.abs(best + st.lastLen - st.ptr))) best = j;
      }
      ptr = best >= 0 ? best + st.lastLen : Math.min(ptr, tokens.length);
    }
    const lastTok = tokens.length - 1;
    // آخر الكلام ممكن يكون بداية اسم من كذا كلمة ("ذو الجلال و…") — نستنّى يكمل
    let pendingFrom = Infinity;
    if (!isFinal) {
      for (let j = Math.max(0, lastTok - 3); j <= lastTok; j++) {
        const tail = coreCompact(tokens.slice(j));
        if (MULTI.some((m) => m.compact.length > tail.length && m.compact.startsWith(tail))) {
          pendingFrom = j; break;
        }
      }
    }
    const nameish = (x) => x && (x.kind === 'name' || x.kind === 'wrong');
    const isName = (x) => x && x.kind === 'name';

    // بعد كل اسم بينحسب، الاسم المتوقّع بيتغيّر — فبنعيد التحليل
    for (let guard = 0; guard < 300; guard++) {
      const ctx = this.ctx();
      // بنحلّل من قبل آخر نقطة بشوي بس (مش من أول الكلام) — عشان يضل سريع لو الكلام طويل
      const base = Math.max(0, ptr - 6);
      const sig = analyze(tokens.slice(base), ctx).filter((x) => x.kind !== 'neutral')
        .map((x) => ({ ...x, start: x.start + base, end: x.end + base }));
      let commit = null;
      for (let s = 0; s < sig.length; s++) {
        const it = sig[s];
        if (it.start < ptr || !nameish(it)) continue;
        if (it.end >= pendingFrom) break;
        const prev = sig[s - 1], next = sig[s + 1];
        // الكلمة الأخيرة ممكن تتغيّر، فبنستنّاها — إلا إذا كانت بالزبط الاسم اللي عليه الدور
        // وقبلها اسم: هاد بيخلّي الاسم يبيّن فوراً للي بيحكي بسرعة أو بيوقف بعده
        const fast = it.kind === 'name' && it.exact && !it.bare && it.start === it.end &&
          it.idx === this.target() && isName(prev);
        const stable = isFinal || it.end < lastTok || fast;
        if (!stable) break;
        const alone = sig.length === 1 && isFinal;
        let ok;
        const seq = (isName(prev) && Math.abs(prev.idx - it.idx) === 1) ||
                    (isName(next) && Math.abs(next.idx - it.idx) === 1);
        if (it.kind === 'name' && it.bare) {
          // اسم بدون "ال" ("رحيم") — كلمة عادية بالحكي كثير، فلازم جنبه اسم متسلسل معه
          ok = seq;
        } else if (it.kind === 'wrong' && it.bare) {
          ok = isName(prev) && isName(next);
        } else if (it.kind === 'name') {
          if (this.revealed.has(it.idx)) ok = nameish(prev) || nameish(next) || alone; // مكرّر — بيحرّك المكان بس
          else if (ctx.accept.has(it.idx)) ok = nameish(prev) || nameish(next) || (alone && it.idx !== 0);
          else {
            // قفزة لقدّام: لازم يكون جنبه اسم متسلسل معه (عشان "صدق الله العظيم"
            // و"لا حول ولا قوة إلا بالله العلي العظيم" ما ينحسبوا)
            ok = seq;
          }
        } else {
          ok = isName(prev) || isName(next) || alone;
        }
        if (ok) { commit = it; break; }
        if (!isFinal && !next) break; // لسّا ما وصلت الكلمة اللي بعدها؟ نستنّى
      }
      if (!commit) break;
      ptr = commit.end + 1;
      const words = tokens.slice(commit.start, commit.end + 1);
      this.streams.set(key, { ptr, lastWord: words.join(''), lastLen: words.length });
      if (commit.kind === 'name') this.say(commit.idx, commit.word);
      else {
        this.wrongs++;
        this.on.wrong?.(commit.word);
        return; // بنوقف هون لحد ما يكبس كمّل
      }
    }
  }

  say(k, heard) {
    if (this.revealed.has(k)) { this.cursor = k; this.on.repeat?.(k); return; } // رجع يسمّع من قبل
    if (!this.startedAt) this.startedAt = Date.now();
    let slip = false;
    if (k === this.cursor + 1 || k === this.lastSaid + 1) {
      // بالترتيب (أو رجع يكمّل من آخر نقطة وصلها)
    } else if (k > this.lastSaid + 1) {
      slip = true; // قفز عن اسم أو أكثر
      this.slips++;
    }
    // k < lastSaid: رجع يعبّي اسم فاته — مش لخبطة جديدة
    this.lastSaid = Math.max(this.lastSaid, k);
    this.cursor = k;
    this.revealed.add(k);
    if (this.revealed.size === NAMES.length) this.finishedAt = Date.now();
    this.on.reveal?.(k, { slip, heard });
  }
}
