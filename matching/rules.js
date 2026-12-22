// Who may be paired, and how close two people are. Keys match js/questions.js.
// Guests look like a profiles row: { id, age, gender, open_to, age_min, age_max, answers, strikes }.

import { maxWeightMatching } from './pairing.js';

// Pairs that never happen, whatever the rest looks like.
export const HARD_BLOCKS = {
  kids: [['yes', 'no']],
  intent: [['long_term', 'monogamy_for_now']],
};

// Values count most, conflict next, fun least.
export const WEIGHTS = {
  recharging: 1, pace: 1, values: 3, conflict: 2, fun: 0.5, care: 1,
  future: 1, home: 1, smoking: 1, drugs: 1, nightlife: 1,
};

// Answers that sit on a line: neighbours are closer than opposite ends.
// Every other question is same answer = 1, different = 0.
export const SCALES = {
  recharging: { alone: 0, one_or_two: 1, depends: 1.5, group: 3 },
  pace: { planned: 0, mix: 1, spontaneous: 2 },
  home: { daily_tidy: 0, weekly_tidy: 1, own_way: 2, relaxed: 3 },
  smoking: { never: 0, occasionally: 1, regularly: 2 },
  drugs: { never: 0, occasionally: 1, regularly: 2 },
  nightlife: { rarely: 0, now_and_then: 1, often: 2, most_weekends: 3 },
};

const MAX_MATCHES = 2; // the first match plus one re-match
const FULL_SCORE = 1000;
const TOTAL_WEIGHT = Object.values(WEIGHTS).reduce((a, b) => a + b, 0);

const accepts = (a, b) =>
  a.open_to.includes(b.gender) && b.age >= a.age_min && b.age <= a.age_max;

// Under 22s and over 22s never meet, whatever ranges they typed; 22 goes with either.
const ageGroupsClash = (a, b) => Math.min(a.age, b.age) < 22 && Math.max(a.age, b.age) > 22;

const strikesOut = (a, b) =>
  Object.keys(WEIGHTS).some((q) => a.strikes[q]?.includes(b.answers[q]));

const hardBlocked = (a, b) =>
  Object.entries(HARD_BLOCKS).some(([q, pairs]) => pairs.some(([x, y]) =>
    (a.answers[q] === x && b.answers[q] === y) || (a.answers[q] === y && b.answers[q] === x)));

export function compatible(a, b) {
  return a.id !== b.id && accepts(a, b) && accepts(b, a) && !ageGroupsClash(a, b)
    && !hardBlocked(a, b) && !strikesOut(a, b) && !strikesOut(b, a);
}

function closenessOn(question, x, y) {
  const scale = SCALES[question];
  if (!scale) return x === y ? 1 : 0;
  const ends = Object.values(scale);
  return 1 - Math.abs(scale[x] - scale[y]) / (Math.max(...ends) - Math.min(...ends));
}

/** 0 (nothing in common) to 1000 (same answers everywhere). */
export function closeness(a, b) {
  let sum = 0;
  for (const q in WEIGHTS) sum += WEIGHTS[q] * closenessOn(q, a.answers[q], b.answers[q]);
  return Math.round((sum / TOTAL_WEIGHT) * FULL_SCORE);
}

/**
 * First matches, once check-in closes. Pairs as many guests as possible; among all
 * ways to do that, picks the one with the highest total closeness.
 */
export function firstMatches(guests) {
  // One extra pair always outweighs any gain in closeness.
  const pairBonus = guests.length * (FULL_SCORE + 1);
  const partner = maxWeightMatching(guests.length, (i, j) =>
    compatible(guests[i], guests[j]) ? pairBonus + closeness(guests[i], guests[j]) : 0);

  const pairs = [];
  const unmatched = [];
  partner.forEach((j, i) => {
    if (j < 0) unmatched.push(guests[i].id);
    else if (i < j) pairs.push({ a: guests[i].id, b: guests[j].id, closeness: closeness(guests[i], guests[j]) });
  });
  return { pairs, unmatched };
}

/**
 * The re-match at the gate: the closest guest who is free right now, or null.
 * `free` holds the guests who are alive with no current match.
 * `met` maps a guest's id to the ids they have already been matched with.
 */
export function rematch(guest, free, met) {
  const past = (g) => met.get(g.id) ?? [];
  if (past(guest).length >= MAX_MATCHES) return null;
  let best = null;
  for (const other of free) {
    if (past(other).length >= MAX_MATCHES || past(guest).includes(other.id) || !compatible(guest, other)) continue;
    const score = closeness(guest, other);
    if (!best || score > best.closeness) best = { id: other.id, closeness: score };
  }
  return best;
}
