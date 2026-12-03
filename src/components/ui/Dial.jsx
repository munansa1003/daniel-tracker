// 반원 다이얼 — 바늘 달린 가는 계기. 값의 판정은 하지 않고, 받은 값을 호 위에 그리기만 한다.
// value: 바늘 위치 · min/max: 호 양 끝 값 · marks: [{ v, label }] 호 위 표시 · band: [from, to] 강조 구간(금색)
// children: 다이얼 가운데 아래쪽(큰 숫자 자리)에 놓을 내용 · corner: 오른쪽 위 모서리(도장 자리)
import { UI } from "../../theme.jsx";

const W = 320, H = 172, R = 136, CX = W / 2, CY = 152;

export function dialAngle(v, min, max) {
  const span = max - min;
  const f = span > 0 ? (v - min) / span : 0;
  return Math.PI * (1 - Math.max(0, Math.min(1, Number.isFinite(f) ? f : 0)));
}

export function Dial({ value, min, max, marks = [], band, children, corner, label }) {
  const ang = (v) => dialAngle(v, min, max);
  const pt = (a, r = R) => [CX + r * Math.cos(a), CY - r * Math.sin(a)];
  const arc = (v0, v1, r = R) => {
    const [x0, y0] = pt(ang(v0), r), [x1, y1] = pt(ang(v1), r);
    return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  };
  const ticks = [];
  for (let i = 0; i <= 50; i++) {
    const a = Math.PI * (1 - i / 50);
    const major = i % 5 === 0;
    const [x0, y0] = pt(a, R - 6), [x1, y1] = pt(a, R - (major ? 18 : 12));
    ticks.push(<line key={i} x1={x0} y1={y0} x2={x1} y2={y1} stroke={UI.text} strokeOpacity={major ? 0.5 : 0.2} />);
  }
  const [nx, ny] = pt(ang(value), R - 4), [bx, by] = pt(ang(value), 78);
  return (
    <div role="img" aria-label={label} style={{ position: "relative", width: "100%", maxWidth: W, margin: "0 auto" }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" aria-hidden="true" style={{ display: "block", overflow: "visible" }}>
        <path d={arc(min, max)} fill="none" stroke={UI.track} strokeWidth="2" />
        {band && <path d={arc(band[0], band[1])} fill="none" stroke={UI.gold} strokeWidth="4" strokeLinecap="round" />}
        {ticks}
        {marks.map((m) => {
          const [x, y] = pt(ang(m.v), R - 32);
          return (
            <text key={m.label} x={x} y={y + (m.sub ? -2 : 4)} fill={UI.muted} fontSize="11" textAnchor="middle" fontFamily={UI.font} style={{ fontVariantNumeric: "tabular-nums" }}>
              {m.label}
              {m.sub && <tspan x={x} dy="13">{m.sub}</tspan>}
            </text>
          );
        })}
        <line x1={bx} y1={by} x2={nx} y2={ny} stroke={UI.text} strokeWidth="2" strokeLinecap="round" />
      </svg>
      {children != null && (
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, textAlign: "center" }}>{children}</div>
      )}
      {corner != null && <div style={{ position: "absolute", right: -4, top: -8 }}>{corner}</div>}
    </div>
  );
}
