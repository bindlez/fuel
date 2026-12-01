/**
 * Food search. A prepared index stores every word's two-character prefix, so a
 * normal query scans a small candidate bucket instead of the whole table.
 * A query with fewer than three bucket hits widens to one full scan, which keeps
 * fuzzy and mid-word matches ("ana" → banana) working without slowing common queries.
 * No network, no fuzzy library, no allocation beyond the result array.
 */
import type { Food } from '../data/foods';

export interface IndexedFood {
  food: Food;
  /** normalised "apple" */
  n: string;
  /** normalised word starts, for "chicken breast" matching "breast" */
  words: string[];
}

export interface SearchIndex {
  items: IndexedFood[];
  /** Two-character prefix of any word → candidate item indices. */
  buckets: Map<string, number[]>;
}

const DIACRITICS = /[\u0300-\u036f]/g;

export function normalise(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(DIACRITICS, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildIndex(foods: Food[]): SearchIndex {
  const items: IndexedFood[] = new Array(foods.length);
  const buckets = new Map<string, number[]>();

  for (let i = 0; i < foods.length; i++) {
    const n = normalise(foods[i].name);
    const words = n.split(' ').filter(Boolean);
    items[i] = { food: foods[i], n, words };

    // One food may start several words with the same two letters; index it once.
    const seen = new Set<string>();
    const add = (key: string): void => {
      if (key.length < 2 || seen.has(key)) return;
      seen.add(key);
      const list = buckets.get(key);
      if (list) list.push(i);
      else buckets.set(key, [i]);
    };
    add(n.slice(0, 2));
    for (let w = 0; w < words.length; w++) add(words[w].slice(0, 2));
  }

  return { items, buckets };
}

/** Cheap in-order subsequence test: "chkbrst" → "chicken breast". */
function subsequence(needle: string, haystack: string): boolean {
  let i = 0;
  for (let j = 0; j < haystack.length && i < needle.length; j++) {
    if (haystack.charCodeAt(j) === needle.charCodeAt(i)) i++;
  }
  return i === needle.length;
}

function scoreTerm(indexed: IndexedFood, term: string): number {
  if (indexed.n === term) return 120;
  if (indexed.n.startsWith(term)) return 70;
  for (let i = 0; i < indexed.words.length; i++) {
    if (indexed.words[i].startsWith(term)) return 52;
  }
  if (indexed.n.includes(term)) return 30;
  if (term.length >= 3 && subsequence(term, indexed.n)) return 9;
  return 0;
}

interface Scored {
  food: Food;
  score: number;
  len: number;
}

function scan(
  index: SearchIndex,
  candidates: number[] | null,
  terms: string[],
  boosts: Map<string, number>
): Scored[] {
  const out: Scored[] = [];
  const count = candidates ? candidates.length : index.items.length;

  outer: for (let i = 0; i < count; i++) {
    const item = index.items[candidates ? candidates[i] : i];
    let total = 0;
    for (let t = 0; t < terms.length; t++) {
      const termScore = scoreTerm(item, terms[t]);
      if (termScore === 0) continue outer;
      total += termScore;
    }
    const boost = boosts.get(item.food.id);
    out.push({ food: item.food, score: total + (boost ?? 0), len: item.food.name.length });
  }

  return out;
}

/**
 * @param index prepared food index
 * @param query raw user input
 * @param boosts usage count / recency bonus keyed by food id
 */
export function searchFoods(
  index: SearchIndex,
  query: string,
  boosts: Map<string, number> = new Map(),
  limit = 40
): Food[] {
  const normalised = normalise(query);
  if (!normalised) return [];
  const terms = normalised.split(' ');
  const bucket =
    terms[0].length >= 2 ? index.buckets.get(terms[0].slice(0, 2)) : undefined;

  let scored = bucket ? scan(index, bucket, terms, boosts) : scan(index, null, terms, boosts);

  // Buckets only know word starts. When a bucket is thin, widen with one full
  // scan so mid-word and fuzzy matches ("ana" → banana, "reast" → chicken
  // breast) still appear. Broad queries skip this and stay on the fast path.
  if (bucket && scored.length < 3) {
    const seen = new Set<string>();
    const merged: Scored[] = [];
    for (const item of scored) {
      seen.add(item.food.id);
      merged.push(item);
    }
    for (const item of scan(index, null, terms, boosts)) {
      if (!seen.has(item.food.id)) merged.push(item);
    }
    scored = merged;
  }

  scored.sort((a, b) => b.score - a.score || a.len - b.len);
  const out: Food[] = [];
  const count = Math.min(limit, scored.length);
  for (let i = 0; i < count; i++) out.push(scored[i].food);
  return out;
}