import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { changeKind, changeText, scoreChange, type LandingCompany } from "./BusinessChangeLanding";

type Props = {
  companies: LandingCompany[];
  matching: LandingCompany[];
  selected: LandingCompany | null;
  onSelect: (symbol: string) => void;
  children: ReactNode;
};

const narrowQuery = "(max-width: 600px)";
const style = { up: { fill: "#0a5230", stroke: "#e6f0de" }, down: { fill: "#8a1a1c", stroke: "#e6f0de" }, same: { fill: "#e6f0de", stroke: "#14201a" } };

/** Improved, weakened and little change differ in shape as well as colour. */
function mark(kind: "up" | "down" | "same", x: number, y: number, size: number) {
  if (kind === "same") return `M${x - size * 0.75},${y}a${size * 0.75},${size * 0.75} 0 1,0 ${size * 1.5},0a${size * 0.75},${size * 0.75} 0 1,0 ${-size * 1.5},0`;
  const tip = kind === "up" ? -size : size;
  return `M${x},${y + tip}L${x + size},${y - tip * 0.8}L${x - size},${y - tip * 0.8}Z`;
}

export default function BusinessChangeMap({ companies, matching, selected, onSelect, children }: Props) {
  const [narrow, setNarrow] = useState(() => window.matchMedia(narrowQuery).matches);
  useEffect(() => {
    const media = window.matchMedia(narrowQuery);
    const update = () => setNarrow(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  const [width, height, size] = narrow ? [480, 620, 9] : [800, 620, 8];
  // The scale always covers the largest change in the file, so no company is drawn somewhere it isn't.
  const reach = Math.max(50, ...companies.map((company) => Math.abs(scoreChange(company)))) + 4;
  const x = (score: number) => 50 + (score / 100) * (width - 72);
  const y = (change: number) => height / 2 - (change / reach) * (height / 2 - 42);
  const shown = new Set(matching.map((company) => company.symbol));
  const near = (company: LandingCompany, px: number, py: number) => Math.hypot(x(company.scores[2]) - px, y(scoreChange(company)) - py);

  // A tap picks the nearest company. Where marks overlap, tapping again moves to the next one there.
  const pick = (event: MouseEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const px = ((event.clientX - box.left) / box.width) * width;
    const py = ((event.clientY - box.top) / box.height) * height;
    const candidates = matching.map((company) => ({ symbol: company.symbol, distance: near(company, px, py) })).filter((item) => item.distance < 44)
      .sort((a, b) => a.distance - b.distance || a.symbol.localeCompare(b.symbol));
    if (!candidates.length) return;
    const here = candidates.filter((item) => item.distance < Math.max(11, candidates[0].distance + 5));
    onSelect(here[(here.findIndex((item) => item.symbol === selected?.symbol) + 1) % here.length].symbol);
  };
  const position = matching.findIndex((company) => company.symbol === selected?.symbol);
  const step = (by: number) => onSelect(matching[position < 0 ? (by > 0 ? 0 : matching.length - 1) : (position + by + matching.length) % matching.length].symbol);
  const overlapping = selected ? matching.filter((company) => company !== selected && near(company, x(selected.scores[2]), y(scoreChange(selected))) < 10).length : 0;

  return <div className="page map">
    <svg viewBox={`0 0 ${width} ${height}`} onClick={pick} role="img" aria-label={`Map of ${matching.length} companies. Further right is a higher score, further up is a bigger rise since last quarter. Use the Next company button to go through them.`}>
      {[-40, -20, 20, 40].map((value) => <g key={value}><line x1="50" x2={width - 22} y1={y(value)} y2={y(value)} stroke="#a9c39c" /><text x="42" y={y(value) + 5} textAnchor="end">{value > 0 ? `+${value}` : `−${-value}`}</text></g>)}
      <line x1="50" x2={width - 22} y1={y(0)} y2={y(0)} stroke="#14201a" strokeWidth="2" />
      <text x="42" y={y(0) + 5} textAnchor="end">0</text>
      <text x="50" y="22">↑ Improved since last quarter, in points</text>
      <text x="50" y={height - 28}>↓ Weakened since last quarter</text>
      <line x1="50" x2={width - 22} y1={height - 20} y2={height - 20} stroke="#14201a" />
      {[0, 25, 50, 75, 100].map((value) => <text key={value} x={x(value)} y={height - 4} textAnchor={value === 100 ? "end" : value ? "middle" : "start"}>{value === 0 ? "Score 0" : value}</text>)}
      {companies.filter((company) => !shown.has(company.symbol)).map((company) => <path key={company.symbol} d={mark(changeKind(company), x(company.scores[2]), y(scoreChange(company)), size)} fill="#c3d6b8" />)}
      {matching.map((company) => <path key={company.symbol} d={mark(changeKind(company), x(company.scores[2]), y(scoreChange(company)), size)} {...style[changeKind(company)]} strokeWidth={changeKind(company) === "same" ? 1.5 : 1}><title>{`${company.name}: ${company.scores[2]}, ${changeText(company)}`}</title></path>)}
      {selected && <><path d={mark(changeKind(selected), x(selected.scores[2]), y(scoreChange(selected)), size + 2)} {...style[changeKind(selected)]} strokeWidth="1.5" />
        <circle cx={x(selected.scores[2])} cy={y(scoreChange(selected))} r={size + 9} fill="none" stroke="#14201a" strokeWidth="3" /></>}
    </svg>
    <div className="side" aria-live="polite">
      {children}
      {overlapping > 0 && <p className="small" style={{ marginTop: 12 }}>{overlapping === 1 ? "One other company sits" : `${overlapping} other companies sit`} almost on this spot. Tap it again to see the next one.</p>}
      {matching.length > 0 && <div className="act"><button type="button" className="link" onClick={() => step(-1)}>Previous company</button><button type="button" className="link" onClick={() => step(1)}>Next company</button></div>}
    </div>
    <div className="key small"><span><b className="up">▲</b> Improved by 5 points or more</span><span><b className="red">▼</b> Weakened by 5 or more</span><span>○ Little change</span></div>
  </div>;
}
