import { NAMES, PAIRS } from './names.js';
import { Session, tokenize, normalize } from './match.js';
import { questionFor, optionsFor, markStuck, markClean, hardest, localDay, startOfDay, spokenChoice } from './quiz.js';
import { pushState, enablePush, disablePush, testPush, notePractice, resyncOnOpen, pushDev } from './push.js';

const $ = (id) => document.getElementById(id);
const KEY = 'asmaa-husna:v1';
const AR = '٠١٢٣٤٥٦٧٨٩';
const toAr = (n) => String(n).replace(/\d/g, (d) => AR[d]);
const isStandalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

// ---------- التذكيرات (كلها بمصدرها) ----------
const REMINDERS = [
  ['﴿وَلِلَّهِ الْأَسْمَاءُ الْحُسْنَىٰ فَادْعُوهُ بِهَا﴾', 'الأعراف ١٨٠'],
  ['«إنّ لله تسعةً وتسعين اسماً، مئةً إلا واحداً، مَن أحصاها دخل الجنة»', 'البخاري ومسلم'],
  ['﴿اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ ۖ لَهُ الْأَسْمَاءُ الْحُسْنَىٰ﴾', 'طه ٨'],
  ['﴿قُلِ ادْعُوا اللَّهَ أَوِ ادْعُوا الرَّحْمَٰنَ ۖ أَيًّا مَّا تَدْعُوا فَلَهُ الْأَسْمَاءُ الْحُسْنَىٰ﴾', 'الإسراء ١١٠'],
  ['﴿هُوَ اللَّهُ الْخَالِقُ الْبَارِئُ الْمُصَوِّرُ ۖ لَهُ الْأَسْمَاءُ الْحُسْنَىٰ﴾', 'الحشر ٢٤'],
];

function countPhrase(n) {
  if (n === 1) return 'باسمٍ واحد';
  if (n === 2) return 'باسمين';
  if (n <= 10) return `بـ ${toAr(n)} أسماء`;
  return `بـ ${toAr(n)} اسماً`;
}

// ---------- الحالة ----------
let saved = {};
try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { saved = {}; }
let slipIdx = new Set(saved.slipIdx || []);
let hintLevel = 0, lastProgress = Date.now(), lastTarget = -1, reminderI = saved.reminderI || 0;
// "عيدها ٧ مرات": لما يعلق، بنعطيه الاسم وبيكرّره ٧ مرات بصوته قبل ما يكمّل
const DRILL_N = 7;
let drill = null; // { t, base: Map(key→عدد قبل البداية), best: Map(key→أعلى عدد), taps }
// الأسماء الصعبة: اللي علق فيها (بتضل محفوظة حتى لو عاد من الأول)
let weak = saved.weak && typeof saved.weak === 'object' ? saved.weak : {};
let warmDay = saved.warmDay || '';
const helped = new Set(); // أسماء أخذ فيها مساعدة بهاي القعدة (تلميح/سؤال/تكرار)
let quiz = null; // { t, opts, base: Map(key→[عدد لكل خيار]), locked, warm }

const session = new Session(saved.session, {
  reveal(k, { slip }) {
    if (slip) slipIdx.add(k);
    // قاله لحاله بدون أي مساعدة؟ اسم صعب بيقرب يطلع من القائمة
    if (!manual && hintLevel === 0 && !helped.has(k)) markClean(weak, k);
    lastProgress = Date.now();
    hintLevel = 0;
    persist();
    notePractice(session.revealed.size);
    paint(k);
    milestone();
    if (session.finishedAt) finish();
  },
  wrong(word) {
    persist();
    showStop(word);
  },
});

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify({
      session: session.dump(), slipIdx: [...slipIdx], introDone: saved.introDone, reminderI,
      manual, langIdx, weak, warmDay,
    }));
  } catch {} // تصفّح خاص بمتصفحات قديمة — بنكمل بدون حفظ
}

// لغات التعرّف — بعض الأجهزة ما بتدعم لهجة معيّنة، فبنجرّب اللي بعدها
const LANGS = ['ar-SA', 'ar-JO', 'ar-AE', 'ar-EG', 'ar'];
let langIdx = Math.min(saved.langIdx || 0, LANGS.length - 1);
// بدون مايك: إذا المتصفح ما بيدعم التعرّف على الصوت، بتحكي الاسم بصوتك وبتكبس لتتأكد
let manual = !!saved.manual || !SR;

// ---------- الرسم ----------
const namesEl = $('names');
const beadsEl = $('beads');
const nodes = NAMES.map((x, i) => {
  const s = document.createElement('span');
  s.className = 'nm';
  const t = document.createElement('span');
  t.className = 't';
  t.textContent = x.n;
  s.appendChild(t);
  s.dataset.i = i;
  namesEl.appendChild(s);
  namesEl.appendChild(document.createTextNode(' '));
  return s;
});
const beads = NAMES.map(() => { const b = document.createElement('i'); beadsEl.appendChild(b); return b; });

function paint(fresh = -1) {
  const t = session.target();
  NAMES.forEach((_, i) => {
    const on = session.revealed.has(i);
    const miss = !on && i < session.lastSaid;
    const n = nodes[i];
    n.classList.toggle('hid', !on);
    n.classList.toggle('cur', i === t);
    n.classList.toggle('miss', miss && i !== t);
    n.classList.toggle('slip', on && slipIdx.has(i));
    n.setAttribute('aria-hidden', on ? 'false' : 'true');
    beads[i].className = on ? 'on' : (i === t ? 'cur' : (miss ? 'miss' : ''));
  });
  if (fresh >= 0) {
    nodes[fresh].classList.add('fresh');
    setTimeout(() => nodes[fresh].classList.remove('fresh'), 1400);
  }
  const c = session.revealed.size;
  $('count').textContent = `${toAr(c)} / ٩٩`;
  $('slips').textContent = `لخبطة بالترتيب: ${toAr(session.slips)}`;
  $('reached').textContent = c ? `وصلت لهون، أثنيت على الله ${countPhrase(c)}` : '';
  if (t !== lastTarget && t >= 0) {
    lastTarget = t;
    hideHint();
    // بنحرّك الشاشة بس لما الاسم يطلع برّا النص — عشان اللي بيحكي بسرعة ما تضل الشاشة تنط
    const r = nodes[t].getBoundingClientRect(), c = namesEl.getBoundingClientRect();
    if (r.top < c.top + c.height * 0.15 || r.bottom > c.top + c.height * 0.7) {
      nodes[t].scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }
}

function milestone() {
  const c = session.revealed.size;
  let extra = '';
  if (c === 33) extra = 'ثلث المسبحة';
  else if (c === 66) extra = 'ثلثين المسبحة';
  if (c % 10 !== 0 && !extra) return;
  const [txt, ref] = REMINDERS[reminderI % REMINDERS.length];
  reminderI++;
  persist();
  const el = $('reminder');
  el.innerHTML = (extra ? `${extra}: ` : '') + `${txt}<span class="ref">${ref}</span>`;
  el.classList.add('show');
  clearTimeout(milestone.t);
  milestone.t = setTimeout(() => el.classList.remove('show'), 9000);
}

// ---------- التلميحات ----------
const stripMarks = (s) => s.replace(/[ً-ٰٟ]/g, '');
function hintHtml(t, level) {
  const name = stripMarks(NAMES[t].n);
  const core = name.startsWith('ال') ? name.slice(2) : name;
  const first = core[0];
  const parts = [];
  if (level >= 1) {
    parts.push(`بيبلش بـ «${first}»`);
    if (!core.includes(' ')) parts.push(`${toAr(core.length)} أحرف بعد «ال»`);
    const p = PAIRS[t];
    if (p !== undefined) parts.push(`مقابل «${NAMES[p].n}» اللي قبله`);
  }
  let html = parts.join('، ');
  if (level === 2) html += `<br>أوّله <b>${name.startsWith('ال') ? 'ال' : ''}${core.slice(0, 2)}…</b>`;
  if (level >= 3) html = `<b>${NAMES[t].n}</b>`;
  return html;
}
function showHint(level) {
  const t = session.target();
  if (t < 0) return;
  if (level > hintLevel) { session.hints++; persist(); }
  helped.add(t);
  hintLevel = Math.max(hintLevel, level);
  $('hint-text').innerHTML = hintHtml(t, hintLevel);
  $('hint').hidden = false;
}
function hideHint() { $('hint').hidden = true; hintLevel = 0; }

setInterval(() => {
  if (mode !== 'main' || !want || overlayOpen() || drill) return;
  const idle = (Date.now() - lastProgress) / 1000;
  if (idle > 8 && hintLevel < 1) showHint(1);
  else if (idle > 16 && hintLevel < 2) showHint(2);
  else if (idle > 25 && hintLevel >= 2) { settle(); startQuiz(session.target()); } // علق كثير: سؤال اختيار
}, 1000);

// تلميح، تلميح أقوى، وبعدها سؤال اختيار
$('btn-hint').onclick = () => {
  if (drill || quiz) return;
  if (hintLevel >= 2) { settle(); startQuiz(session.target()); }
  else showHint(hintLevel + 1);
};
$('btn-show').onclick = () => { if (drill || quiz) return; settle(); startDrill(session.target()); };

// قبل ما نساعده: الكلام اللي لسّا معلّق بنحسمه أول، وبعدين كل اللي انقال بنعتبره مقروء —
// عشان ولا كلمة قديمة ترجع تتحلّل ورا السؤال أو وقت التكرار
function settle() { if (!quiz && !drill) flushPending(); }
function freezeSpeech() {
  clearTimeout(flushTimer);
  pending.clear();
  for (const [k, tr] of seen) session.markConsumed(k, tr);
}

// ---------- عيدها ٧ مرات ----------
let seen = new Map(); // آخر نص لكل نتيجة من المايك الحالي
function drillCount() {
  let n = drill.taps;
  for (const v of drill.best.values()) n += v;
  return Math.min(n, DRILL_N);
}
function paintDrill(n) {
  $('drill-dots').querySelectorAll('i').forEach((d, i) => d.classList.toggle('on', i < n));
}
function startDrill(t, { counted = false, lead = '' } = {}) {
  if (t < 0 || drill || quiz || overlayOpen()) return;
  if (session.revealed.has(t)) return;
  freezeSpeech();
  hideHint();
  if (!counted) { session.hints++; markStuck(weak, t); }
  helped.add(t);
  persist();
  drill = { t, base: new Map(), best: new Map(), taps: 0 };
  for (const [k, tr] of seen) drill.base.set(k, Session.countName(t, tr));
  $('drill-name').textContent = NAMES[t].n;
  $('drill-label').textContent = lead + (manual ? `قولها ${toAr(DRILL_N)} مرات، واكبس العين مع كل مرة` : `عيدها ${toAr(DRILL_N)} مرات بصوتك، وبعدين كمّل`);
  $('drill').classList.remove('done');
  paintDrill(0);
  $('drill').hidden = false;
  lastProgress = Date.now();
}
function drillHear(key, tr) {
  const c = Math.max(0, Session.countName(drill.t, tr) - (drill.base.get(key) || 0));
  drill.best.set(key, Math.max(drill.best.get(key) || 0, c));
  drillStep();
}
function drillStep() {
  const n = drillCount();
  paintDrill(n);
  lastProgress = Date.now();
  if (n >= DRILL_N) endDrill(true);
}
function endDrill(reveal) {
  if (!drill) return;
  const t = drill.t;
  drill = null;
  // الكلام اللي انقال وقت التكرار ما بينحسب أسماء جديدة
  for (const [k, tr] of seen) session.markConsumed(k, tr);
  pending.clear();
  if (!reveal) { $('drill').hidden = true; return; }
  $('drill').classList.add('done');
  $('drill-label').textContent = 'ممتاز! كمّل من بعده';
  if (!session.revealed.has(t)) session.say(t, '');
  setTimeout(() => { if (!drill) $('drill').hidden = true; }, 1600);
}
$('drill-skip').onclick = () => endDrill(true);

// ---------- سؤال «شو اللي بعد…؟» ----------
function openQuiz(t, warm = null) {
  freezeSpeech();
  hideHint();
  const q = questionFor(t);
  const opts = optionsFor(t, session.revealed);
  quiz = { t, opts, base: new Map(), locked: false, warm, micWas: want, timer: 0 };
  for (const [k, tr] of seen) quiz.base.set(k, Session.countOptions(opts, tr, true));
  $('quiz-kicker').textContent = warm ? `تسخين ${toAr(warm.i + 1)} من ${toAr(warm.list.length)}` : 'وقفت شوي؟ خلّينا نفكّر سوا';
  const qEl = $('quiz-q');
  qEl.textContent = '';
  if (q.after) { qEl.append(q.text + ' '); const b = document.createElement('b'); b.textContent = `«${q.after}»`; qEl.append(b, '؟'); }
  else qEl.textContent = q.text;
  const box = $('quiz-opts');
  box.textContent = '';
  opts.forEach((i) => {
    const b = document.createElement('button');
    b.className = 'opt' + (NAMES[i].n.length > 9 ? ' long' : '');
    b.textContent = NAMES[i].n;
    b.dataset.i = i;
    b.onclick = () => chooseQuiz(i);
    box.appendChild(b);
  });
  const voice = !warm && !manual && want;
  $('quiz-msg').textContent = voice ? 'اكبس على الجواب، أو احكيه' : 'اكبس على الجواب';
  $('quiz-msg').className = 'msg';
  $('quiz-idk').style.visibility = '';
  $('quiz').hidden = false;
}
function startQuiz(t) {
  if (t < 0 || quiz || drill || overlayOpen() || session.revealed.has(t)) return;
  session.hints++; markStuck(weak, t); helped.add(t); persist();
  lastProgress = Date.now();
  openQuiz(t);
}
// i = الخيار اللي اختاره، أو -1 لـ «مش عارف»
function chooseQuiz(i) {
  if (!quiz || quiz.locked) return;
  quiz.locked = true;
  clearTimeout(quiz.timer);
  const q = quiz;
  const { t, warm } = q;
  const right = i === t;
  $('quiz-opts').querySelectorAll('.opt').forEach((b) => {
    const k = Number(b.dataset.i);
    if (k === t) b.classList.add('right');
    else if (k === i) b.classList.add('wrong');
    else b.classList.add('dim');
  });
  $('quiz-idk').style.visibility = 'hidden';
  const msg = $('quiz-msg');
  msg.className = 'msg' + (right ? ' ok' : '');
  if (warm) {
    // التسخين بالكبس بس — الاسم بيطلع من القائمة لما يقوله صح بصوته وقت الحفظ، مش هون
    if (right) { warm.right++; msg.textContent = 'صح'; }
    else { if (weak[t]) weak[t].ok = 0; msg.textContent = i < 0 ? `هاد هو: «${NAMES[t].n}»` : `الصح «${NAMES[t].n}»`; }
    persist();
    setTimeout(() => { if (quiz === q) nextWarm(warm); }, right ? 800 : 1700);
    return;
  }
  msg.textContent = right ? 'صح! هسّا ثبّته' : (i < 0 ? 'هاد هو — هسّا ثبّته' : `الصح «${NAMES[t].n}» — هسّا ثبّته`);
  setTimeout(() => {
    if (quiz !== q) return; // انسكّر السؤال بطريقة ثانية (إعادة من الأول مثلاً)
    closeQuiz();
    // المايك وقف وهو بالسؤال (طلع من التطبيق مثلاً)؟ نرجّعه للتكرار
    if (q.micWas && !want && !manual && !document.hidden) startRec();
    startDrill(t, { counted: true, lead: right ? 'صح! ' : '' });
  }, right ? 900 : 1700);
}
function closeQuiz() {
  if (quiz) clearTimeout(quiz.timer);
  quiz = null;
  $('quiz').hidden = true;
  freezeSpeech();
  lastProgress = Date.now();
}
// جواب بالصوت: بنستنّى الكلمة تثبت (التعرّف بيعدّل آخر كلمة)، وبنحسب بس اللي انقال بعد السؤال
function quizHear(key, tr, isFinal = false) {
  if (!quiz || quiz.locked || quiz.warm) return;
  const zero = { exact: quiz.opts.map(() => 0), near: quiz.opts.map(() => 0) };
  const base = quiz.base.get(key) || zero;
  const pick = spokenChoice(quiz.opts, base, Session.countOptions(quiz.opts, tr, isFinal));
  if (pick !== null) { chooseQuiz(pick); return; }
  // آخر كلمة لسّا ممكن تتغيّر: إذا سكت شوي بنعتمدها
  clearTimeout(quiz.timer);
  if (!isFinal) { const q = quiz; q.timer = setTimeout(() => { if (quiz === q) quizHear(key, tr, true); }, 900); }
}
$('quiz-idk').onclick = () => chooseQuiz(-1);

// ---------- تسخين على الأسماء الصعبة ----------
function weakCount() { return Object.keys(weak).length; }
function warmOffer() {
  // مرة باليوم، أول ما يفتح — على الأسماء اللي علق فيها قبل اليوم
  if (warmDay === localDay() || quiz || drill || mode !== 'main' || overlayOpen()) return false;
  const list = hardest(weak, 3, startOfDay());
  if (!list.length) return false;
  warmDay = localDay(); persist();
  const n = list.length;
  $('warm-title').textContent = 'تسخين قبل ما تبلش';
  $('warm-text').textContent = `${n === 1 ? 'في اسم صعب عليك' : n === 2 ? 'في اسمين صعبوا عليك' : `في ${toAr(n)} أسماء صعبوا عليك`} آخر مرة. نراجعهم بنص دقيقة؟`;
  $('warm-no').hidden = false;
  $('warm-go').textContent = 'يلا';
  $('warm-go').onclick = () => { $('warm').hidden = true; runWarm(list); };
  $('warm').hidden = false;
  return true;
}
let warmResume = false; // المايك كان شغّال (أو كان رح يشتغل) قبل التسخين؟ بنرجّعه بعده
function runWarm(list) {
  if (want) warmResume = true;
  endDrill(false);
  stopRec();
  nextWarm({ list, i: -1, right: 0 });
}
function warmDone() {
  $('warm').hidden = true;
  paintWeakMenu();
  lastProgress = Date.now();
  if (warmResume && !manual && mode === 'main') startRec();
  warmResume = false;
}
function nextWarm(w) {
  w.i++;
  if (quiz) { quiz = null; $('quiz').hidden = true; }
  if (w.i >= w.list.length) {
    const left = weakCount();
    $('warm-title').textContent = w.right === w.list.length ? 'ما شاء الله، كلهم صح' : 'تمام، هيك بيثبتوا';
    $('warm-text').textContent = `${toAr(w.right)} من ${toAr(w.list.length)} صح.` +
      (left ? ` ضايل ${toAr(left)} بالأسماء الصعبة — كل اسم بيطلع منها لما تقوله صح مرتين لحالك.` : ' خلصت الأسماء الصعبة.');
    $('warm-no').hidden = true;
    $('warm-go').textContent = 'يلا نكمّل';
    $('warm-go').onclick = warmDone;
    $('warm').hidden = false;
    return;
  }
  openQuiz(w.list[w.i], w);
}
$('warm-no').onclick = warmDone;
function paintWeakMenu() {
  const n = weakCount();
  $('m-weak').hidden = !n;
  $('m-weak').textContent = `تمرّن على الأسماء الصعبة (${toAr(n)})`;
}
$('m-weak').onclick = () => {
  $('menu').hidden = true;
  const list = hardest(weak, 5);
  if (list.length) runWarm(list);
};

// ---------- التعرّف على الصوت ----------
let rec = null, want = false, sid = 0, mode = 'main', restarts = [], wakeLock = null;
// آخر نص لكل نتيجة لسّا مش final — لو سكت شوي أو فصل المايك، بنعتمده عشان آخر اسم ما يضيع
let pending = new Map(), flushTimer = null;

function flushPending() {
  clearTimeout(flushTimer);
  if (!want || mode !== 'main' || quiz || drill) { pending.clear(); return; }
  for (const [key, tr] of pending) {
    session.feed(key, tr, true);
    if (!want) break;
  }
  pending.clear();
}

function status(text, bad = false) {
  const el = mode === 'test' ? $('intro-msg') : $('status');
  el.textContent = text;
  el.classList.toggle('bad', bad);
  if (mode === 'test') el.classList.toggle('ok', !bad && !!text);
}

function micProblem(code) {
  const sa = isStandalone();
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const browser = ios ? 'Safari' : 'Chrome';
  const allow = ios
    ? 'اسمح للمايك والتعرّف على الكلام، وتأكد إن الإملاء (Dictation) شغّال من الإعدادات > عام > لوحة المفاتيح.'
    : 'اسمح للمايك من إعدادات الموقع (القفل جنب الرابط) أو من إعدادات Chrome.';
  const msgs = {
    unsupported: sa
      ? `التعرّف على الصوت مش شغّال من الأيقونة على هاد الجهاز. افتح الموقع من ${browser}، أو كمّل بدون مايك.`
      : `هاد المتصفح ما بيدعم التعرّف على الصوت (مثل متصفح واتساب أو إنستغرام). افتح الرابط بـ ${browser}، أو كمّل بدون مايك.`,
    'not-allowed': sa ? `المايك مش مسموح بالتطبيق المثبّت. افتح الموقع من ${browser}. ${allow}` : allow,
    'service-not-allowed': sa ? `التعرّف على الصوت مقفول هون. افتح الموقع من ${browser}. ${allow}` : allow,
    'language-not-supported': 'هاد الجهاز ما بيدعم التعرّف على العربي. جرّب Chrome أو Safari، أو كمّل بدون مايك.',
    network: 'محتاج إنترنت عشان يسمعك.',
    'audio-capture': 'ما لقيت مايك شغّال.',
    nostart: sa
      ? 'المايك ما اشتغل. جرّب تفتح الموقع من Safari.'
      : 'المايك ما اشتغل. سكّر الصفحة وافتحها مرة ثانية.',
    loop: 'المايك عم يفصل كثير. اكبس المايك لتكمل.',
  };
  status(msgs[code] || 'صار خلل بالمايك. اكبس مرة ثانية.', true);
}

function startRec() {
  if (!SR) { micProblem('unsupported'); return; }
  want = true;
  const my = ++sid;
  session.resetStreams();
  seen = new Map();
  let started = false;
  const r = new SR();
  r.lang = LANGS[langIdx];
  r.continuous = true;
  r.interimResults = true;
  r.maxAlternatives = 1;
  r.onstart = () => { started = true; if (my === sid) { setMicUI(true); status(mode === 'test' ? 'بسمعك… احكي' : 'بسمعك…'); } };
  r.onaudiostart = () => { started = true; };
  r.onresult = (e) => {
    if (my !== sid) return;
    restarts = [];
    if (mode === 'test') return onTestResult(e);
    let tail = '';
    for (let i = 0; i < e.results.length; i++) {
      const tr = e.results[i][0].transcript;
      const key = `${my}:${i}`;
      tail = tr;
      seen.set(key, tr);
      if (quiz) { quizHear(key, tr, e.results[i].isFinal); session.markConsumed(key, tr); continue; }
      if (drill) { drillHear(key, tr); session.markConsumed(key, tr); continue; }
      session.feed(key, tr, e.results[i].isFinal);
      if (e.results[i].isFinal) pending.delete(key); else pending.set(key, tr);
      if (!want) break; // وقف بسبب اسم غلط
    }
    $('heard').textContent = tail.split(/\s+/).slice(-6).join(' ');
    clearTimeout(flushTimer);
    if (pending.size) flushTimer = setTimeout(flushPending, 1300);
  };
  r.onerror = (e) => {
    if (my !== sid) return;
    if (e.error === 'no-speech' || e.error === 'aborted') return;
    if (e.error === 'language-not-supported' && langIdx < LANGS.length - 1) {
      langIdx++; persist();
      sid++; setTimeout(() => { if (want) startRec(); }, 100);
      return;
    }
    want = false;
    micProblem(e.error);
  };
  r.onend = () => {
    if (my !== sid) return;
    rec = null;
    flushPending();
    if (want) {
      const now = Date.now();
      restarts = restarts.filter((x) => now - x < 20000);
      restarts.push(now);
      if (restarts.length > 10) { want = false; setMicUI(false); micProblem('loop'); return; }
      setTimeout(() => { if (want && my === sid) startRec(); }, 200);
    } else setMicUI(false);
  };
  rec = r;
  try { r.start(); } catch (err) { want = false; setMicUI(false); micProblem('nostart'); return; }
  // أول مرة الآيفون بيسأل عن إذنين (المايك + التعرّف على الكلام) — نعطيه وقت
  setTimeout(() => { if (my === sid && !started && want) { stopRec(); micProblem('nostart'); } }, 20000);
}

function stopRec() {
  want = false;
  sid++;
  pending.clear();
  clearTimeout(flushTimer);
  try { rec && rec.abort(); } catch {}
  rec = null;
  setMicUI(false);
}

let micOn = false;
async function setMicUI(on) {
  micOn = on;
  $('btn-mic').classList.toggle('on', on);
  if (!on && mode === 'main' && !$('status').classList.contains('bad')) status('اكبس المايك لتكمل');
  try {
    if (on && 'wakeLock' in navigator && !wakeLock) {
      const lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => { if (wakeLock === lock) wakeLock = null; });
      wakeLock = lock;
      if (!micOn) { wakeLock = null; await lock.release(); } // انطفى المايك وإحنا بنستنّى
    }
    if (!on && wakeLock) { const l = wakeLock; wakeLock = null; await l.release(); }
  } catch {}
}

$('btn-mic').onclick = () => {
  if (manual) { if (drill) { drill.taps++; drillStep(); } else revealNext(); return; }
  if (want) { flushPending(); stopRec(); status('وقّفت. اكبس لتكمل'); }
  else { lastProgress = Date.now(); status(''); startRec(); }
};

const MIC_SVG = $('btn-mic').innerHTML;
const EYE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
function revealNext() {
  const t = session.target();
  if (t < 0) return;
  session.say(t, '');
}
function setManual(on) {
  manual = on || !SR;
  persist();
  if (manual) stopRec();
  const b = $('btn-mic');
  b.classList.toggle('manual', manual);
  b.innerHTML = manual ? EYE_SVG : MIC_SVG;
  b.setAttribute('aria-label', manual ? 'اكشف الاسم' : 'المايك');
  $('m-manual').textContent = manual ? (SR ? 'رجّع المايك' : 'المتصفح هاد ما بيدعم المايك') : 'وضع بدون مايك';
  if (mode === 'main') {
    status(manual ? 'قول الاسم بصوتك، وبعدين اكبس لتتأكد' : 'اكبس المايك لتبدأ', false);
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden && want) stopRec();
  // التطبيق ممكن يضل مفتوح بالخلفية أيام — أول ما يرجعله بيوم جديد بنعرض التسخين
  if (!document.hidden && !want) warmOffer();
});

// ---------- تجربة المايك ----------
function onTestResult(e) {
  let txt = '';
  for (let i = 0; i < e.results.length; i++) txt += e.results[i][0].transcript + ' ';
  txt = txt.trim();
  const el = $('heard-test');
  el.textContent = txt || '…';
  el.classList.add('live');
  const toks = tokenize(txt);
  const gotNames = ['الرحمن', 'الرحيم'].map(normalize).filter((w) => toks.includes(w)).length;
  if (gotNames === 2) status('سامعك منيح وكاتبها صح. جاهز؟');
  else if (toks.length >= 2) status('سامعك. إذا الكلام مكتوب صح، ابدأ.');
  if (toks.length >= 2) $('btn-start').hidden = false;
}

$('btn-test').onclick = () => {
  mode = 'test';
  $('heard-test').textContent = '…';
  stopRec();
  startRec();
};

$('btn-start').onclick = () => {
  stopRec();
  saved.introDone = true;
  persist();
  goMain(!manual);
};

function goMain(autoStart) {
  mode = 'main';
  $('intro').hidden = true;
  $('main').hidden = false;
  paint();
  setManual(manual);
  const t = session.target();
  if (t >= 0) setTimeout(() => nodes[t].scrollIntoView({ block: 'center' }), 50);
  const warming = warmOffer();
  if (warming && autoStart) warmResume = true;
  if (autoStart && !manual && !warming) { lastProgress = Date.now(); startRec(); }
}

// ---------- اسم غلط ----------
function overlayOpen() { return !$('stop').hidden || !$('menu').hidden || !$('done').hidden || !$('quiz').hidden || !$('warm').hidden; }

function showStop(word) {
  stopRec();
  const t = session.target();
  $('stop-word').textContent = word;
  $('stop-target').textContent = t >= 0 ? NAMES[t].n : '';
  $('stop-target').classList.add('blur');
  $('stop-hint').textContent = t >= 0 ? hintHtml(t, 1).replace(/<[^>]+>/g, '') : '';
  $('stop').hidden = false;
  try {
    if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(120);
  } catch {}
}
$('stop-show').onclick = () => {
  $('stop-target').classList.remove('blur');
};
$('stop-go').onclick = () => {
  const shown = !$('stop-target').classList.contains('blur');
  $('stop').hidden = true;
  lastProgress = Date.now();
  // طلب يشوف الاسم = علق فعلاً (مش بس التعرّف فهم غلط) → اسم صعب، وتكرار ٧ مرات
  if (shown) startDrill(session.target());
  if (!manual) startRec();
};

// ---------- الخيارات ----------
$('btn-menu').onclick = () => { $('menu').hidden = false; paintWeakMenu(); paintPush(); };
$('m-close').onclick = () => { $('menu').hidden = true; };
$('m-peek').onclick = () => {
  $('menu').hidden = true;
  session.hints++; persist();
  namesEl.classList.add('peek');
  setTimeout(() => namesEl.classList.remove('peek'), 5000);
};
$('btn-restart').onclick = () => {
  if (session.revealed.size && !confirm('تبدأ من الأول؟ رح تتغبّش كل الأسماء مرة ثانية.')) return;
  restartAll();
};
$('m-manual').onclick = () => {
  $('menu').hidden = true;
  setManual(!manual);
};
$('m-test').onclick = () => {
  $('menu').hidden = true;
  stopRec();
  mode = 'test';
  $('main').hidden = true;
  $('intro').hidden = false;
  $('btn-start').hidden = true;
  $('heard-test').textContent = '…';
  $('heard-test').classList.remove('live');
  status('');
};

// ---------- التذكير اليومي ----------
const PUSH_TEXT = {
  on: 'التذكير شغّال: ٣ رسائل باليوم — الصبح، بعد العصر، وبعد العشاء.',
  off: '٣ رسائل تشجيع باليوم: الصبح، بعد العصر، وبعد العشاء.',
  install: 'عشان يوصلك التذكير، لازم تضيف التطبيق عالشاشة الرئيسية: من Safari اكبس زر المشاركة ⬆︎ ثم «إضافة إلى الشاشة الرئيسية»، وافتحه من الأيقونة.',
  denied: 'الإشعارات مسكّرة لهاد التطبيق. فعّلها من الإعدادات ← الإشعارات ← الأسماء الحسنى، وارجع هون.',
  unsupported: 'هاد المتصفح ما بيدعم الإشعارات. على الآيفون بدها iOS ١٦٫٤ أو أحدث.',
};
let pushBusy = false, pushNow = 'unsupported';
function pushMsg(text, cls = '') {
  const el = $('push-msg');
  el.textContent = text;
  el.className = 'msg' + (cls ? ' ' + cls : '');
}
async function paintPush(note) {
  const s = pushNow = await pushState().catch(() => 'unsupported');
  const b = $('m-push');
  b.hidden = s === 'unsupported' || s === 'denied' || s === 'install';
  b.textContent = s === 'on' ? 'وقّف التذكير' : 'فعّل التذكير اليومي';
  b.classList.toggle('btn-gold', s === 'off');
  $('m-push-test').hidden = s !== 'on';
  if (note) pushMsg(note[0], note[1]);
  else pushMsg(PUSH_TEXT[s], s === 'on' ? 'ok' : '');
  return s;
}
$('m-push').onclick = async () => {
  if (pushBusy) return;
  // بدون await قبل طلب الإذن: iOS بيقبل الطلب بس إذا طلع مباشرة من الكبسة
  const s = pushNow;
  if (s === 'install' || s === 'denied' || s === 'unsupported') return paintPush();
  pushBusy = true;
  try {
    if (s === 'on') {
      pushMsg('لحظة…');
      await disablePush();
      await paintPush(['وقّفنا التذكير. بتقدر ترجّعه وقت ما بدك.', '']);
    } else {
      pushMsg('وافق على الإشعارات لما يسألك التلفون…');
      const r = await enablePush(() => session.revealed.size);
      if (r.ok) await paintPush(['تمام! التذكير شغّال. جرّب إشعار هسّا لتتأكد.', 'ok']);
      else if (r.why === 'denied') await paintPush();
      else if (r.why === 'dismissed') await paintPush(['ما وافقت على الإذن. اكبس مرة ثانية لما تكون جاهز.', '']);
      else await paintPush(['ما قدرنا نوصل للسيرفر. تأكد من النت وجرّب مرة ثانية.', 'bad']);
    }
  } catch (e) {
    await paintPush(['صار خطأ: ' + String(e && e.message || e).slice(0, 80), 'bad']);
  } finally { pushBusy = false; }
};
$('m-push-test').onclick = async () => {
  if (pushBusy) return;
  pushBusy = true;
  pushMsg('بعتنا… استنى ثواني.');
  try {
    const r = await testPush(() => session.revealed.size);
    if (r.ok) pushMsg('وصل؟ لازم يطلع إشعار خلال ثواني (حتى لو التطبيق مفتوح).', 'ok');
    else if (r.why === 'wait') pushMsg('استنى ٢٠ ثانية بين كل تجربة والثانية.');
    else pushMsg('السيرفر ما قدر يبعت. وقّف التذكير وفعّله من جديد.', 'bad');
  } catch {
    pushMsg('ما قدرنا نوصل للسيرفر. تأكد من النت.', 'bad');
  } finally { pushBusy = false; }
};

function restartAll() {
  stopRec();
  endDrill(false);
  if (quiz) { quiz = null; $('quiz').hidden = true; }
  helped.clear();
  session.load(null);
  slipIdx = new Set();
  lastTarget = -1;
  hideHint();
  $('reminder').classList.remove('show');
  persist();
  notePractice(0, false);
  paint();
  namesEl.scrollTop = 0;
  setManual(manual);
}

// ---------- الختمة ----------
function fmtDur(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(s / 60), r = s % 60;
  return `${toAr(m)}:${toAr(String(r).padStart(2, '0'))}`;
}
function finish() {
  stopRec();
  const dur = session.finishedAt && session.startedAt ? session.finishedAt - session.startedAt : 0;
  $('done-stats').innerHTML = `
    <div><b>${fmtDur(dur)}</b>المدة</div>
    <div><b>${toAr(session.slips)}</b>لخبطة بالترتيب</div>
    <div><b>${toAr(session.hints)}</b>تلميحات</div>
    <div><b>${toAr(session.wrongs)}</b>أسماء غلط</div>`;
  setTimeout(() => { $('done').hidden = false; }, 1200);
}
$('done-again').onclick = () => { $('done').hidden = true; restartAll(); };
$('done-close').onclick = () => { $('done').hidden = true; };

// ---------- وضع المحاكاة (للتجربة بدون مايك): ?sim ----------
let simN = 0;
function simSay(text) {
  const toks = text.trim().split(/\s+/);
  const key = `sim:${++simN}`;
  for (let n = 1; n <= toks.length; n++) {
    const tr = toks.slice(0, n).join(' ');
    seen.set(key, tr);
    if (quiz) { quizHear(key, tr, n === toks.length); session.markConsumed(key, tr); continue; }
    if (drill) { drillHear(key, tr); session.markConsumed(key, tr); continue; }
    session.feed(key, tr, n === toks.length);
  }
  $('heard').textContent = text;
}
if (new URLSearchParams(location.search).has('sim')) {
  $('sim').hidden = false;
  $('sim-in').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.value.trim()) { simSay(e.target.value); e.target.value = ''; }
  });
  window.__say = simSay;
  window.__session = session;
  pushDev(true);
}

// ---------- البداية ----------
if (saved.introDone) goMain(false);
else {
  mode = 'test';
  if (!SR) {
    micProblem('unsupported');
    $('btn-test').hidden = true;
    $('btn-start').textContent = 'ابدأ بدون مايك';
    $('btn-start').hidden = false;
  }
}

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
resyncOnOpen(session.revealed.size);
