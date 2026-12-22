// Run: node tests/matching.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { maxWeightMatching } from '../matching/pairing.js';
import { HARD_BLOCKS, SCALES, WEIGHTS, closeness, compatible, firstMatches, rematch } from '../matching/rules.js';

const window = {};
new Function('window', readFileSync(new URL('../js/questions.js', import.meta.url), 'utf8'))(window);
const questions = Object.fromEntries(window.DOD_QUESTIONS.map((q) => [q.id, Object.keys(q.options)]));

// Repeatable random numbers.
let seed = 7;
const random = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (list) => list[Math.floor(random() * list.length)];

// Rules cover exactly the questions and answers on the site.
assert.deepEqual([...Object.keys(WEIGHTS), ...Object.keys(HARD_BLOCKS)].sort(), Object.keys(questions).sort());
for (const [q, scale] of Object.entries(SCALES)) assert.deepEqual(Object.keys(scale).sort(), [...questions[q]].sort());
for (const [q, pairs] of Object.entries(HARD_BLOCKS)) pairs.flat().forEach((k) => assert(questions[q].includes(k)));

// Blocks.
const same = Object.fromEntries(Object.entries(questions).map(([q, options]) => [q, options[0]]));
const guest = (id, more = {}) => ({
  id, age: 30, gender: 'woman', open_to: ['woman'], age_min: 25, age_max: 35, strikes: {}, ...more,
  answers: { ...same, ...more.answers },
});
const ok = (a, b) => {
  const result = compatible(guest('a', a), guest('b', b));
  assert.equal(compatible(guest('b', b), guest('a', a)), result, 'same answer both ways round');
  return result;
};
assert(ok({}, {}));
assert(!compatible(guest('a'), guest('a')), 'never matched with themselves');
assert(!ok({ gender: 'man' }, {}), 'gender must fit both ways');
assert(ok({ gender: 'man', open_to: ['woman'] }, { open_to: ['man', 'woman'] }));
assert(!ok({ age: 36 }, {}));
assert(ok({ age: 35 }, {}));
const ages = (x, y) => ok({ age: x, age_min: 18, age_max: 99 }, { age: y, age_min: 18, age_max: 99 });
assert(!ages(21, 23) && !ages(18, 40), 'under 22 never with over 22');
assert(ages(18, 21) && ages(18, 22) && ages(22, 22) && ages(22, 40) && ages(23, 40));
assert(!ok({ answers: { kids: 'yes' } }, { answers: { kids: 'no' } }));
assert(ok({ answers: { kids: 'open' } }, { answers: { kids: 'no' } }));
assert(!ok({ answers: { intent: 'long_term' } }, { answers: { intent: 'monogamy_for_now' } }));
assert(!ok({ strikes: { smoking: ['occasionally', 'regularly'] } }, { answers: { smoking: 'regularly' } }));
assert(!ok({ strikes: { smoking: ['never'] } }, {}), 'can strike their own answer');

// Closeness.
assert.equal(closeness(guest('a'), guest('b')), 1000);
const lose = (q, x) => 1000 - closeness(guest('a'), guest('b', { answers: { [q]: x } }));
assert(lose('values', 'family') > lose('conflict', 'cool_off'));
assert(lose('conflict', 'cool_off') > lose('care', 'time'));
assert(lose('care', 'time') > lose('fun', 'stay_in'));
assert(lose('smoking', 'regularly') > lose('smoking', 'occasionally'));

// Pairing: compare with every possible answer on thousands of small random crowds.
function bestTotal(n, w) {
  const best = new Float64Array(1 << n);
  for (let set = 1; set < 1 << n; set++) {
    const i = 31 - Math.clz32(set);
    const rest = set ^ (1 << i);
    best[set] = best[rest];
    for (let j = 0; j < i; j++) {
      if (rest & (1 << j) && w[i][j]) best[set] = Math.max(best[set], w[i][j] + best[rest ^ (1 << j)]);
    }
  }
  return best[(1 << n) - 1];
}
function checkPartners(partner, w) {
  let total = 0;
  partner.forEach((j, i) => {
    if (j < 0) return;
    assert.equal(partner[j], i);
    assert(w[i][j] > 0);
    if (i < j) total += w[i][j];
  });
  return total;
}
for (let run = 0; run < 6000; run++) {
  const n = 1 + Math.floor(random() * 13);
  const density = random();
  const range = pick([1, 3, 20, 1000]);
  const bonus = pick([0, n * 1001]);
  const w = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) {
    if (random() < density) w[i][j] = w[j][i] = bonus + 1 + Math.floor(random() * range);
  }
  assert.equal(checkPartners(maxWeightMatching(n, (i, j) => w[i][j]), w), bestTotal(n, w), `run ${run}`);
}

// As many pairs as possible comes before closeness: a-b are the closest, but a-c + b-d pairs everyone.
const far = { values: 'family', conflict: 'cool_off' };
const four = [
  guest('a', { gender: 'woman', open_to: ['woman', 'man'] }),
  guest('b', { gender: 'woman', open_to: ['woman', 'man'] }),
  guest('c', { gender: 'man', open_to: ['woman'], answers: far }),
  guest('d', { gender: 'man', open_to: ['woman'], answers: far }),
];
assert.equal(firstMatches(four).pairs.length, 2);
assert.deepEqual(firstMatches([]), { pairs: [], unmatched: [] });
assert.deepEqual(firstMatches([guest('a')]).unmatched, ['a']);

// Re-match: closest free guest, nobody twice, two matches at most.
const me = guest('me');
const free = [guest('ex'), guest('near', { answers: { fun: 'stay_in' } }), guest('far', { answers: far })];
assert.equal(rematch(me, free, new Map([['me', ['ex']]])).id, 'near');
assert.equal(rematch(me, free, new Map([['me', ['ex']], ['near', ['x', 'y']]])).id, 'far');
assert.equal(rematch(me, free, new Map([['me', ['ex', 'z']]])), null);
assert.equal(rematch(me, [], new Map()), null);

console.log('all matching checks passed');
