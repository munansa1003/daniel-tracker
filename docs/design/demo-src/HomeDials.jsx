// 시연용 — 다이얼 계열 변형 3개. D 큰 원 · E 체중계 창 · F 다이얼+일지. 숫자는 homeData의 샘플.
import React from "react";
import { homeData, fmt, num, FONT, EASE, Icon, I, TABS } from "./homeData.jsx";
const KF = `@keyframes bp-rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }`;
const rise = (i) => ({ animation: `bp-rise 420ms ${EASE} ${i * 50}ms both` });
const leftText = (D) => (D.left >= 0 ? `${fmt(D.left)} 남음` : `${fmt(-D.left)} 초과`);
const rows = (D) => [...D.groups.map((g) => ({ l: g.p, s: g.items.map((m) => m.n.split(" ")[0]).join(" · "), r: fmt(g.k) })),
  ...(D.exs.length ? [{ l: "운동", s: D.exs.map((e) => `${e.n} ${e.duration}분`).join(" · "), r: "−" + fmt(D.exTotal), ex: true }] : [])];

/* ───────── D. 큰 원 — 카드 없이 화면 가득한 원 하나 ───────── */
export function HomeRing() {
  const D = homeData();
  const C = { bg: "#07080a", line: "rgba(240,240,240,0.09)", text: "#f2f2f0", sub: "#a4a4a0", muted: "#7c7c78", gold: "#d4af37", track: "#1b1c1f" };
  const W = 328, R = 146, cx = W / 2, cy = W / 2, SPAN = 270, max = D.T * 1.15;
  const a = (v) => ((225 - SPAN * Math.max(0, Math.min(1, v / max))) * Math.PI) / 180;
  const pt = (v, r = R) => [cx + r * Math.cos(a(v)), cy - r * Math.sin(a(v))];
  const arc = (v0, v1) => { const [x0, y0] = pt(v0), [x1, y1] = pt(v1); const big = ((v1 - v0) / max) * SPAN > 180 ? 1 : 0; return `M ${x0} ${y0} A ${R} ${R} 0 ${big} 1 ${x1} ${y1}`; };
  const [nx, ny] = pt(D.adj);
  return (
    <div style={{ fontFamily: FONT, background: C.bg, color: C.text, minHeight: "100vh", maxWidth: 480, margin: "0 auto", padding: "0 24px 104px" }}>
      <style>{KF}</style>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", height: 56, fontSize: 13, color: C.sub }}>
        <span style={{ color: C.text, fontWeight: 500 }}>{D.month}월 {D.date}일 {D.dow}</span><span>감량 · 목표 체지방 16%</span>
      </div>
      <div style={{ position: "relative", width: W, height: W - 36, margin: "8px auto 0", ...rise(0) }}>
        <svg width={W} height={W} viewBox={`0 0 ${W} ${W}`} aria-hidden="true" style={{ position: "absolute", top: 0, left: 0 }}>
          <path d={arc(0, max)} fill="none" stroke={C.track} strokeWidth="6" strokeLinecap="round" />
          <path d={arc(0, D.adj)} fill="none" stroke={C.gold} strokeWidth="6" strokeLinecap="round" />
          {[D.z1, D.z2, D.T].map((v, i) => { const [x0, y0] = pt(v, R + 10), [x1, y1] = pt(v, R - 10), [tx, ty] = pt(v, R - 26);
            return <g key={v}><line x1={x0} y1={y0} x2={x1} y2={y1} stroke={i === 2 ? C.text : C.muted} strokeWidth={i === 2 ? 2 : 1} />
              <text x={tx} y={ty + 4} fill={i === 2 ? C.text : C.muted} fontSize="11" textAnchor="middle" style={num}>{i === 2 ? "목표" : ["주의", "적정"][i]}</text></g>; })}
          <circle cx={nx} cy={ny} r="9" fill={C.bg} stroke={C.gold} strokeWidth="3" />
        </svg>
        <div style={{ position: "absolute", left: 0, right: 0, top: 96, textAlign: "center" }}>
          <div style={{ fontSize: 12, color: C.muted }}>보정 섭취</div>
          <div style={{ fontSize: 72, fontWeight: 300, lineHeight: 1.05, letterSpacing: "-0.04em", ...num }}>{fmt(D.adj)}</div>
          <div style={{ fontSize: 14, color: C.sub, marginTop: 4, ...num }}>목표 {fmt(D.T)} · <span style={{ color: C.text }}>{leftText(D)}</span></div>
          <div style={{ fontSize: 12, color: C.gold, marginTop: 12 }}>{D.zoneName}</div>
        </div>
      </div>
      <div style={{ textAlign: "center", fontSize: 13, color: C.sub, marginTop: 4, ...num, ...rise(1) }}>
        섭취 <span style={{ color: C.text }}>{fmt(D.intake)}</span> − 운동 반영 <span style={{ color: C.text }}>{fmt(D.eatback)}</span>
      </div>
      <div style={{ display: "flex", gap: 16, marginTop: 32, ...rise(2) }}>
        {D.macros.map((m) => (
          <div key={m.l} style={{ flex: 1 }}>
            <div style={{ fontSize: 11, color: C.muted }}>{m.l}</div>
            <div style={{ marginTop: 4, ...num }}><span style={{ fontSize: 24, fontWeight: 400 }}>{m.v}</span><span style={{ fontSize: 12, color: C.muted }}> /{m.t}</span></div>
            <div style={{ height: 2, background: C.track, marginTop: 8 }}><div style={{ width: `${Math.min(100, (m.v / m.t) * 100)}%`, height: 2, background: C.text }} /></div>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 32, paddingTop: 16, borderTop: `1px solid ${C.line}`, ...rise(3) }}>
        <span style={{ fontSize: 13, color: C.sub }}>운동 <span style={{ color: C.gold, ...num }}>{D.streak}일 연속</span></span>
        <span style={{ display: "flex", gap: 10, alignItems: "center" }}>
          {D.week.map((w, i) => <span key={i} title={w.d} style={{ width: w.today ? 12 : 8, height: w.today ? 12 : 8, borderRadius: 6, background: w.ex ? C.gold : "transparent", border: w.ex ? "none" : `1px solid ${C.muted}` }} />)}
        </span>
      </div>
      <div style={{ marginTop: 16, ...rise(4) }}>
        {rows(D).map((r) => (
          <div key={r.l} style={{ display: "flex", alignItems: "center", height: 48, borderTop: `1px solid ${C.line}` }}>
            <span style={{ width: 44, fontSize: 13, color: r.ex ? C.gold : C.sub }}>{r.l}</span>
            <span style={{ flex: 1, minWidth: 0, fontSize: 13, color: C.muted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", paddingRight: 12 }}>{r.s}</span>
            <span style={{ fontSize: 14, ...num }}>{r.r}</span>
          </div>
        ))}
      </div>
      <div style={{ position: "fixed", left: 0, right: 0, bottom: 0, background: "rgba(7,8,10,0.96)" }}>
        <div style={{ maxWidth: 480, margin: "0 auto", display: "flex", height: 60, padding: "0 24px" }}>
          {TABS.map(([l, d], i) => <div key={l} aria-label={l} style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: i === 0 ? C.gold : C.muted }}><Icon d={d} size={22} /></div>)}
        </div>
      </div>
    </div>
  );
}

/* ───────── E. 체중계 창 — 밝은 눈금 띠가 바늘 밑으로 지나가는 창 ───────── */
export function HomeTape() {
  const D = homeData();
  const C = { bg: "#121211", card: "#1a1a18", line: "rgba(236,232,222,0.10)", text: "#ece8de", sub: "#a9a59b", muted: "#817d74", gold: "#d4af37", paper: "#e9e4d6", ink: "#1c1b18", red: "#c8402f", good: "#3f8f63" };
  const W = 320, H = 104, PX = 0.42, x = (v) => W / 2 + (v - D.adj) * PX;
  const lo = Math.ceil((D.adj - W / 2 / PX) / 10) * 10, hi = D.adj + W / 2 / PX;
  const ticks = []; for (let v = lo; v <= hi; v += 10) { const big = v % 100 === 0, mid = v % 50 === 0;
    ticks.push(<g key={v}><line x1={x(v)} y1={0} x2={x(v)} y2={big ? 30 : mid ? 22 : 14} stroke={C.ink} strokeWidth={big ? 1.5 : 1} strokeOpacity={big ? 1 : 0.55} />
      {big && x(v) > 22 && x(v) < W - 22 && <text x={x(v)} y={50} fill={C.ink} fontSize="13" fontWeight="500" textAnchor="middle" style={num}>{fmt(v)}</text>}</g>); }
  const bands = [[-9999, D.z1, C.red, "위험"], [D.z1, D.z2, C.gold, "주의"], [D.z2, D.T, C.good, "적정"], [D.T, 99999, C.red, "초과"]];
  return (
    <div style={{ fontFamily: FONT, background: C.bg, color: C.text, minHeight: "100vh", maxWidth: 480, margin: "0 auto", padding: "0 20px 104px" }}>
      <style>{KF}</style>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", paddingTop: 20 }}>
        <span style={{ fontSize: 24, fontWeight: 500, letterSpacing: "-0.02em" }}>{D.month}월 {D.date}일 <span style={{ color: C.muted }}>{D.dow}</span></span>
        <span style={{ fontSize: 12, color: C.sub }}>감량 · 16%</span>
      </div>
      <div style={{ marginTop: 28, display: "flex", justifyContent: "space-between", alignItems: "flex-end", ...rise(0) }}>
        <div>
          <div style={{ fontSize: 12, color: C.muted }}>보정 섭취 kcal</div>
          <div style={{ fontSize: 64, fontWeight: 500, lineHeight: 1, letterSpacing: "-0.04em", marginTop: 4, ...num }}>{fmt(D.adj)}</div>
        </div>
        <div style={{ textAlign: "right", paddingBottom: 6 }}>
          <div style={{ fontSize: 13, color: C.gold }}>{D.zoneName}</div>
          <div style={{ fontSize: 13, color: C.sub, marginTop: 4, ...num }}>목표까지 <span style={{ color: C.text }}>{leftText(D)}</span></div>
        </div>
      </div>
      <div style={{ position: "relative", marginTop: 16, borderRadius: 12, overflow: "hidden", background: C.paper, boxShadow: "inset 0 2px 6px rgba(0,0,0,0.35)", ...rise(1) }}>
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block" }} aria-hidden="true">
          {ticks}
          {bands.map(([v0, v1, c, l]) => { const x0 = Math.max(0, x(v0)), x1 = Math.min(W, x(v1)); if (x1 <= x0) return null;
            return <g key={l}><rect x={x0 + 1} y={H - 28} width={x1 - x0 - 2} height={28} fill={c} />{x1 - x0 > 36 && <text x={(x0 + x1) / 2} y={H - 10} fill="#fff" fontSize="11" fontWeight="600" textAnchor="middle">{l}</text>}</g>; })}
          <line x1={x(D.T)} y1={0} x2={x(D.T)} y2={H - 28} stroke={C.ink} strokeWidth="1" strokeDasharray="3 3" />
          <text x={x(D.T) - 4} y={70} fill={C.ink} fontSize="10" textAnchor="end">목표 {fmt(D.T)}</text>
          <line x1={W / 2} y1={0} x2={W / 2} y2={H} stroke={C.red} strokeWidth="2" />
          <path d={`M ${W / 2 - 7} 0 L ${W / 2 + 7} 0 L ${W / 2} 9 Z`} fill={C.red} />
        </svg>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: C.sub, marginTop: 12, ...num, ...rise(2) }}>
        <span>섭취 <span style={{ color: C.text }}>{fmt(D.intake)}</span></span><span>운동 −{fmt(D.exTotal)}</span><span>반영 50% <span style={{ color: C.text }}>−{fmt(D.eatback)}</span></span>
      </div>

      <div style={{ background: C.card, borderRadius: 12, padding: "4px 16px", marginTop: 24, ...rise(3) }}>
        {D.macros.map((m, i) => { const over = m.v > m.t; return (
          <div key={m.l} style={{ display: "flex", alignItems: "center", gap: 12, height: 48, borderTop: i ? `1px solid ${C.line}` : "none" }}>
            <span style={{ width: 60, fontSize: 13, color: C.sub }}>{m.l}</span>
            <span style={{ flex: 1, height: 12, position: "relative", background: `repeating-linear-gradient(90deg, ${C.muted}66 0 1px, transparent 1px 10%)`, borderBottom: `1px solid ${C.muted}66` }}>
              <span style={{ position: "absolute", left: 0, bottom: 0, height: 4, width: `${Math.min(100, (m.v / m.t) * 100)}%`, background: over ? C.red : C.paper }} />
            </span>
            <span style={{ width: 76, textAlign: "right", fontSize: 14, ...num }}>{m.v}<span style={{ color: C.muted, fontSize: 12 }}> / {m.t}</span></span>
          </div>); })}
      </div>

      <div style={{ display: "flex", gap: 6, marginTop: 24, ...rise(4) }}>
        {D.week.map((w, i) => (
          <div key={i} style={{ flex: 1, height: 52, borderRadius: 8, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2,
            background: w.ex ? (w.today ? C.gold : "rgba(212,175,55,0.14)") : "transparent", border: w.ex ? "none" : `1px dashed ${C.muted}66`, color: w.ex ? (w.today ? C.ink : C.gold) : C.muted }}>
            <span style={{ fontSize: 11 }}>{w.today ? "오늘" : w.d}</span><span style={{ fontSize: 14, fontWeight: 500, ...num }}>{w.date}</span>
          </div>
        ))}
      </div>
      <div style={{ fontSize: 12, color: C.sub, marginTop: 8, textAlign: "right" }}>운동 {D.streak}일 연속</div>

      <div style={{ marginTop: 16, ...rise(5) }}>
        {rows(D).map((r) => (
          <div key={r.l} style={{ display: "flex", alignItems: "center", height: 52, borderTop: `1px solid ${C.line}` }}>
            <span style={{ width: 44, fontSize: 14, fontWeight: 500, color: r.ex ? C.gold : C.text }}>{r.l}</span>
            <span style={{ flex: 1, minWidth: 0, fontSize: 12, color: C.muted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", paddingRight: 12 }}>{r.s}</span>
            <span style={{ fontSize: 14, ...num }}>{r.r}</span>
          </div>
        ))}
      </div>
      <div style={{ position: "fixed", left: 0, right: 0, bottom: 0, background: C.bg, borderTop: `1px solid ${C.line}` }}>
        <div style={{ maxWidth: 480, margin: "0 auto", display: "flex", height: 64 }}>
          {TABS.map(([l, d], i) => <div key={l} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 4, fontSize: 11, color: i === 0 ? C.text : C.muted, borderTop: i === 0 ? `2px solid ${C.red}` : "2px solid transparent" }}><Icon d={d} />{l}</div>)}
        </div>
      </div>
    </div>
  );
}

/* ───────── F. 다이얼 + 일지 — 바늘 달린 반원 계기 위, 장부 줄과 시간순 기록 아래 ───────── */
export const HomeDialLogA = () => <HomeDialLog cols />;
export const HomeSoftH = () => <HomeDialLog soft="h" />;
export const HomeSoftI = () => <HomeDialLog soft="i" />;
export const HomeSoftJ = () => <HomeDialLog soft="j" />;
const pct = (m) => Math.min(100, (m.v / m.t) * 100);
const leftG = (m) => (m.t - m.v < 0 ? `${m.v - m.t}g 초과` : `${m.t - m.v}g 남음`);
// H — 둥근 타일 + 링. 섭취·운동은 타일 두 장, 탄단지는 한 가지 색 링 세 개.
function SoftH({ D, C }) {
  const tile = { background: C.tile, borderRadius: 24 };
  const r = 30, len = 2 * Math.PI * r;
  return (
    <div>
      <div style={{ display: "flex", gap: 12 }}>
        {[["섭취", fmt(D.intake), I.diet, C.text], ["운동 반영", "−" + fmt(D.eatback), I.ex, C.gold]].map(([l, v, ic, col]) => (
          <div key={l} style={{ ...tile, flex: 1, padding: 16, display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ width: 40, height: 40, borderRadius: 20, background: C.chip, color: col, display: "flex", alignItems: "center", justifyContent: "center" }}><Icon d={ic} /></span>
            <span><span style={{ display: "block", fontSize: 12, color: C.sub }}>{l}</span><span style={{ display: "block", fontSize: 20, fontWeight: 600, marginTop: 2, ...num }}>{v}</span></span>
          </div>
        ))}
      </div>
      <div style={{ ...tile, marginTop: 12, padding: "20px 8px", display: "flex" }}>
        {D.macros.map((m) => (
          <div key={m.l} style={{ flex: 1, textAlign: "center" }}>
            <div style={{ position: "relative", width: 76, height: 76, margin: "0 auto" }}>
              <svg width="76" height="76" viewBox="0 0 76 76" aria-hidden="true" style={{ transform: "rotate(-90deg)" }}>
                <circle cx="38" cy="38" r={r} fill="none" stroke={C.chip} strokeWidth="7" />
                <circle cx="38" cy="38" r={r} fill="none" stroke={m.v > m.t ? "#e5484d" : C.text} strokeWidth="7" strokeLinecap="round" strokeDasharray={`${(len * pct(m)) / 100} ${len}`} />
              </svg>
              <span style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, fontWeight: 600, ...num }}>{m.v}</span>
            </div>
            <div style={{ fontSize: 13, marginTop: 12 }}>{m.l}</div>
            <div style={{ fontSize: 11, color: C.muted, marginTop: 4, ...num }}>{leftG(m)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
// I — 캡슐. 계산은 알약 칩 한 줄, 탄단지는 글자가 들어 있는 두꺼운 둥근 막대.
function SoftI({ D, C }) {
  const chip = { height: 44, borderRadius: 22, padding: "0 16px", display: "flex", alignItems: "center", gap: 8, background: C.tile, fontSize: 13, color: C.sub };
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, color: C.muted }}>
        <span style={chip}>섭취 <b style={{ color: C.text, fontSize: 16, fontWeight: 600, ...num }}>{fmt(D.intake)}</b></span>−
        <span style={chip}>운동 <b style={{ color: C.gold, fontSize: 16, fontWeight: 600, ...num }}>{fmt(D.eatback)}</b></span>
      </div>
      <div style={{ marginTop: 28, display: "flex", flexDirection: "column", gap: 12 }}>
        {D.macros.map((m) => (
          <div key={m.l} style={{ position: "relative", height: 52, borderRadius: 26, background: C.tile, overflow: "hidden" }}>
            <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${pct(m)}%`, borderRadius: 26, background: m.v > m.t ? "#7a2a2c" : C.fill }} />
            <div style={{ position: "relative", height: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 20px" }}>
              <span style={{ fontSize: 14, fontWeight: 500 }}>{m.l}</span>
              <span style={num}><span style={{ fontSize: 17, fontWeight: 600 }}>{m.v}</span><span style={{ fontSize: 12, color: C.sub }}> / {m.t}g</span></span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
// J — 여백과 큰 숫자. 선·상자 없이 숫자 두 개, 탄단지는 아래에서 차오르는 둥근 기둥 세 개.
function SoftJ({ D, C }) {
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "center", gap: 48, textAlign: "center" }}>
        {[["섭취", fmt(D.intake), C.text], ["운동 반영", "−" + fmt(D.eatback), C.gold]].map(([l, v, col]) => (
          <div key={l}><div style={{ fontSize: 28, fontWeight: 300, letterSpacing: "-0.02em", color: col, ...num }}>{v}</div><div style={{ fontSize: 12, color: C.muted, marginTop: 4 }}>{l}</div></div>
        ))}
      </div>
      <div style={{ display: "flex", gap: 12, marginTop: 40 }}>
        {D.macros.map((m) => (
          <div key={m.l} style={{ flex: 1 }}>
            <div style={{ position: "relative", height: 132, borderRadius: 28, background: C.tile, overflow: "hidden" }}>
              <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: `${pct(m)}%`, borderRadius: 28, background: m.v > m.t ? "#7a2a2c" : C.fill }} />
              <div style={{ position: "absolute", left: 0, right: 0, bottom: 16, textAlign: "center", ...num }}>
                <div style={{ fontSize: 26, fontWeight: 500, lineHeight: 1 }}>{m.v}</div>
                <div style={{ fontSize: 11, color: C.sub, marginTop: 4 }}>/ {m.t}g</div>
              </div>
            </div>
            <div style={{ textAlign: "center", fontSize: 13, marginTop: 12 }}>{m.l}</div>
            <div style={{ textAlign: "center", fontSize: 11, color: C.muted, marginTop: 2, ...num }}>{leftG(m)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
export function HomeDialLog({ cols = false, soft = null }) {
  const D = homeData();
  const C = { bg: "#161513", line: "rgba(239,233,222,0.12)", text: "#efe9de", sub: "#b0a99b", muted: "#857f73", gold: "#d4af37", track: "#2a2824", tile: "#211f1c", chip: "#2e2b27", fill: "#4a453d" };
  const W = 320, R = 136, cx = W / 2, cy = 152;
  const pad = (D.T - D.z1) * 0.7, min = D.z1 - pad, max = D.T + pad;
  const ang = (v) => Math.PI * (1 - Math.max(0, Math.min(1, (v - min) / (max - min))));
  const pt = (a, r = R) => [cx + r * Math.cos(a), cy - r * Math.sin(a)];
  const arc = (v0, v1, r = R) => { const [x0, y0] = pt(ang(v0), r), [x1, y1] = pt(ang(v1), r); return `M ${x0} ${y0} A ${r} ${r} 0 0 1 ${x1} ${y1}`; };
  const ticks = []; for (let i = 0; i <= 50; i++) { const a = Math.PI * (1 - i / 50); const [x0, y0] = pt(a, R - 6), [x1, y1] = pt(a, R - (i % 5 === 0 ? 18 : 12)); ticks.push(<line key={i} x1={x0} y1={y0} x2={x1} y2={y1} stroke={C.text} strokeOpacity={i % 5 === 0 ? 0.6 : 0.25} />); }
  const [nx, ny] = pt(ang(D.adj), R - 4), [bx, by] = pt(ang(D.adj), 78);
  const events = [...D.meals.map((m) => ({ h: m.hour, n: m.n, r: "+" + fmt(m.k * m.serving) })), ...D.exs.map((e) => ({ h: e.hour ?? 18, n: `${e.n} ${e.duration}분`, r: "−" + fmt(e.kcal), ex: true }))].sort((p, q) => p.h - q.h);
  const Leader = () => <span style={{ flex: 1, borderBottom: "1px dotted rgba(239,233,222,0.28)", margin: "0 12px", transform: "translateY(-4px)" }} />;
  return (
    <div style={{ fontFamily: FONT, background: C.bg, color: C.text, minHeight: "100vh", maxWidth: 480, margin: "0 auto", padding: "0 20px 112px" }}>
      <style>{KF}</style>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", height: 56, fontSize: 13, color: C.sub }}>
        <span><span style={{ color: C.text, fontWeight: 500 }}>{D.month}월 {D.date}일</span> {D.dow}</span><span>감량 · 목표 체지방 16%</span>
      </div>
      <div style={{ position: "relative", width: W, height: 172, margin: "8px auto 0", ...rise(0) }}>
        <svg width={W} height={172} viewBox={`0 0 ${W} 172`} aria-hidden="true">
          <path d={arc(min, max)} fill="none" stroke={C.track} strokeWidth="2" />
          <path d={arc(D.z2, D.T)} fill="none" stroke={C.gold} strokeWidth="4" />
          {ticks}
          {[[D.z1, "주의"], [D.z2, "적정"], [D.T, "목표"]].map(([v, l]) => { const [x, y] = pt(ang(v), R - 32); return <text key={l} x={x} y={y + 4} fill={C.muted} fontSize="11" textAnchor="middle">{l}</text>; })}
          <line x1={bx} y1={by} x2={nx} y2={ny} stroke={C.text} strokeWidth="2" strokeLinecap="round" />
        </svg>
        <div style={{ position: "absolute", left: 0, right: 0, top: 96, textAlign: "center" }}>
          <div style={{ fontSize: 56, fontWeight: 400, lineHeight: 1, letterSpacing: "-0.03em", ...num }}>{fmt(D.adj)}</div>
        </div>
        <span style={{ position: "absolute", right: -4, top: -8, width: 68, height: 68, borderRadius: 34, border: `1.5px solid ${C.gold}`, color: C.gold, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", transform: "rotate(10deg)", background: C.bg, boxShadow: `inset 0 0 0 3px ${C.bg}, inset 0 0 0 4px rgba(212,175,55,0.5)` }}>
          <span style={{ fontSize: 18, fontWeight: 600, lineHeight: 1, ...num }}>{D.streak}일</span><span style={{ fontSize: 10, marginTop: 2 }}>운동 연속</span>
        </span>
      </div>
      <div style={{ textAlign: "center", fontSize: 13, color: C.sub, marginTop: 4, ...num, ...rise(1) }}>보정 섭취 · <span style={{ color: C.gold }}>{D.zoneName}</span> · 목표까지 <span style={{ color: C.text }}>{leftText(D)}</span></div>

      {soft && <div style={{ marginTop: 28, ...rise(2) }}>{soft === "h" ? <SoftH D={D} C={C} /> : soft === "i" ? <SoftI D={D} C={C} /> : <SoftJ D={D} C={C} />}</div>}
      <div style={{ marginTop: 28, borderTop: `1px solid ${C.text}`, display: soft ? "none" : "block", ...rise(2) }}>
        {[["섭취", fmt(D.intake)], [`운동 반영 (소모 ${fmt(D.exTotal)}의 50%)`, "−" + fmt(D.eatback)], ...(cols ? [] : D.macros.map((m) => [`${m.l} ${m.t}g 중`, `${m.v}g`]))].map(([l, v], i) => (
          <div key={l} style={{ display: "flex", alignItems: "baseline", height: 44, paddingTop: 12, borderTop: i === 2 ? `1px solid ${C.line}` : "none", boxSizing: "border-box" }}>
            <span style={{ fontSize: 14, color: i < 2 ? C.text : C.sub }}>{l}</span><Leader /><span style={{ fontSize: 15, ...num }}>{v}</span>
          </div>
        ))}
        {cols && (
          <div style={{ display: "flex", gap: 20, marginTop: 12, padding: "20px 0 4px", borderTop: `1px solid ${C.line}` }}>
            {D.macros.map((m) => { const left = m.t - m.v; return (
              <div key={m.l} style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 12, color: C.sub }}>{m.l}</div>
                <div style={{ marginTop: 8, ...num }}><span style={{ fontSize: 24, fontWeight: 500, lineHeight: 1 }}>{m.v}</span><span style={{ fontSize: 12, color: C.muted }}> / {m.t}g</span></div>
                <div style={{ height: 4, background: C.track, borderRadius: 2, marginTop: 12, overflow: "hidden" }}><div style={{ width: `${Math.min(100, (m.v / m.t) * 100)}%`, height: "100%", background: left < 0 ? "#e5484d" : C.sub, borderRadius: 2 }} /></div>
                <div style={{ fontSize: 11, color: left < 0 ? "#e5484d" : C.muted, marginTop: 8, ...num }}>{left < 0 ? `${-left}g 초과` : `${left}g 남음`}{m.note ? ` · ${m.note}` : ""}</div>
              </div>); })}
          </div>
        )}
      </div>

      <div style={{ marginTop: soft ? 40 : 28, ...rise(3) }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, paddingBottom: 12, borderBottom: soft ? "none" : `1px solid ${C.text}` }}><span style={soft ? { fontSize: 16, fontWeight: 600 } : null}>오늘의 기록</span><span style={{ color: C.muted }}>{D.meals.length}개 항목 · 운동 {D.exs.length}건</span></div>
        <div style={{ position: "relative", paddingTop: 4 }}>
          <span style={{ position: "absolute", left: 47, top: 16, bottom: 20, width: 1, background: C.line }} />
          {events.map((e, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", height: 40 }}>
              <span style={{ width: 36, fontSize: 12, color: C.muted, ...num }}>{events[i - 1]?.h === e.h ? "" : String(e.h).padStart(2, "0") + "시"}</span>
              <span style={{ width: 24, display: "flex", justifyContent: "center" }}><span style={{ width: 7, height: 7, borderRadius: 4, background: e.ex ? C.gold : C.bg, border: `1px solid ${e.ex ? C.gold : C.sub}`, position: "relative" }} /></span>
              <span style={{ flex: 1, fontSize: 14, paddingLeft: 8, color: e.ex ? C.gold : C.text }}>{e.n}</span>
              <span style={{ fontSize: 13, color: C.sub, ...num }}>{e.r}</span>
            </div>
          ))}
        </div>
      </div>
      <div style={{ position: "fixed", left: 0, right: 0, bottom: 16, display: "flex", justifyContent: "center" }}>
        <div style={{ display: "flex", gap: 4, padding: 4, borderRadius: 28, background: "rgba(34,32,28,0.96)", border: `1px solid ${C.line}` }}>
          {TABS.map(([l, d], i) => <div key={l} style={{ height: 44, padding: i === 0 ? "0 16px" : "0 14px", borderRadius: 22, display: "flex", alignItems: "center", gap: 6, fontSize: 13, background: i === 0 ? C.text : "transparent", color: i === 0 ? C.bg : C.muted }}><Icon d={d} />{i === 0 && l}</div>)}
        </div>
      </div>
    </div>
  );
}
