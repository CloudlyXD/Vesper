import { useState } from 'react';
import { palette, type Plot, type Tone } from './visualSpec';

export function paint(i: number, colors?: Tone[]) {
  return colors?.[i] ? palette[colors[i]] : Object.values(palette)[i % 8];
}
export const numberText = (n: number) => n.toLocaleString(undefined, { maximumSignificantDigits: 5 });

export function PlotView({ data }: { data: Plot }) {
  const { type, series, rows, levels, colors, tones, x, unit, clock } = data;
  const [index, select] = useState(rows.length - 1);
  const active = Math.min(rows.length - 1,index);
  const values = rows.map(([, ...nums]) => nums);
  const flat = values.flat();
  const bars = type === 'columns' || type === 'mixed';
  const zero = bars || type === 'area' || type === 'radar';
  const low = levels ? 0 : Math.min(...flat, zero ? 0 : Infinity);
  const high = levels ? levels.length-1 : Math.max(...flat, zero ? 0 : -Infinity);
  const top = high === low ? high + 1 : high;
  const height = 184;
  const width = Math.max(300, rows.length * (bars ? 12 : 5));
  const inset = bars ? width / rows.length / 2 : 6;
  const pos = (i: number) => inset + (width-2*inset) *
    (x ? (x[i]-x[0])/(x[x.length-1]-x[0]) : i/(rows.length-1));
  const y = (v: number) => height * (1-(v-low)/(top-low));
  const ticks = levels?.map((_,i) => i) ?? Array.from({length:5}, (_,i) => low+(top-low)*i/4);
  const fmt = (n: number) => {
    if (levels) return levels[n];
    if (!clock) return numberText(n) + (unit ? ' ' + unit : '');
    const minutes = ((Math.round(n)%1440)+1440)%1440;
    return Math.floor(minutes/60) + ':' + String(minutes%60).padStart(2,'0');
  };
  const color = (i: number,j: number) => tones ? palette[tones[i]] : paint(j, colors);
  const polar = (i: number,r: number) => {
    const a = i*2*Math.PI/rows.length;
    return [150+Math.sin(a)*r,120-Math.cos(a)*r];
  };
  const polygon = (radius: (i:number) => number) => rows.map((_,i) => polar(i,radius(i)).join(',')).join(' ');
  const group = type === 'mixed' ? 1 : series.length;
  const gap = Math.min(width/rows.length,...rows.slice(1).map((_,i) => pos(i+1)-pos(i)));
  const bar = gap * .78 / group;
  const labels = rows.map((_,i) => i).filter(i => i === 0 || i === rows.length-1 ||
    (i % Math.ceil(rows.length/5) === 0 && pos(i) > 48 && width-pos(i) > 48));
  return <div className="min-w-0">
    <div aria-live="polite" className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs tabular-nums">
      <strong>{rows[active][0]}</strong>
      {series.map((name,j) => <span key={j}><span className="mr-1 inline-block size-2.5 rounded-sm" style={{background:color(active,j)}}/>
        {name} <b>{fmt(values[active][j])}</b></span>)}
    </div>
    {type === 'radar' ? <svg viewBox="0 0 300 240" className="mx-auto max-h-72 w-full">
      {[.25,.5,.75,1].map(k => <polygon key={k} points={polygon(() => k*92)} fill="none" stroke="currentColor" opacity=".18"/>)}
      {series.map((_,j) => <polygon key={j} points={polygon(i => 92*values[i][j]/top)}
        stroke={paint(j,colors)} fill={paint(j,colors)} fillOpacity=".12" strokeWidth="2"/>)}
      {rows.map(([name],i) => {
        const [cx,cy] = polar(i,108);
        return <text key={i} x={cx} y={cy} fontSize="10" fill="currentColor" textAnchor="middle"
          className="cursor-pointer" onClick={() => select(i)}>{name.length > 10 ? name.slice(0,8)+'…' : name}</text>;
      })}
    </svg> : <div className="overflow-x-auto pt-3">
      <div className="flex gap-2 py-2 text-[11px] tabular-nums" style={{minWidth:Math.max(220, width-80)+48}}>
        <div className="relative max-w-24 flex-none opacity-75" style={{height}}>

          <span className="invisible whitespace-nowrap">{ticks.map(fmt).sort((a,b)=>b.length-a.length)[0]}</span>
          {ticks.map((v,i) => <span key={i} className="absolute right-0 -translate-y-1/2 truncate max-w-full" style={{top:y(v)}}>{fmt(v)}</span>)}
        </div>
        <div className="min-w-0 flex-1">
          <svg width="100%" height={height} viewBox={'0 0 '+width+' '+height} preserveAspectRatio="none"
            className="overflow-visible" aria-hidden="true">
            {ticks.map((v,i) => <path key={i} d={'M0 '+y(v)+'h'+width} stroke="currentColor" opacity=".13"/>)}
            {series.map((_,j) => {
              const points = values.map((r,i) => pos(i)+','+y(r[j])).join(' ');
              if (type === 'columns' || (type === 'mixed' && j === 0))
                return <g key={j}>{values.map((r,i) => <rect key={i} x={pos(i)-bar*group/2+bar*j}
                  y={Math.min(y(0),y(r[j]))} width={bar*.94} height={Math.abs(y(0)-y(r[j]))}
                  rx={Math.min(3,bar/3)} fill={color(i,j)}/>)}</g>;
              return <g key={j}>
                {type === 'area' && <polygon points={pos(0)+','+y(0)+' '+points+' '+pos(rows.length-1)+','+y(0)}
                  fill={paint(j,colors)} fillOpacity=".13"/>}
                {type !== 'scatter' && <polyline points={points} stroke={paint(j,colors)} fill="none" strokeWidth="2.5" vectorEffect="non-scaling-stroke"/>}
                {values.map((r,i) => <circle key={i} cx={pos(i)} cy={y(r[j])} r={active===i ? 4 : 2.5} fill={color(i,j)}/>)}
              </g>;
            })}
            <path d={'M'+pos(active)+' 0v'+height} stroke="currentColor" opacity=".35" strokeDasharray="3 3"/>
            {rows.map((_,i) => {
              const start = i ? (pos(i-1)+pos(i))/2 : 0;
              const end = i === rows.length-1 ? width : (pos(i)+pos(i+1))/2;
              return <rect key={i} x={start} width={end-start} height={height} fill="transparent"
                onPointerEnter={() => select(i)} onClick={() => select(i)}/>;
            })}
          </svg>
          <div className="relative mt-2 h-5 opacity-75">
            {labels.map(i => <span key={i} className="absolute max-w-[18%] truncate"
              style={{left:pos(i)/width*100+'%', transform:'translateX('+(i===0?0:i===rows.length-1?-100:-50)+'%)'}}>{rows[i][0]}</span>)}
          </div>
        </div>
      </div>
    </div>}
    <input type="range" className="block w-full accent-current opacity-60" aria-label="Inspect data point"
      aria-valuetext={rows[active][0]} min={0} max={rows.length-1} value={active} onChange={e => select(+e.target.value)}/>
    <details className="mt-2 text-xs"><summary className="cursor-pointer opacity-75">View data</summary>
      <div className="overflow-x-auto"><table className="w-full text-right tabular-nums">
        <thead><tr><th/>{series.map((s,j)=><th className="p-1" key={j}>{s}</th>)}</tr></thead>
        <tbody>{values.map((r,i)=><tr key={i}><th className="text-left">{rows[i][0]}</th>
          {r.map((v,j)=><td className="p-1" key={j}>{fmt(v)}</td>)}</tr>)}</tbody>
      </table></div>
    </details>
  </div>;
}

