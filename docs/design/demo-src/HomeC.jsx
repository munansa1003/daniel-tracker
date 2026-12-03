// 시연용 컨셉 C — 다이얼. 체중계 눈금판 같은 반원 게이지가 주인공, 한 주를 도장 줄로, 목록은 접어서 요약.
import React from "react";
import { homeData, fmt, num, FONT, EASE, Icon, I, TABS } from "./homeData.jsx";
const C = { bg: "#0b0d14", card: "#11141c", raised: "#1a1e28", line: "rgba(238,240,245,0.08)", text: "#eef0f5", sub: "#a3a9b8", muted: "#7a8296", gold: "#d4af37", good: "#4cc38a", bad: "#e5484d", p: "#6aa3e0", c: "#d4af37", f: "#e07a6a" };
const zc = [C.bad, C.gold, C.good, C.gold];

function Dial({ D }) {
  const W = 300, R = 128, cx = W / 2, cy = 150, sw = 14;
  const pad = (D.T - D.z1) * 0.7, min = D.z1 - pad, max = D.T + pad;
  const ang = (v) => Math.PI * (1 - Math.max(0, Math.min(1, (v - min) / (max - min))));
  const pt = (a, r = R) => [cx + r * Math.cos(a), cy - r * Math.sin(a)];
  const arc = (v0, v1) => { const g = 0.012 * (max - min); const [x0, y0] = pt(ang(v0 + g)), [x1, y1] = pt(ang(v1 - g)); return `M ${x0} ${y0} A ${R} ${R} 0 0 1 ${x1} ${y1}`; };
  const segs = [[min, D.z1], [D.z1, D.z2], [D.z2, D.T], [D.T, max]];
  const [nx, ny] = pt(ang(D.adj));
  const ticks = []; for (let i = 0; i <= 40; i++) { const a = Math.PI * (1 - i / 40); const [x0, y0] = pt(a, R - 16), [x1, y1] = pt(a, R - (i % 5 === 0 ? 26 : 21)); ticks.push(<line key={i} x1={x0} y1={y0} x2={x1} y2={y1} stroke={C.muted} strokeOpacity={i % 5 === 0 ? 0.7 : 0.3} strokeWidth="1" />); }
  return (
    <div style={{ position: "relative", width: W, height: 176, margin: "0 auto" }}>
      <svg width={W} height={176} viewBox={`0 0 ${W} 176`} aria-hidden="true">
        {ticks}
        {segs.map(([a, b], i) => <path key={i} d={arc(a, b)} fill="none" stroke={i === D.zone ? zc[i] : C.raised} strokeWidth={sw} strokeLinecap="butt" />)}
        <circle cx={nx} cy={ny} r="11" fill={C.bg} /><circle cx={nx} cy={ny} r="7" fill={C.text} />
        {[[D.z1, "start"], [D.T, "end"]].map(([v, anchor]) => { const [x, y] = pt(ang(v), R + 18); return <text key={v} x={x} y={y} fill={C.muted} fontSize="11" textAnchor="middle" style={num}>{fmt(v)}</text>; })}
      </svg>
      <div style={{ position: "absolute", left: 0, right: 0, top: 72, textAlign: "center" }}>
        <div style={{ fontSize: 52, fontWeight: 500, lineHeight: 1, letterSpacing: "-0.03em", ...num }}>{fmt(D.adj)}</div>
        <div style={{ fontSize: 12, color: C.muted, marginTop: 8 }}>보정 섭취 kcal</div>
      </div>
    </div>
  );
}

export function HomeC() {
  const D = homeData();
  const card = { background: C.card, border: `1px solid ${C.line}`, borderRadius: 20, padding: 20 };
  const rise = (i) => ({ animation: `bp-rise 420ms ${EASE} ${i * 50}ms both` });
  const mc = [C.p, C.c, C.f];
  return (
    <div style={{ fontFamily: FONT, background: C.bg, color: C.text, minHeight: "100vh", maxWidth: 480, margin: "0 auto", padding: "0 16px 104px" }}>
      <style>{`@keyframes bp-rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }`}</style>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", height: 64, color: C.sub }}>
        <span style={{ width: 40, height: 40, display: "flex", alignItems: "center", justifyContent: "center" }}><Icon d={I.left} /></span>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 16, fontWeight: 500, color: C.text }}>{D.month}월 {D.date}일 {D.dow}</div>
          <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>감량 모드 · 목표 체지방 16%</div>
        </div>
        <span style={{ width: 40, height: 40, display: "flex", alignItems: "center", justifyContent: "center", opacity: 0.35 }}><Icon d={I.right} /></span>
      </div>

      <div style={{ ...card, padding: "24px 20px 20px", ...rise(0) }}>
        <Dial D={D} />
        <div style={{ textAlign: "center", marginTop: 12, fontSize: 14 }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><span style={{ width: 6, height: 6, borderRadius: 3, background: zc[D.zone] }} />{D.zoneName}</span>
          <span style={{ color: C.sub, ...num }}> · 목표 {fmt(D.T)}까지 {D.left >= 0 ? `${fmt(D.left)} 남음` : `${fmt(-D.left)} 초과`}</span>
        </div>
        <div style={{ display: "flex", marginTop: 20, background: C.raised, borderRadius: 12 }}>
          {[["섭취", fmt(D.intake)], ["운동 소모", "−" + fmt(D.exTotal)], ["반영 50%", "−" + fmt(D.eatback)]].map(([l, v], i) => (
            <div key={l} style={{ flex: 1, padding: "12px 0", textAlign: "center", borderLeft: i ? `1px solid ${C.line}` : "none" }}>
              <div style={{ fontSize: 11, color: C.muted }}>{l}</div>
              <div style={{ fontSize: 16, fontWeight: 500, marginTop: 4, ...num }}>{v}</div>
            </div>
          ))}
        </div>
      </div>

      <div style={{ ...card, marginTop: 12, ...rise(1) }}>
        {D.macros.map((m, i) => (
          <div key={m.l} style={{ marginTop: i ? 16 : 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", fontSize: 13 }}>
              <span style={{ color: C.sub }}>{m.l}{m.note && <span style={{ color: C.muted, fontSize: 11 }}> · {m.note}</span>}</span>
              <span style={num}><span style={{ fontSize: 16, fontWeight: 500 }}>{m.v}</span><span style={{ color: C.muted, fontSize: 12 }}> / {m.t}g</span></span>
            </div>
            <div style={{ height: 8, background: C.raised, borderRadius: 4, marginTop: 8, overflow: "hidden" }}>
              <div style={{ width: `${Math.min(100, (m.v / m.t) * 100)}%`, height: "100%", background: mc[i], borderRadius: 4, opacity: 0.9 }} />
            </div>
          </div>
        ))}
      </div>

      <div style={{ ...card, marginTop: 12, ...rise(2) }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <span style={{ fontSize: 14, fontWeight: 500 }}>이번 주 운동</span>
          <span style={{ fontSize: 12, color: C.sub, ...num }}>{D.streak}일 연속</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 16 }}>
          {D.week.map((w, i) => (
            <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
              <span style={{ width: 36, height: 36, borderRadius: 18, display: "flex", alignItems: "center", justifyContent: "center", color: C.gold,
                border: w.ex ? `1.5px solid ${C.gold}` : `1px dashed ${C.muted}55`, transform: w.ex ? `rotate(${(i % 2 ? 6 : -8)}deg)` : "none", background: w.today && w.ex ? "rgba(212,175,55,0.12)" : "transparent" }}>
                {w.ex && <Icon d={I.check} size={16} />}
              </span>
              <span style={{ fontSize: 11, color: w.today ? C.text : C.muted }}>{w.today ? "오늘" : w.d}</span>
            </div>
          ))}
        </div>
      </div>

      <div style={{ ...card, marginTop: 12, padding: "8px 20px", ...rise(3) }}>
        {[...D.groups.map((g) => ({ l: g.p, s: g.items.map((m) => m.n.split(" ")[0]).join(" · "), r: fmt(g.k) })),
          ...(D.exs.length ? [{ l: "운동", s: D.exs.map((e) => `${e.n} ${e.duration}분`).join(" · "), r: "−" + fmt(D.exTotal), ex: true }] : [])].map((r, i) => (
          <div key={r.l} style={{ display: "flex", alignItems: "center", height: 56, borderTop: i ? `1px solid ${C.line}` : "none" }}>
            <span style={{ width: 44, fontSize: 14, fontWeight: 500, color: r.ex ? C.gold : C.text }}>{r.l}</span>
            <span style={{ flex: 1, minWidth: 0, fontSize: 12, color: C.muted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", paddingRight: 12 }}>{r.s}</span>
            <span style={{ fontSize: 14, ...num }}>{r.r}</span>
            <span style={{ color: C.muted, marginLeft: 4, display: "flex", transform: "rotate(-90deg)" }}><Icon d={I.chevron} size={16} /></span>
          </div>
        ))}
      </div>

      <div style={{ position: "fixed", left: 0, right: 0, bottom: 0, background: "rgba(11,13,20,0.96)", borderTop: `1px solid ${C.line}` }}>
        <div style={{ maxWidth: 480, margin: "0 auto", display: "flex", height: 64 }}>
          {TABS.map(([l, d], i) => (
            <div key={l} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 4, color: i === 0 ? C.text : C.muted, fontSize: 11 }}>
              <Icon d={d} />{l}<span style={{ width: 4, height: 4, borderRadius: 2, background: i === 0 ? C.gold : "transparent" }} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
