/**
 * Food search. A prepared index stores every two-character pair in a name, so a
 * query scans a small candidate bucket instead of the whole table and mid-word
 * matches ("ana" → banana) do not disappear as the table grows.
 * A query with fewer than three bucket hits widens to one full scan, which also
 * covers subsequence abbreviations ("chkbrst").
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
  /** Two-character pair anywhere in a word → candidate item indices. */
  buckets: Map<string, number[]>;
}

const DIACRITICS = /[\u0300-\u036f]/g;

/** A deliberately small synonym map for the words that actually block a log. */
const SYNONYMS: Record<string, string> = {
  coke: 'cola',
  capsicum: 'pepper',
  aubergine: 'eggplant',
  courgette: 'zucchini',
  arugula: 'rocket',
  prawn: 'shrimp',
  prawns: 'shrimp',
  yoghurt: 'yogurt',
  chikn: 'chicken',
  chkn: 'chicken',
  beet: 'beetroot',
  soda: 'cola',
};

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

    // One food may contain the same pair several times; index it once.
    const seen = new Set<string>();
    const add = (key: string): void => {
      if (key.length < 2 || seen.has(key)) return;
      seen.add(key);
      const list = buckets.get(key);
      if (list) list.push(i);
      else buckets.set(key, [i]);
    };
    for (let w = 0; w < words.length; w++) {
      const word = words[w];
      for (let c = 0; c + 2 <= word.length; c++) add(word.slice(c, c + 2));
    }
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

/** One edit (including a transposition), bounded so it stays cheap. */
function withinOne(a: string, b: string): boolean {
  if (a === b) return true;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < la && j < lb) {
    if (a.charCodeAt(i) === b.charCodeAt(j)) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (la > lb) {
      i++;
    } else if (lb > la) {
      j++;
    } else if (
      i + 1 < la &&
      j + 1 < lb &&
      a.charCodeAt(i) === b.charCodeAt(j + 1) &&
      a.charCodeAt(i + 1) === b.charCodeAt(j)
    ) {
      // Adjacent transposition: "chiken" → "chicken".
      i += 2;
      j += 2;
    } else {
      i++;
      j++;
    }
  }
  if (i < la || j < lb) edits++;
  return edits <= 1;
}

/** Only used when the normal index returns almost nothing. */
function fuzzyScore(indexed: IndexedFood, terms: string[]): number {
  let total = 0;
  for (let t = 0; t < terms.length; t++) {
    const term = terms[t];
    if (term.length < 3) return 0;
    let hit = withinOne(term, indexed.n) ? 1 : 0;
    if (!hit) {
      for (let w = 0; w < indexed.words.length; w++) {
        if (indexed.words[w].length >= 3 && withinOne(term, indexed.words[w])) {
          hit = 1;
          break;
        }
      }
    }
    if (!hit) return 0;
    total += 8;
  }
  return total;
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
  // Rewrite in place: this array is local to the query.
  for (let i = 0; i < terms.length; i++) {
    const synonym = SYNONYMS[terms[i]];
    if (synonym) terms[i] = synonym;
  }
  const bucket =
    terms[0].length >= 2 ? index.buckets.get(terms[0].slice(0, 2)) : undefined;

  let scored = bucket ? scan(index, bucket, terms, boosts) : scan(index, null, terms, boosts);

  // A bucket can still miss a subsequence or an unusual spelling. When it is
  // thin, widen with one full scan so fuzzy matches ("chkbrst" → chicken
  // breast) still appear. Broad queries skip this and stay on the fast path.
  if (scored.length < 3) {
    const seen = new Set<string>();
    const merged: Scored[] = [];
    for (const item of scored) {
      seen.add(item.food.id);
      merged.push(item);
    }
    for (const item of scan(index, null, terms, boosts)) {
      if (!seen.has(item.food.id)) merged.push(item);
    }
    // Still empty: allow one typo per term over the widened set. Only a query
    // that found nothing pays for this, so the common path stays flat.
    if (merged.length === 0) {
      for (const item of index.items) {
        if (seen.has(item.food.id)) continue;
        const score = fuzzyScore(item, terms);
        if (!score) continue;
        seen.add(item.food.id);
        merged.push({
          food: item.food,
          score: score + (boosts.get(item.food.id) ?? 0),
          len: item.food.name.length,
        });
      }
    }
    scored = merged;
  }

  scored.sort((a, b) => b.score - a.score || a.len - b.len);
  const out: Food[] = [];
  const count = Math.min(limit, scored.length);
  for (let i = 0; i < count; i++) out.push(scored[i].food);
  return out;
}