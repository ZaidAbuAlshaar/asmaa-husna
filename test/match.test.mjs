import { Session, analyze, tokenize, normalize } from '../js/match.js';
import { NAMES } from '../js/names.js';

let fail = 0, pass = 0;
const eq = (label, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) pass++; else { fail++; console.log('FAIL', label, '\n  got ', g, '\n  want', w); }
};

function run(segments, init) {
  const log = { reveals: [], wrongs: [] };
  const s = new Session(init, {
    reveal: (k, o) => log.reveals.push([k, o.slip]),
    wrong: (w) => log.wrongs.push(w),
  });
  segments.forEach((seg, i) => {
    // نحاكي البث: الكلمات بتوصل وحدة وحدة، وبالآخر final
    const toks = seg.split(' ');
    for (let n = 1; n <= toks.length; n++) s.feed('r' + i, toks.slice(0, n).join(' '), n === toks.length);
  });
  return { s, log };
}

// 1) لا تصادم بين الأسماء بعد التطبيع
const seen = new Map();
NAMES.forEach((x, i) => {
  const k = normalize(x.n).replace(/ /g, '');
  if (seen.has(k)) { fail++; console.log('COLLISION', x.n, NAMES[seen.get(k)].n); }
  seen.set(k, i);
});
eq('count 99', NAMES.length, 99);

// 2) كل القائمة دفعة وحدة بالترتيب
{
  const { s, log } = run([NAMES.map((x) => x.n).join(' ')]);
  eq('all revealed', s.revealed.size, 99);
  eq('no slips', s.slips, 0);
  eq('no wrongs', log.wrongs.length, 0);
}

// 3) نفس الشي بدون تشكيل وبكتابة مختلفة (مثل ما بيطلّعها التعرّف)
{
  const txt = 'الله الرحمن الرحيم الملك القدوس السلام المومن المهيمن العزيز الجبار المتكبر الخالق الباري المصور';
  const { s } = run([txt]);
  eq('variants first 14', s.revealed.size, 14);
}

// 4) لخبطة بالترتيب: قفز عن اسم
{
  const { s, log } = run(['الله الرحمن الملك القدوس']);
  eq('skip -> one slip', s.slips, 1);
  eq('target is the skipped one?', s.target(), 5); // بعد القدوس: السلام
  const r2 = run(['الرحيم الملك'], s.dump());
  eq('filling gap = no extra slip', r2.s.slips, 1);
  eq('gap filled', r2.s.revealed.has(2), true);
}

// 5) الحكي الجانبي ما بينحسب
{
  const { s, log } = run([
    'الله الرحمن الرحيم',
    'استنى شوي خليني افكر شو اللي بعده',
    'والله نسيت',
    'ان شاء الله بتذكره',
    'السلام عليكم',
    'الحمد لله',
    'سبحان الله',
    'لا اله الا الله',
    'هسه بدي اكمل الحفظ من الاول',
  ]);
  eq('chatter ignored', [...s.revealed].sort((a, b) => a - b), [0, 1, 2]);
  eq('chatter no wrongs', log.wrongs, []);
  eq('chatter no slips', s.slips, 0);
}

// 6) اسم غلط وسط الأسماء -> وقف
{
  const { log } = run(['الله الرحمن الرحيم المنعم الملك']);
  eq('wrong name stops', log.wrongs, ['المنعم']);
}
{
  const { log } = run(['المنعم']);
  eq('known wrong alone stops', log.wrongs, ['المنعم']);
}

// 7) اسم من كلمتين وثلاث
{
  const init = { revealed: [...Array(82).keys()], lastSaid: 81 };
  const { s } = run(['الرؤوف مالك الملك ذو الجلال والاكرام المقسط'], init);
  eq('multiword', [82, 83, 84, 85].every((k) => s.revealed.has(k)), true);
  eq('multiword no slips', s.slips, 0);
  const r2 = run(['الرءوف مالك الملك ذو الجلال و الإكرام المقسط'], init);
  eq('multiword split و', [83, 84, 85].every((k) => r2.s.revealed.has(k)), true);
}

// 8) الاسم لحاله بعد سكتة بينحسب
{
  const { s } = run(['الله الرحمن', 'الرحيم']);
  eq('lone name after pause', s.revealed.has(2), true);
}

// 9) غلطة حرف بالتعرّف (تقريبي) — بس للاسم اللي عليه الدور
{
  const init = { revealed: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], lastSaid: 10 };
  const { s } = run(['الخالق البارء المسور'], init);
  eq('fuzzy expected', [11, 12, 13].every((k) => s.revealed.has(k)), true);
  // نفس الغلطة بس الاسم مش عليه الدور -> ما بينحسب
  const r2 = run(['الله الرحمن المسور'], null);
  eq('fuzzy not expected', r2.s.revealed.has(13), false);
}

// 9b) كلمات عادية ما بتنحسب لا اسم ولا اسم غلط، حتى جنب الأسماء
{
  const words = 'السيارة البيت الجامعة المدرسة القهوة الشاي الولد البنت الموضوع الفكرة المشكلة الدرس الامتحان الشغل الكلام الوقت الساعة الصلاة المسجد القرآن الدعاء الذكر الكتاب القلم الباب الأكل الماء الحليب السكر الخبز الليل النهار الطريق الدكتور المعلم الطالب الكورس الحاسوب الكود';
  const { s, log } = run(['الله الرحمن الرحيم ' + words]);
  eq('ordinary words: no extra names', s.revealed.size, 3);
  eq('ordinary words: no wrongs', log.wrongs, []);
}

// 10) جمل فيها كلمات "ال" عادية جنب اسم ما بتوقف
{
  const { log } = run(['الله الرحمن', 'الاسم الثاني الرحيم']);
  eq('al-chatter near name no stop', log.wrongs, []);
}

// 11) نص تراكمي متغيّر (مثل آيفون) ما بيعيد العدّ
{
  const s = new Session(null, {});
  s.feed('a', 'الله الرحمن', false);
  s.feed('a', 'الله الرحمن الرحيم', false);
  s.feed('a', 'الله الرحمن الرحيم الملك', false);
  s.feed('a', 'الله الرحمن الرحيم الملك', true);
  s.feed('b', 'الله الرحمن الرحيم الملك القدوس', true); // جلسة جديدة بتعيد كل النص
  eq('cumulative', s.revealed.size, 5);
  eq('cumulative no slips', s.slips, 0);
}

// ---------- حالات المراجعة ----------
const first5 = { revealed: [0, 1, 2, 3, 4], lastSaid: 4 };

// 12) أذكار فيها أسماء ما بتنحسب
{
  const { s } = run(['صدق الله العظيم'], first5);
  eq('صدق الله العظيم ignored', [s.revealed.size, s.slips], [5, 0]);
  const r2 = run(['لا حول ولا قوة الا بالله العلي العظيم'], first5);
  eq('لا حول ولا قوة ignored', [r2.s.revealed.size, r2.s.slips], [5, 0]);
  const r3 = run(['سبحان الله العظيم', 'سبحان ربي العظيم'], first5);
  eq('سبحان الله العظيم ignored', r3.s.revealed.size, 5);
}

// 13) بعد ما يفوّت اسم ويرجع يعبّيه، اللي عليه الدور بيكمل صح
{
  const { s } = run(['المؤمن المهيمن', 'السلام'], first5);
  eq('gap: slips', s.slips, 1);
  eq('gap: filled', s.revealed.has(5), true);
  eq('gap: target after fill', s.target(), 8);
  const r2 = run(['العزيز الجبار'], s.dump());
  eq('gap: continuing no extra slip', r2.s.slips, 1);
}

// 14) Safari بيعدّل كلمات قبل اللي اعتمدناها
{
  const s = new Session(null, {});
  s.feed('a', 'يا الله الرحمن الرحيم', false);
  s.feed('a', 'يالله الرحمن الرحيم الملك', false);
  s.feed('a', 'يالله الرحمن الرحيم الملك القدوس', true);
  eq('revision: all counted', [...s.revealed].sort((a, b) => a - b), [0, 1, 2, 3, 4]);
  eq('revision: no slips', s.slips, 0);
}

// 15) كلمة حشو قبل اسم لحاله
{
  const { s } = run(['الله الرحمن', 'طيب الرحيم']);
  eq('filler + lone name', s.revealed.has(2), true);
}

// 16) التعرّف بيكتب اسم قريب بدل المتوقّع (الواحد بدل الواجد)
{
  const init = { revealed: [...Array(64).keys()], lastSaid: 63 };
  const { s } = run(['القيوم الواحد'], init);
  eq('confusable -> expected', s.revealed.has(64), true);
  eq('confusable: no slip', s.slips, 0);
  const r2 = run(['الماجد الواحد الصمد'], s.dump());
  eq('confusable: real one later', [65, 66, 67].every((k) => r2.s.revealed.has(k)), true);
}

// 17) ما في قفزة من اسم لحاله لقدّام
{
  const { s } = run(['الله الرحمن الرحيم', 'هسه الكبير'], null);
  eq('lone jump ignored', s.revealed.has(37), false);
}

// ---------- "ال" اختيارية ----------
// 18) كلها بدون ال
{
  const { s, log } = run(['الله رحمن رحيم ملك قدوس سلام مؤمن مهيمن عزيز جبار متكبر']);
  eq('bare: all counted', s.revealed.size, 11);
  eq('bare: no slips', s.slips, 0);
  eq('bare: no wrongs', log.wrongs, []);
}
// 19) مخلوطة
{
  const { s } = run(['الله الرحمن رحيم الملك قدوس والسلام ومؤمن']);
  eq('mixed al', s.revealed.size, 7);
}
// 20) زيادة ال على اسم من كلمتين / نقصانها
{
  const init = { revealed: [...Array(82).keys()], lastSaid: 81 };
  const { s } = run(['الرؤوف المالك الملك ذو جلال واكرام المقسط'], init);
  eq('al added/dropped in multiword', [82, 83, 84, 85].every((k) => s.revealed.has(k)), true);
  const r2 = run(['رؤوف مالك ملك ذو الجلال والاكرام مقسط جامع'], init);
  eq('multiword fully bare', [82, 83, 84, 85, 86].every((k) => r2.s.revealed.has(k)), true);
}
// 21) كلمات عادية بتشبه أسماء بدون ال — ما بتنحسب
{
  const { s, log } = run([
    'ما في مانع', 'واحد اثنين ثلاثة', 'علي جاي هسه', 'هاد حق', 'سلام عليكم', 'ملك الاردن',
    'الله كريم', 'عظيم والله', 'انت كبير', 'نور الدين', 'رشيد صاحبي', 'الحمد لله رب العالمين',
    'الله يعطيك العافية', 'يا رب', 'هادي بنت عمي', 'باقي شوي',
  ], first5); // ملاحظة: "الأول والآخر" اسمين متتاليين فعلاً، فبينحسبوا — مقبول
  eq('bare chatter: no reveals', s.revealed.size, 5);
  eq('bare chatter: no wrongs', log.wrongs, []);
}
// 22) اسم غلط بدون ال: بيوقف بس إذا محاط بأسماء
{
  const { log } = run(['الله الرحمن منعم الرحيم']);
  eq('bare wrong between names', log.wrongs, ['منعم']);
  const r2 = run(['الله الرحمن الرحيم', 'منعم']);
  eq('bare wrong alone ignored', r2.log.wrongs, []);
}
// 23) سرعة: الاسم اللي عليه الدور بيبيّن فوراً (قبل ما تخلص الجملة)، ونص الكلمة ما بيبيّن إشي
{
  const s = new Session(null, {});
  s.feed('a', 'الله الرحمن', false);
  eq('fast: due name revealed on interim', [...s.revealed].sort(), [0, 1]);
  s.feed('a', 'الله الرحمن الرح', false);
  eq('fast: partial word not revealed', s.revealed.size, 2);
  s.feed('a', 'الله الرحمن الرحيم', false);
  eq('fast: completes on interim', s.revealed.has(2), true);
  // اسم لحاله بدون اسم قبله: لسّا بنستنّى (فلترة الحكي)
  const s2 = new Session(null, {});
  s2.feed('b', 'السلام', false);
  eq('fast: lone word waits', s2.revealed.size, 0);
}
// 24) العدّ للتكرار (عيدها ٧ مرات)
{
  const k = NAMES.findIndex((x) => x.n === 'المهيمن');
  eq('count repeats', Session.countName(k, 'المهيمن المهيمن مهيمن يعني المهيمن'), 4);
  const dj = NAMES.findIndex((x) => x.n.startsWith('ذو الجلال'));
  eq('count multi-word repeats', Session.countName(dj, 'ذو الجلال والإكرام ذو الجلال والاكرام'), 2);
  eq('count ignores other names', Session.countName(k, 'العزيز الجبار'), 0);
  const s = new Session({ revealed: [0, 1, 2], lastSaid: 2 }, {});
  s.markConsumed('c', 'الله الرحمن الرحيم الملك الملك الملك');
  s.feed('c', 'الله الرحمن الرحيم الملك الملك الملك القدوس السلام', false);
  eq('consumed words skipped, new ones counted', [...s.revealed].sort((a, b) => a - b), [0, 1, 2, 4, 5]);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
