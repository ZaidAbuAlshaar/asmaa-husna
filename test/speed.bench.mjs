// كلام سريع: كل الأسماء ورا بعض بنتيجة وحدة بتكبر ٣ كلمات كل مرة (مثل Chrome/Safari)
import { NAMES } from '../js/names.js';
import { Session } from '../js/match.js';
const words = NAMES.map((x) => x.n).join(' ').split(' ');
function run(step, label) {
  let revealedAt = [];
  let ev = 0;
  const s = new Session(null, { reveal: (k) => revealedAt.push([k, ev]), wrong: (w) => console.log('WRONG', w) });
  const t0 = performance.now(); let worst = 0;
  for (let n = step; n < words.length + step; n += step, ev++) {
    const a = performance.now();
    s.feed('k', words.slice(0, Math.min(n, words.length)).join(' '), false);
    worst = Math.max(worst, performance.now() - a);
  }
  const beforeFinal = s.revealed.size;
  s.feed('k', words.join(' '), true);
  const ms = performance.now() - t0;
  console.log(`${label}: ${s.revealed.size}/99 revealed, ${beforeFinal} before final, slips ${s.slips}, total ${ms.toFixed(0)} ms, worst event ${worst.toFixed(1)} ms`);
}
run(1, 'word by word'); run(3, '3 words/event'); run(8, '8 words/event');
