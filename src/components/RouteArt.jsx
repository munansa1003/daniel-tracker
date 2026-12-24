// 달린 길 그림 — 저장된 길을 선으로 그린다. 지도도 바깥 연결도 쓰지 않는다.
import { UI } from "../theme.jsx";
import { fitLine } from "../routeLine.js";

// points 는 decodeLine 의 결과, marks 는 kmMarks 의 결과(없으면 안 찍는다).
export function RouteArt({ points, w, h, pad = 14, line = 4, marks = [], style }) {
  const f = fitLine(points, w, h, pad);
  if (!f) return null;
  const loop = Math.hypot(f.start[0] - f.end[0], f.start[1] - f.end[1]) < line * 2.5;
  const dot = line * 1.5;
  // 서로 겹치거나 끝 표시에 붙는 거리 표시는 뺀다(갔던 길로 돌아오는 운동)
  const spots = [];
  for (const m of marks) { const [x, y] = f.at(m.f); if ([f.end, ...spots].every((p) => Math.hypot(p[0] - x, p[1] - y) >= 22)) spots.push([x, y, m.label]); }
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} role="img" aria-label="달린 길" style={{ display: "block", ...style }}>
      <path d={f.d} fill="none" stroke={UI.gold} strokeWidth={line} strokeLinecap="round" strokeLinejoin="round" />
      {spots.map(([x, y, label]) => (
        <g key={label}><circle cx={x} cy={y} r="10" fill={UI.bg} stroke={UI.gold} strokeWidth="1.5" /><text x={x} y={y + 3.8} textAnchor="middle" fontSize="11" fontWeight="600" fontFamily={UI.font} fill={UI.text}>{label}</text></g>
      ))}
      {!loop && <circle cx={f.start[0]} cy={f.start[1]} r={dot} fill={UI.bg} stroke={UI.gold} strokeWidth={line * 0.7} />}
      <circle cx={f.end[0]} cy={f.end[1]} r={dot + 1} fill={UI.text} stroke={UI.bg} strokeWidth={line * 0.6} />
    </svg>
  );
}
