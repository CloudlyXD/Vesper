import { Dashboard } from './Dashboard';
import { validPanel, type Panel } from './visualSpec';

// Only repair punctuation outside quoted strings. Never complete a partial value.
function decode(source: string) {
  const clean = source.replace(/"(?:[^"\\]|\\.)*"|,(?=\s*[}\]])/g, token => token === ',' ? '' : token);
  try {
    return JSON.parse(clean);
  } catch {
    // A cut-off dashboard can still contain complete, independently valid panels.
    const start = clean.match(/"sections"\s*:\s*\[/);
    if (!start || start.index === undefined) return null;
    let depth = 0, quoted = false, end = 0;
    for (let i = start.index + start[0].length; i < clean.length; i++) {
      const c = clean[i];
      if (quoted && c === '\\') { i++; continue; }
      if (c === '"') quoted = !quoted;
      if (quoted) continue;
      if (c === '{' || c === '[') depth++;
      if (c === '}' || c === ']') {
        if (--depth < 0) break;
        if (depth === 0 && c === '}') end = i + 1;
      }
    }
    if (!end) return null;
    const partial = JSON.parse(clean.slice(0,end) + ']}');
    if (partial.type !== 'dashboard') return null;
    partial.note = [partial.note, 'This report was cut off. Only complete sections are shown.'].filter(Boolean).join(' ');
    return partial;
  }
}

export function looksLikeVisual(source: string) {
  return /^\s*\{/.test(source) && /"type"\s*:\s*"(dashboard|grid|tabs|expand|metrics|insights|table|bar|line|donut|flow|timeline|cards|flashcards|columns|trend|area|scatter|mixed|radar|stack|segments|heatmap|calculator|rings|diagram)"/i.test(source)
    && /"(rows|sections)"\s*:\s*\[/.test(source);
}

export function parseVisual(source: string): Panel | null {
  if (source.length > 64000) return null;
  try {
    const spec = decode(source);
    if (validPanel(spec)) return spec;
    // Keep valid sibling panels and disclose omissions instead of hiding missing data.
    if (spec?.type === 'dashboard' && Array.isArray(spec.sections) && spec.sections.length <= 20) {
      const sections = spec.sections.filter((child: unknown) => validPanel(child, 1));
      const omitted = spec.sections.length - sections.length;
      if (!sections.length || !omitted) return null;
      const warning = omitted + (omitted === 1 ? ' section could' : ' sections could') + ' not be displayed.';
      const partial = { ...spec, sections, note: [spec.note, warning].filter(Boolean).join(' ') };
      if (validPanel(partial)) return partial;
    }
    return null;
  } catch {
    return null;
  }
}

export function VisualFallback({source}: {source: string}) {
  let data;
  try { if (source.length <= 64000) data = JSON.parse(source); } catch { /* incomplete */ }
  const text = (v:unknown) => typeof v === 'string' || typeof v === 'number';
  const rows: unknown = data?.rows;
  const readable = Array.isArray(rows) && rows.length > 0 && rows.length <= 120 &&
    rows.every(row => Array.isArray(row) && row.length >= 2 && row.length <= 32 && row.every(text));
  const headers = data?.columns ?? data?.series;
  return <aside className="my-3 border-l-2 border-current/20 pl-3 text-sm">
    {typeof data?.title === 'string' && <strong>{data.title}</strong>}
    {readable ? <>
      <p className="opacity-75">Showing the data because the visual couldn’t be drawn.</p>
      {Array.isArray(headers) && headers.every(text) && <p className="font-medium">{headers.join(' · ')}</p>}
      <ul className="divide-y divide-current/10">{rows.map((r,i)=>
        <li className="py-1" key={i}>{r.join(' · ')}</li>)}</ul>
      {typeof data?.note === 'string' && <p>{data.note}</p>}
    </> : <p>This visual couldn’t be displayed. Try regenerating the reply.</p>}
  </aside>;
}
export function InlineVisual({ visual }: { visual: Panel }) {
  return <figure className="my-4 min-w-0 text-sm leading-relaxed [overflow-wrap:anywhere]">
    <figcaption className="mb-3 text-base font-semibold">{visual.title}</figcaption>
    <Dashboard panel={visual} hideTitle/>
  </figure>;
}



