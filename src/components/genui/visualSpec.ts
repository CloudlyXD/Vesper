import type { Basic } from './BasicVisual';

export const palette = {
  blue: '#3986e8', green: '#159d79', amber: '#e49722', red: '#e44a49',
  gray: '#92949b', purple: '#9465db', teal: '#13aabd', pink: '#db5681',
};
export type Tone = keyof typeof palette;
export type Cell = string | number | { text: string; tone: Tone };
export type Plot = {
  type: 'columns' | 'area' | 'trend' | 'scatter' | 'mixed' | 'radar';
  series: string[];
  rows: [string, ...number[]][];
  colors?: Tone[];
  tones?: Tone[];
  levels?: string[];
  x?: number[];
  unit?: string;
  clock?: boolean;
};
export type Stacks = {
  type: 'stack' | 'segments' | 'heatmap';
  series: string[];
  rows: [string, ...number[]][];
  colors?: Tone[];
  unit?: string;
  notes?: string[];
};
export type Calculator = {
  type: 'calculator';
  rows: [string, number, number, number, number][];
  operation: 'sum' | 'product' | 'difference' | 'ratio';
  unit?: string;
  result: string;
};
export type Panel = { title: string; note?: string } & (
  | { type: 'dashboard' | 'grid' | 'tabs' | 'expand'; sections: Panel[] }
  | { type: 'metrics' | 'insights'; rows: [string, string, string?, Tone?][] }
  | { type: 'table'; columns: string[]; rows: Cell[][] }
  | { type: 'rings'; rows: [string,number,number,Tone?][] }
  | { type: 'diagram'; rows: [string,number,number,Tone?][]; edges: [number,number][] }
  | { type: 'line'; rows: [string, number][]; unit?: string }
  | Basic | Plot | Stacks | Calculator
);

const label = (v: unknown): v is string => typeof v === 'string' && !!v.trim() && v.length <= 500;
const numeric = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e15;
const tone = (v: unknown) => typeof v === 'string' && Object.hasOwn(palette,v);
const strings = (v: unknown, min: number, max: number) =>
  Array.isArray(v) && v.length >= min && v.length <= max && v.every(label);

export function validPanel(p: any, depth = 0): p is Panel {
  if (depth > 3 || !label(p?.title) || (p.note !== undefined && !label(p.note)) ||
      (p.unit !== undefined && typeof p.unit !== 'string')) return false;
  const { type, sections, rows, series, colors, notes, levels, x, tones, columns } = p;
  if (['dashboard','tabs','grid','expand'].includes(type)) {
    return Array.isArray(sections) && sections.length > 0 && sections.length <= 20 &&
      sections.every(child => validPanel(child, depth + 1));
  }
  if (!Array.isArray(rows) || !rows.length || rows.length > 120 || !rows.every(Array.isArray)) return false;
  switch (type) {
    case 'flow': case 'timeline': case 'cards': case 'flashcards':
      return rows.length >= 2 && rows.every(r => strings(r,2,2));
    case 'bar': case 'line': case 'donut':
      return rows.length >= 2 && rows.every(r => r.length === 2 && label(r[0]) && numeric(r[1]) &&
        (type === 'line' || r[1] >= 0)) &&
        (type !== 'donut' || (rows.length <= 12 && rows.some(r => r[1] > 0)));
    case 'rings':
      return rows.length <= 12 && rows.every(r => r.length >= 3 && r.length <= 4 &&
        label(r[0]) && numeric(r[1]) && numeric(r[2]) && r[2] > 0 && r[1] >= 0 &&
        (r[3] === undefined || tone(r[3])));
    case 'diagram':
      return rows.length <= 18 && rows.every(r => r.length >= 3 && r.length <= 4 && label(r[0]) &&
        Number.isInteger(r[1]) && r[1] >= 0 && r[1] <= 5 && Number.isInteger(r[2]) && r[2] >= 0 && r[2] <= 8 &&
        (r[3] === undefined || tone(r[3]))) &&
        new Set(rows.map(r => r[1]+','+r[2])).size === rows.length &&
        Array.isArray(p.edges) && p.edges.length <= 36 && p.edges.every((e:unknown) =>
          Array.isArray(e) && e.length === 2 && e[0] !== e[1] && e.every(i=>Number.isInteger(i) && i>=0 && i<rows.length));
    case 'metrics':
    case 'insights':
      return rows.length <= 12 && rows.every(r => r.length >= 2 && r.length <= 4 &&
        label(r[0]) && label(r[1]) && (r[2] === undefined || typeof r[2] === 'string') &&
        (r[3] === undefined || tone(r[3])));
    case 'table':
      return strings(columns,2,12) && rows.every(r => r.length === columns.length &&
        r.every(c => label(c) || numeric(c) || (label(c?.text) && tone(c.tone))));
    case 'calculator':
      return label(p.result) && ['sum','product','difference','ratio'].includes(p.operation) &&
        rows.length >= 2 && rows.length <= 6 &&
        (rows.length === 2 || ['sum','product'].includes(p.operation)) &&
        rows.every(r => r.length === 5 && label(r[0]) && r.slice(1).every(numeric) &&
          r[1] < r[2] && r[3] > 0 && r[3] <= r[2]-r[1] && r[4] >= r[1] && r[4] <= r[2]);
    case 'stack': case 'segments': case 'heatmap':
    case 'columns': case 'trend': case 'area': case 'scatter': case 'mixed': case 'radar':
      if (!strings(series,1,type === 'heatmap' ? 31 : 8) ||
          !rows.every(r => r.length === series.length+1 && label(r[0]) && r.slice(1).every(numeric))) return false;
      if (colors !== undefined && (!Array.isArray(colors) || colors.length !== series.length || !colors.every(tone))) return false;
      if (notes !== undefined && !strings(notes,rows.length,rows.length)) return false;
      if (tones !== undefined && (series.length !== 1 || !Array.isArray(tones) || tones.length !== rows.length || !tones.every(tone))) return false;
      if (type === 'stack' || type === 'segments')
        return rows.every(r => r.slice(1).every(n => n >= 0) && r.slice(1).some(n => n > 0));
      if (type === 'heatmap') return true;
      if (rows.length < 2 || (type === 'mixed' && series.length < 2)) return false;
      if (type === 'radar') return rows.length >= 3 && rows.length <= 12 && rows.every(r => r.slice(1).every(n => n >= 0));
      if (p.clock !== undefined && typeof p.clock !== 'boolean') return false;
      if (levels !== undefined && (!strings(levels,2,10) ||
          !rows.every(r => r.slice(1).every(n => Number.isInteger(n) && n >= 0 && n < levels.length)))) return false;
      return x === undefined || (Array.isArray(x) && x.length === rows.length &&
        x.every((n,i) => numeric(n) && (!i || n > x[i-1])));
    default: return false;
  }
}

