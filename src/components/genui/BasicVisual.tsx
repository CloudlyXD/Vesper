import { useState } from 'react';
import { ArrowDown, ChevronDown } from 'lucide-react';

export type Chart = { type: 'bar' | 'donut'; rows: [string, number][]; unit?: string };
export type Basic = Chart | { type: 'cards' | 'flow' | 'timeline' | 'flashcards'; rows: [string, string][] };
const colors = ['#8b5cf6','#0d9488','#e99022','#db5681','#4284df','#87a629',
  '#b453db','#0891b2','#b45309','#ef4444','#6366f1','#059669'];
const tile = 'rounded-xl border border-current/15 p-3';


function DataChart({ type, rows, unit }: Chart) {
  const [selected, setSelected] = useState(0);
  const active = Math.min(selected, rows.length - 1);
  const values = rows.map(row => row[1]);
  const max = Math.max(...values);

  const total = values.reduce((sum, value) => sum + value, 0);
  const format = (n: number) => String(n) + (unit ? ' ' + unit : '');
  const share = (n: number) => n / total * 100;
  let end = 0;

  return <div className={type === 'donut' ? 'flex flex-wrap items-center gap-4' : ''}>
    {type === 'donut' && (
      <div aria-hidden="true" className="mx-auto grid size-36 place-items-center rounded-full"
        style={{ background: 'conic-gradient(' + values.map((value, i) => {
          const start = end;
          end += share(value);
          return colors[i] + ' ' + start + '% ' + end + '%';
        }).join(',') + ')' }}>
        <div className="grid size-24 place-items-center rounded-full bg-white dark:bg-neutral-900 font-semibold tabular-nums">
          {share(values[active]).toFixed(1)}%
        </div>
      </div>
    )}
    <div className="min-w-0 flex-1 basis-48 space-y-1">
      {rows.map(([label,value],i) => {
        const entry = <span className="flex flex-wrap items-center gap-x-2">
          {type === 'donut' && <span className="size-2.5 rounded-full" style={{ background: colors[i] }}/>}
          <span className="flex-1">{label}</span>
          <strong className="font-semibold tabular-nums">{format(value)}</strong>
        </span>;
        if (type === 'bar') return <div key={i} className="py-1">
          {entry}
          <div className="mt-1 h-2 rounded-full bg-current/10">
            <div className="h-full rounded-full bg-indigo-500"
              style={{ width: (max ? value / max * 100 : 0) + '%' }}/>
          </div>
        </div>;
        return <button key={i} type="button" aria-pressed={active === i}
          className="w-full rounded-lg p-2 text-left hover:bg-current/10 aria-pressed:ring-1 aria-pressed:ring-current/25"
          onFocus={() => setSelected(i)} onClick={() => setSelected(i)} onPointerEnter={() => setSelected(i)}>
          {entry}
          {type === 'donut' && <span className="sr-only">{share(value).toFixed(1)}%</span>}
        </button>;
      })}
    </div>
  </div>;
}

export function BasicVisual({ visual }: { visual: Basic }) {
  switch (visual.type) {

    case 'bar':
    case 'donut':
      return <DataChart {...visual}/>;

    case 'flashcards':
      return <div className="space-y-2">{visual.rows.map(([question,answer],i) =>
        <details key={i} className={tile + ' group'}>
          <summary className="flex cursor-pointer items-center justify-between gap-2 font-medium">
            {question}<ChevronDown className="size-4 shrink-0 group-open:rotate-180"/>
          </summary>
          <p className="pt-2">{answer}</p>
        </details>)}</div>;
    case 'timeline':
      return <ol className="ml-2">{visual.rows.map(([date,event],i) =>
        <li key={i} className="relative border-l-2 border-current/20 pl-5 pb-4 last:border-transparent last:pb-0">
          <span className="absolute -left-[6px] top-1.5 size-2.5 rounded-full bg-current opacity-60"/>
          <strong className="font-semibold">{date}</strong><p>{event}</p>
        </li>)}</ol>;
    case 'flow':
      return <ol>{visual.rows.map(([step,detail],i) =>
        <li key={i}>
          {i > 0 && <ArrowDown aria-hidden className="mx-auto my-1 size-4 opacity-50"/>}
          <div className={tile + ' flex items-start gap-3'}>
            <span className="grid size-6 shrink-0 place-items-center rounded-full border border-current/25 text-xs font-medium">{i+1}</span>
            <div><strong>{step}</strong><p>{detail}</p></div>
          </div>
        </li>)}</ol>;
    case 'cards':
      return <dl className="divide-y divide-current/10 leading-[1.5]">
        {visual.rows.map(([label, detail], i) => (
          <div key={i} className="py-2 first:pt-0 last:pb-0">
            <dt className="inline font-semibold">{label}</dt>{' '}
            <dd className="inline"><span aria-hidden="true" className="opacity-50">— </span>{detail}</dd>
          </div>
        ))}
      </dl>;
  }
}



