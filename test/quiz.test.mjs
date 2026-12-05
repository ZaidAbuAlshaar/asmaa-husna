import { NAMES } from '../js/names.js';
import { optionsFor, questionFor, rng, markStuck, markClean, hardest, GRADUATE, spokenChoice } from '../js/quiz.js';
import { Session } from '../js/match.js';
let pass = 0, fail = 0;
const ok = (l, c, x = '') => { if (c) pass++; else { fail++; console.log('FAIL', l, x); } };

// كل اسم، ٢٠ مرة: ٤ خيارات مختلفة، فيها الصح، وما فيها الاسم اللي بالسؤال
let bad = 0;
for (let t = 0; t < NAMES.length; t++) for (let s = 1; s <= 20; s++) {
  const o = optionsFor(t, new Set(), rng(t * 100 + s));
  if (o.length !== 4 || new Set(o).size !== 4 || !o.includes(t) || o.includes(t - 1) || o.some((i) => i < 0 || i >= NAMES.length)) { bad++; if (bad < 3) console.log(t, o); }
}
ok('options valid for all 99 × 20', bad === 0, bad);
// الصح مش دايماً بنفس المكان
const pos = new Set(); for (let s = 1; s <= 40; s++) pos.add(optionsFor(30, new Set(), rng(s)).indexOf(30));
ok('correct answer position varies', pos.size === 4, [...pos]);
// خيار «اللي بعده» موجود (أكثر لخبطة طبيعية)
ok('next name is a distractor', optionsFor(20, new Set(), rng(5)).includes(21));
// الواجد ↔ الواحد / نفس أول حرف
const wj = NAMES.findIndex((x) => x.n === 'الواجد');
let sameLetter = 0; for (let s = 1; s <= 20; s++) { const o = optionsFor(wj, new Set(), rng(s)); if (o.some((i) => i !== wj && NAMES[i].n.startsWith('الو'))) sameLetter++; }
ok('same-first-letter distractor present', sameLetter === 20, sameLetter);
// بنفضّل خيارات مغبّشة
const rev = new Set([...Array(40).keys()]);
const o2 = optionsFor(40, rev, rng(3));
ok('prefers hidden distractors', o2.filter((i) => i !== 40 && rev.has(i)).length === 0, o2);
ok('first name question', questionFor(0).after === '' && questionFor(5).after === NAMES[4].n);
ok('last name works', optionsFor(98, new Set(), rng(1)).length === 4);

// الأسماء الصعبة
const w = {};
markStuck(w, 10, 1000); markStuck(w, 10, 2000); markStuck(w, 50, 3000); markStuck(w, 70, 500);
ok('hardest order (most stuck, then recent)', JSON.stringify(hardest(w)) === JSON.stringify([10, 50, 70]), hardest(w));
ok('before filter', JSON.stringify(hardest(w, 3, 1500)) === JSON.stringify([70]), hardest(w, 3, 1500));
for (let k = 0; k < GRADUATE - 1; k++) markClean(w, 50);
ok('not graduated yet', !!w[50]);
ok('graduates after clean recalls', markClean(w, 50) === true && !w[50]);
markClean(w, 10); markStuck(w, 10, 4000);
ok('stuck again resets clean streak', w[10].ok === 0 && w[10].n === 3);
ok('limit', hardest(w, 1).length === 1);

// جواب بالصوت بين أسماء متشابهة (ملاحظة المراجعة): المطابق بالزبط بيغلب
const ix = (n) => NAMES.findIndex((x) => x.n === n);
const zero = (o) => ({ exact: o.map(() => 0), near: o.map(() => 0) });
const say = (o, tr, stable = true) => spokenChoice(o, zero(o), Session.countOptions(o, tr, stable));
const o1 = [ix('الحكيم'), ix('الحليم'), ix('الودود'), ix('المجيد')];
ok('says الحكيم → الحكيم (not الحليم)', say(o1, 'الحكيم') === ix('الحكيم'));
ok('says الحليم → الحليم', say(o1, 'يعني الحليم') === ix('الحليم'));
const oW = [ix('الواجد'), ix('الواحد'), ix('الماجد'), ix('الصمد')];
ok('says الواحد → الواحد', say(oW, 'الواحد') === ix('الواحد'));
ok('says الواجد → الواجد', say(oW, 'الواجد') === ix('الواجد'));
const o3 = [ix('العليم'), ix('العليّ'), ix('القابض'), ix('المعزّ')];
ok('bare word counts (عليم)', say(o3, 'عليم') === ix('العليم'));
ok('typo with one near option → that option', say([ix('المهيمن'), ix('العزيز'), ix('السلام'), ix('المؤمن')], 'المهيمين') === ix('المهيمن'));
ok('two options said → wait (null)', say(o1, 'الحكيم الحليم') === null);
ok('chatter → nothing', say(o1, 'مش متأكد والله') === null);
ok('unstable last word ignored', say(o1, 'الحكيم', false) === null);
ok('stable once next word arrives', say(o1, 'الحكيم يعني', false) === ix('الحكيم'));
// كل خيار لما ينقال لحاله بيتصحّح كأنه هو بالزبط
let amb = 0;
for (let t = 1; t < NAMES.length; t++) for (let s = 1; s <= 10; s++) {
  const o = optionsFor(t, new Set(), rng(t * 31 + s));
  for (const i of o) if (say(o, NAMES[i].n) !== i) amb++;
}
ok('every option, said alone, grades as itself (99×10×4)', amb === 0, amb);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
