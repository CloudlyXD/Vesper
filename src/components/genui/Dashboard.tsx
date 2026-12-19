import { useId, useState } from 'react';
import {
  Circle, CircleAlert, CircleCheck, Info, Shield, Sun, Target, TrendingDown,
  TrendingUp, TriangleAlert, Zap, type LucideIcon,
} from 'lucide-react';
import { BasicVisual } from './BasicVisual';
import { palette, type Calculator, type Panel, type Stacks, type Tone } from './visualSpec';
import { PlotView, paint, numberText } from './PlotView';

const insightIcons = new Map<string, LucideIcon>([
  ['shield', Shield], ['sun', Sun], ['alerttriangle', TriangleAlert], ['trianglealert', TriangleAlert],
  ['alertcircle', CircleAlert], ['circlealert', CircleAlert], ['circle', Circle],
  ['checkcircle', CircleCheck], ['circlecheck', CircleCheck], ['trendingup', TrendingUp],
  ['trendingdown', TrendingDown], ['zap', Zap], ['info', Info], ['target', Target],
]);

function InsightIcon({ value, tone }: { value: string; tone?: Tone }) {
  const token = value.trim();
  const key = token.toLowerCase().replace(/^lucide[:_-]?/, '').replace(/[-_ ]/g, '');
  const Icon = insightIcons.get(key);
  // Preserve a single symbol or joined emoji. Never put arbitrary text in this column.
  const symbol = /^(?:\p{Extended_Pictographic}|\p{Sm}|\p{So})(?:\uFE0F|\p{Emoji_Modifier}|\u200D\p{Extended_Pictographic})*$/u;
  if (!Icon && !symbol.test(token)) return null;
  return <span aria-hidden="true" className={'inline-flex h-6 w-5 shrink-0 items-center justify-center whitespace-nowrap '+(tone ? ink[tone] : '')}>
    {Icon ? <Icon size={17}/> : token}
  </span>;
}

const ink: Record<Tone,string> = {
  amber:'text-amber-700 dark:text-amber-300', green:'text-emerald-700 dark:text-emerald-400',
  red:'text-red-700 dark:text-red-400', blue:'text-blue-700 dark:text-blue-400',
  gray:'text-neutral-600 dark:text-neutral-300', purple:'text-purple-700 dark:text-purple-300',
  teal:'text-teal-700 dark:text-teal-300', pink:'text-pink-700 dark:text-pink-300',
};

function Matrix({data}: {data: Stacks}) {
  const {type, rows, series, colors, notes, unit} = data;
  const [selected, select] = useState([0,0]);
  const [a,b] = [Math.min(selected[0],rows.length-1),Math.min(selected[1],series.length-1)];
  const values = rows.map(([, ...nums]) => nums);
  const flat = values.flat();
  const min = Math.min(...flat), max = Math.max(...flat);
  const fmt = (n:number) => numberText(n)+(unit ? ' '+unit : '');
  if (type === 'heatmap') return <>
    <p className="mb-2 text-xs" aria-live="polite">{rows[a][0]} · {series[b]} · <b>{fmt(values[a][b])}</b></p>
    <div className="overflow-x-auto"><table className="border-separate border-spacing-1 text-xs">
      <thead><tr><th/>{series.map((s,j)=><th key={j}>{s}</th>)}</tr></thead>
      <tbody>{values.map((r,i)=><tr key={i}><th className="pr-2 text-left">{rows[i][0]}</th>
        {r.map((n,j)=><td key={j}><button type="button" className="block min-w-9 rounded-md p-2 tabular-nums"
          style={{backgroundColor:paint(0,colors)+Math.round(15+85*(n-min)/(max-min||1)).toString(16).padStart(2,'0')}}
          onFocus={()=>select([i,j])} onClick={()=>select([i,j])} onPointerEnter={()=>select([i,j])}>{numberText(n)}</button></td>)}
      </tr>)}</tbody></table></div>
  </>;
  return <div className="space-y-3">
    {type === 'stack' && <div className="flex flex-wrap gap-x-4 text-xs">{series.map((s,j)=>
      <span key={j}><span className="mr-1 inline-block size-2.5 rounded-sm" style={{background:paint(j,colors)}}/>{s}</span>)}</div>}
    {values.map((r,i) => {
      const total = r.reduce((sum,n)=>sum+n,0);
      return <div key={i} className="border-b border-current/10 pb-3 last:border-0 last:pb-0">
        <div className="mb-1 flex flex-wrap justify-between gap-x-2"><b>{rows[i][0]}</b><span>{fmt(total)}</span></div>
        <div className={'flex overflow-hidden rounded-md '+(type==='segments'?'h-8':'h-3')}>
          {r.map((n,j)=><div key={j} title={series[j]+' '+fmt(n)}
            style={{width:n/total*100+'%',background:paint(j,colors)}}/>)}
        </div>
        <div className="mt-1.5 flex flex-wrap gap-x-3 text-xs tabular-nums">
          {r.map((n,j)=><span key={j}>{type==='segments' && <span className="mr-1 inline-block size-2 rounded-sm" style={{background:paint(j,colors)}}/>}
            {series[j]} {fmt(n)}</span>)}
        </div>
        {notes && <p className="mt-1 text-xs opacity-75">{notes[i]}</p>}
      </div>;
    })}
  </div>;
}

export function calculate(op: Calculator['operation'], values: number[]) {
  switch (op) {
    case 'sum': return values.reduce((a,b)=>a+b);
    case 'product': return values.reduce((a,b)=>a*b);
    case 'difference': return values[0]-values[1];
    case 'ratio': return values[1] === 0 ? null : values[0]/values[1];
  }
}

function Sliders({data}: {data: Calculator}) {
  const defaults = data.rows.map(r=>r[4]);
  const [values,set] = useState(defaults);
  const result = calculate(data.operation,values);
  return <div className="space-y-3 rounded-xl border border-current/15 p-4">
    {data.rows.map(([label,min,max,step],i)=><label className="block" key={i}>
      <span className="flex flex-wrap justify-between gap-x-2"><span>{label}</span><b>{numberText(values[i])}</b></span>
      <input className="w-full accent-current" type="range" min={min} max={max} step={step} value={values[i]}
        onChange={e=>set(values.map((v,j)=>i===j ? +e.target.value : v))}/>
    </label>)}
    <div className="flex flex-wrap justify-between gap-3 border-t border-current/10 pt-3">
      <output>{data.result} <b>{result === null ? 'Undefined' : numberText(result)+' '+(data.unit ?? '')}</b></output>
      <button type="button" className="shrink-0 whitespace-nowrap text-xs underline" onClick={()=>set(defaults)}>Reset</button>
    </div>
  </div>;
}

function Body({p}: {p: Panel}) {
  const [page,choose] = useState(0);
  const arrow = useId();
  switch(p.type) {
    case 'flow': case 'cards': case 'timeline': case 'flashcards': case 'donut': case 'bar':
      return <BasicVisual visual={p}/>;
    case 'line':
      return <PlotView data={{type:'trend',rows:p.rows,series:[p.title],unit:p.unit}}/>;
    case 'rings':
      return <div className="grid grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] gap-3">
        {p.rows.map(([name,value,goal,tone],i)=><div key={i} className="text-center">
          <svg className="mx-auto size-24" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="42" fill="none" stroke="currentColor" strokeWidth="8" opacity=".1"/>
            <circle cx="50" cy="50" r="42" fill="none" stroke={tone?palette[tone]:paint(i)}
              strokeWidth="8" strokeLinecap="round" transform="rotate(-90 50 50)" pathLength="100"
              strokeDasharray={Math.min(1,value/goal)*100+' 100'}/>
            <text x="50" y="55" textAnchor="middle" fill="currentColor">{numberText(value/goal*100)}%</text>
          </svg>
          <b>{name}</b><p className="text-xs opacity-75">{value} / {goal}</p>
        </div>)}
      </div>;
    case 'diagram': {
      const width = (1+Math.max(...p.rows.map(r=>r[1])))*144;
      const height = (1+Math.max(...p.rows.map(r=>r[2])))*96;
      return <div className="overflow-x-auto">
        <svg width={width} height={height} className="mx-auto" aria-label={p.title}>
          <defs><marker id={arrow} markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto">
            <path d="M0 0 L6 3 L0 6 Z" fill="currentColor"/></marker></defs>
          {p.edges.map(([a,b],i)=>{
            const [,x,y]=p.rows[a], [,u,v]=p.rows[b];
            const dx=(u-x)*144,dy=(v-y)*96;
            const scale=1/Math.max(Math.abs(dx)/60,Math.abs(dy)/29);
            return <line key={i} x1={72+x*144+dx*scale} y1={48+y*96+dy*scale}
              x2={72+u*144-dx*scale} y2={48+v*96-dy*scale} stroke="currentColor" opacity=".65" markerEnd={'url(#'+arrow+')'}/>;
          })}
          {p.rows.map(([name,x,y,tone],i)=><foreignObject key={i} x={12+x*144} y={19+y*96} width="120" height="58">
            <div className="grid h-full place-items-center overflow-auto rounded-xl border border-current/25 px-1 text-center text-xs font-medium"
              style={{borderColor:tone?palette[tone]:undefined}}>{name}</div>
          </foreignObject>)}
        </svg>
      </div>;
    }
    case 'dashboard': case 'grid':
      return <div className={p.type==='grid'?'grid grid-cols-[repeat(auto-fit,minmax(min(100%,21rem),1fr))] gap-5':'space-y-6'}>
        {p.sections.map((child,i)=><Dashboard key={i} panel={child}/>)}
      </div>;
    case 'expand':
      return <div>{p.sections.map((child,i)=><details key={i} className="border-b border-current/15 py-3">
        <summary className="cursor-pointer font-medium">{child.title}</summary>
        <Dashboard panel={child} hideTitle/>
      </details>)}</div>;
    case 'tabs': {
      const active = Math.min(page,p.sections.length-1);
      return <><div className="mb-3 flex gap-4 overflow-x-auto border-b border-current/15">
        {p.sections.map((child,i)=><button key={i} type="button" aria-pressed={active===i} onClick={()=>choose(i)}
          className="shrink-0 pb-2 opacity-70 aria-pressed:border-b-2 aria-pressed:opacity-100">{child.title}</button>)}
      </div><Dashboard key={active} panel={p.sections[active]} hideTitle/></>;
    }
    case 'metrics':
      return <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.25rem),1fr))] gap-2">
        {p.rows.map(([name,value,detail,tone],i)=><div key={i} className="rounded-xl border border-current/10 p-3">
          <dt className="text-xs opacity-75">{name}</dt>
          <dd className={'my-1 text-xl font-semibold tabular-nums '+(tone?ink[tone]:'')}>{value}</dd>
          {detail && <dd className="text-xs opacity-75">{detail}</dd>}
        </div>)}
      </dl>;
    case 'insights':
      return <div className="space-y-3">{p.rows.map(([name,body,icon,tone],i)=>
        <div key={i} className="flex gap-3 border-l-2 px-3 py-1" style={{borderColor:tone?palette[tone]:undefined}}>
          {icon && <InsightIcon value={icon} tone={tone}/>}
          <p className="min-w-0 flex-1"><strong className={'block '+(tone?ink[tone]:'')}>{name}</strong>{body}</p>
        </div>)}</div>;
    case 'table':
      return <div className="overflow-x-auto" tabIndex={0}>
        <table aria-label={p.title} className="w-full text-left text-[13px] tabular-nums">
          <thead><tr>{p.columns.map((col,i)=><th key={i} className="whitespace-nowrap py-2 pr-3 font-medium opacity-75">{col}</th>)}</tr></thead>
          <tbody>{p.rows.map((row,i)=><tr key={i} className="border-t border-current/15">{row.map((cell,j)=>{
            const Tag = j===0?'th':'td';
            return <Tag key={j} className="min-w-12 py-2 pr-3 align-top font-normal [overflow-wrap:normal]">
              {typeof cell==='object'?<b className={ink[cell.tone]}>{cell.text}</b>:cell}
            </Tag>;
          })}</tr>)}</tbody>
        </table>
      </div>;
    case 'stack': case 'segments': case 'heatmap': return <Matrix data={p}/>;
    case 'calculator': return <Sliders key={JSON.stringify(p.rows)} data={p}/>;
    default: return <PlotView data={p}/>;
  }
}

export function Dashboard({panel,hideTitle=false}: {panel:Panel;hideTitle?:boolean}) {
  return <section className="min-w-0 space-y-3 text-sm leading-relaxed [overflow-wrap:anywhere]">
    {!hideTitle && <h4 className="text-xs font-semibold uppercase tracking-wider opacity-80">{panel.title}</h4>}
    <Body p={panel}/>
    {panel.note && <p className="text-xs leading-relaxed opacity-75">{panel.note}</p>}
  </section>;
}
