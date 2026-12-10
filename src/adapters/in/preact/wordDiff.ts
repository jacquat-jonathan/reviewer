import type { Hunk, Line } from '../../../domain/types';
import { pairLines } from './pairLines';

/** A [start, end) span of characters in a line. */
export type Range = [number, number];

const TOKEN = /\w+|\s+|[^\w\s]/g;
/** Lines with more tokens than this, multiplied, are not compared (the comparison grows with the product). */
const MAX_WORK = 40_000;
/** Below this share of characters in common, the lines are rewritten rather than edited: mark nothing. */
const MIN_SIMILARITY = 0.5;

function tokenize(text: string): { text: string; start: number }[] {
  return [...text.matchAll(TOKEN)].map((m) => ({ text: m[0], start: m.index }));
}

/** Join ranges that touch, so a run of changed tokens is one mark. */
function merge(ranges: Range[]): Range[] {
  const out: Range[] = [];
  for (const r of ranges) {
    const last = out.at(-1);
    if (last && last[1] === r[0]) last[1] = r[1];
    else out.push([r[0], r[1]]);
  }
  return out;
}

/** The characters that differ between two versions of a line, by word. Null when the lines are too long
 *  or too different for word marks to help. */
export function changedRanges(a: string, b: string): { old: Range[]; new: Range[] } | null {
  const ta = tokenize(a);
  const tb = tokenize(b);
  if (ta.length * tb.length > MAX_WORK) return null;
  // Longest common subsequence of tokens, filled from the end so it can be read from the start.
  const lcs = Array.from({ length: ta.length + 1 }, () => new Uint16Array(tb.length + 1));
  for (let i = ta.length - 1; i >= 0; i--)
    for (let j = tb.length - 1; j >= 0; j--)
      lcs[i][j] = ta[i].text === tb[j].text ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  const oldRanges: Range[] = [];
  const newRanges: Range[] = [];
  let common = 0;
  let i = 0;
  let j = 0;
  const span = (t: { text: string; start: number }): Range => [t.start, t.start + t.text.length];
  while (i < ta.length || j < tb.length) {
    if (i < ta.length && j < tb.length && ta[i].text === tb[j].text) {
      common += ta[i].text.length;
      i++;
      j++;
    } else if (j < tb.length && (i === ta.length || lcs[i][j + 1] >= lcs[i + 1][j])) {
      newRanges.push(span(tb[j++]));
    } else {
      oldRanges.push(span(ta[i++]));
    }
  }
  if (a.length + b.length > 0 && (2 * common) / (a.length + b.length) < MIN_SIMILARITY) return null;
  return { old: merge(oldRanges), new: merge(newRanges) };
}

/** Wrap the given character ranges of a highlighted line in <mark> elements. A mark never crosses one of the
 *  highlighter's tags: it closes before the tag and opens again after it. An entity counts as one character. */
export function markRanges(html: string, ranges: Range[]): string {
  if (!ranges.length) return html;
  let out = '';
  let pos = 0;
  let r = 0;
  let open = false;
  let i = 0;
  while (i < html.length) {
    if (html[i] === '<') {
      const end = html.indexOf('>', i) + 1;
      if (open) out += '</mark>';
      open = false;
      out += html.slice(i, end);
      i = end;
      continue;
    }
    const end = html[i] === '&' ? html.indexOf(';', i) + 1 : i + 1;
    while (r < ranges.length && ranges[r][1] <= pos) r++;
    const marked = r < ranges.length && ranges[r][0] <= pos;
    if (marked !== open) out += marked ? '<mark class="wd">' : '</mark>';
    open = marked;
    out += html.slice(i, end);
    i = end;
    pos++;
  }
  return open ? `${out}</mark>` : out;
}

const clean = (l: Line) => l.text.replace(/\r$/, '');

/** The changed words of each removed line and the added line it pairs with (the same pairs as the split view). */
export function wordHighlights(hunk: Hunk): Map<Line, Range[]> {
  const marks = new Map<Line, Range[]>();
  for (const { left, right } of pairLines(hunk)) {
    if (left?.kind !== 'del' || right?.kind !== 'add') continue;
    const ranges = changedRanges(clean(left), clean(right));
    if (!ranges) continue;
    marks.set(left, ranges.old);
    marks.set(right, ranges.new);
  }
  return marks;
}
