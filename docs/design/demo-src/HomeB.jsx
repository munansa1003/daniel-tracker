// 시연용 컨셉 B — 훈련 일지. 카드 없이 한 장의 일지처럼, 계산을 장부 줄로, 하루를 시간순 한 줄기로.
import React from "react";
import { homeData, fmt, num, FONT, EASE, Icon, I, TABS } from "./homeData.jsx";
const C = { bg: "#161513", raised: "#262421", line: "rgba(239,233,222,0.10)", text: "#efe9de", sub: "#aaa398", muted: "#8a847a", gold: "#d4af37", good: "#7fb894", bad: "#e0705f" };
const zc = [C.bad, C.gold, C.good, C.gold];

const Leader = () => <span style={{ flex: 1, borderBottom: `1px dotted ${C.line.replace("0.10", "0.28")}`, margin: "0 12px", transform: "translateY(-4px)" }} />;
const Line = ({ l, hint, v }) => (
  <div style={{ display: "flex", alignItems: "baseline", height: 36, fontSize: 15 }}>
    <span style={{ color: C.text }}>{l}{hint && <span style={{ color: C.muted, fontSize: 12 }}> {hint}</span>}</span><Leader /><span style={{ ...num, color: C.text }}>{v}</span>
  </div>
);

export function HomeB() {
  const D = homeData();
  const items = [...D.meals.map((m) => ({ h: m.hour, n: m.n, x: m.serving !== 1 ? `×${m.serving}` : "", k: "+" + fmt(m.k * m.serving), ex: false })),
    ...D.exs.map((e) => ({ h: e.hour, n: e.n, x: `${e.duration}분`, k: "−" + fmt(e.kcal), ex: true }))].sort((a, b) => a.h - b.h);
  const rise = (i) => ({ animation: `bp-rise 420ms ${EASE} ${i * 50}ms both` });
  const H = ({ children, right }) => (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", padding: "32px 0 12px", borderBottom: `1px solid ${C.text}` }}>
      <span style={{ fontSize: 13, fontWeight: 500, color: C.text }}>{children}</span><span style={{ fontSize: 12, color: C.muted, ...num }}>{right}</span>
    </div>
  );
  let lastH = -1;
  return (
    <div style={{ fontFamily: FONT, background: C.bg, color: C.text, minHeight: "100vh", maxWidth: 480, margin: "0 auto", padding: "0 24px 112px" }}>
      <style>{`@keyframes bp-rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }`}</style>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", height: 56, fontSize: 13, color: C.sub }}>
        <span>Body Plan</span><span>감량 · 목표 체지방 16%</span>
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", padding: "8px 0 0", ...rise(0) }}>
        <div>
          <div style={{ fontSize: 13, color: C.sub }}>{D.dow}</div>
          <div style={{ fontSize: 64, fontWeight: 400, lineHeight: 1, letterSpacing: "-0.03em", marginTop: 4, ...num }}>{String(D.month).padStart(2, "0")}<span style={{ color: C.muted }}>.</span>{String(D.date).padStart(2, "0")}</div>
        </div>
        {D.exs.length > 0 && (
          <div style={{ width: 80, height: 80, borderRadius: 40, border: `2px solid ${C.gold}`, color: C.gold, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", transform: "rotate(-10deg)", boxShadow: `inset 0 0 0 4px ${C.bg}, inset 0 0 0 5px ${C.gold}` }}>
            <div style={{ fontSize: 11 }}>운동</div>
            <div style={{ fontSize: 20, fontWeight: 500, lineHeight: 1.1, ...num }}>{D.streak}일</div>
            <div style={{ fontSize: 11 }}>연속</div>
          </div>
        )}
      </div>

      <div style={rise(1)}>
        <H right="kcal">오늘의 계산</H>
        <div style={{ paddingTop: 8 }}>
          <Line l="섭취" v={fmt(D.intake)} />
          <Line l="운동 반영" hint={`소모 ${fmt(D.exTotal)}의 50%`} v={"−" + fmt(D.eatback)} />
        </div>
        <div style={{ borderTop: `1px solid ${C.line}`, marginTop: 8, paddingTop: 16, display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
          <div>
            <div style={{ fontSize: 13, color: C.sub }}>보정 섭취</div>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: 8, fontSize: 13 }}><span style={{ width: 6, height: 6, borderRadius: 3, background: zc[D.zone] }} />{D.zoneName}</div>
          </div>
          <div style={{ fontSize: 48, fontWeight: 500, lineHeight: 1, letterSpacing: "-0.02em", ...num }}>{fmt(D.adj)}</div>
        </div>
        <div style={{ position: "relative", height: 2, background: C.raised, marginTop: 20 }}>
          <div style={{ width: `${Math.min(100, (D.adj / (D.T * 1.1)) * 100)}%`, height: 2, background: C.text }} />
          {[D.z1, D.z2, D.T].map((v) => <div key={v} style={{ position: "absolute", left: `${(v / (D.T * 1.1)) * 100}%`, top: -4, width: 1, height: 10, background: v === D.T ? C.gold : C.muted }} />)}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12, fontSize: 12, color: C.muted, ...num }}>
          <span>주의 {fmt(D.z1)} · 적정 {fmt(D.z2)}</span><span>목표 {fmt(D.T)} · <span style={{ color: C.text }}>{D.left >= 0 ? `${fmt(D.left)} 남음` : `${fmt(-D.left)} 초과`}</span></span>
        </div>
      </div>

      <div style={rise(2)}>
        <H right="g">탄단지</H>
        {D.macros.map((m) => (
          <div key={m.l} style={{ display: "flex", alignItems: "center", height: 44, borderBottom: `1px solid ${C.line}`, fontSize: 15 }}>
            <span style={{ width: 72 }}>{m.l}</span>
            <span style={{ flex: 1, height: 2, background: C.raised, position: "relative" }}><span style={{ position: "absolute", left: 0, top: 0, height: 2, width: `${Math.min(100, (m.v / m.t) * 100)}%`, background: m.v > m.t ? C.bad : C.sub }} /></span>
            <span style={{ width: 88, textAlign: "right", ...num }}>{m.v}<span style={{ color: C.muted, fontSize: 12 }}> / {m.t}</span></span>
            <span style={{ width: 56, textAlign: "right", fontSize: 12, color: m.v > m.t ? C.bad : C.muted, ...num }}>{m.v > m.t ? `+${m.v - m.t}` : `−${m.t - m.v}`}</span>
          </div>
        ))}
      </div>

      <div style={rise(3)}>
        <H right={`${D.meals.length}끼 항목 · 운동 ${D.exs.length}건`}>오늘의 기록</H>
        <div style={{ position: "relative", paddingTop: 8 }}>
          <div style={{ position: "absolute", left: 47, top: 16, bottom: 12, width: 1, background: C.line }} />
          {items.map((it, i) => { const showH = it.h !== lastH; lastH = it.h; return (
            <div key={i} style={{ display: "flex", alignItems: "center", minHeight: 40, fontSize: 15 }}>
              <span style={{ width: 36, fontSize: 12, color: C.muted, ...num }}>{showH ? `${String(it.h).padStart(2, "0")}시` : ""}</span>
              <span style={{ width: 24, display: "flex", justifyContent: "center", position: "relative" }}><span style={{ width: 7, height: 7, borderRadius: 4, background: it.ex ? C.gold : C.bg, border: `1px solid ${it.ex ? C.gold : C.sub}` }} /></span>
              <span style={{ flex: 1, minWidth: 0, paddingLeft: 8, color: it.ex ? C.gold : C.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{it.n}<span style={{ color: C.muted, fontSize: 13 }}> {it.x}</span></span>
              <span style={{ fontSize: 13, color: C.sub, ...num }}>{it.k}</span>
            </div>
          ); })}
        </div>
      </div>

      <div style={{ position: "fixed", left: 0, right: 0, bottom: 16, display: "flex", justifyContent: "center", pointerEvents: "none" }}>
        <div style={{ display: "flex", gap: 4, padding: 4, background: "rgba(38,36,33,0.96)", border: `1px solid ${C.line}`, borderRadius: 16 }}>
          {TABS.map(([l, d], i) => (
            <div key={l} style={{ display: "flex", alignItems: "center", gap: 6, height: 44, padding: i === 0 ? "0 16px 0 12px" : "0 12px", borderRadius: 12, background: i === 0 ? C.text : "transparent", color: i === 0 ? C.bg : C.sub, fontSize: 13, fontWeight: 500 }}>
              <Icon d={d} />{i === 0 && l}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
