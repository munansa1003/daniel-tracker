// 시연용 — 홈 화면에 다듬기 9단계를 전부 적용한 예시. 숫자는 '전' 화면과 같은 샘플이다.
import React from "react";
import { buildSample, dayStr } from "./mock/sample.js";

const C = { bg: "#141414", deep: "#0f0f10", card: "#19191b", raised: "#232325", line: "rgba(237,237,237,0.08)", text: "#ededed", sub: "#a1a1a6", muted: "#85858b", gold: "#d4af37", good: "#4cc38a", bad: "#e5484d" };
const num = { fontVariantNumeric: "tabular-nums", fontFeatureSettings: '"tnum"' };
const fmt = (n) => Math.round(n).toLocaleString();
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

const Icon = ({ d, size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);
const I = {
  home: <><path d="M4 11 12 4l8 7" /><path d="M6 10v9h12v-9" /></>,
  diet: <><path d="M7 4v7a2 2 0 0 0 4 0V4" /><path d="M9 11v9" /><path d="M16 4c-1.5 1-2 3-2 5s.5 3 2 3v8" /></>,
  ex: <><path d="M4 9v6" /><path d="M7 7v10" /><path d="M17 7v10" /><path d="M20 9v6" /><path d="M7 12h10" /></>,
  body: <><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M9 9.5a3.5 3.5 0 0 1 6 0" /><path d="m12 9.5 1.5-2" /></>,
  stats: <><path d="M5 20V11" /><path d="M12 20V5" /><path d="M19 20v-6" /></>,
  check: <path d="m6 12.5 4 4 8-9" />,
  chevron: <path d="m6 9 6 6 6-6" />,
};

function Gauge({ value, z1, z2, t }) {
  // 눈금은 구간이 고르게 보이도록 위험 구간 앞쪽을 잘라서 그린다
  const pad = (t - z1) * 0.7, min = z1 - pad, max = t + pad, span = max - min;
  const pos = Math.max(1, Math.min(99, ((value - min) / span) * 100));
  const seg = [{ w: z1 - min, on: value < z1 }, { w: z2 - z1, on: value >= z1 && value < z2 }, { w: t - z2, on: value >= z2 && value <= t }, { w: max - t, on: value > t }];
  const tone = ["rgba(229,72,77,0.55)", "rgba(212,175,55,0.75)", "rgba(76,195,138,0.7)", "rgba(212,175,55,0.75)"];
  const at = (v) => `${((v - min) / span) * 100}%`;
  return (
    <div style={{ marginTop: 24 }}>
      <div style={{ position: "relative", height: 28 }}>
        <div style={{ position: "absolute", left: 0, right: 0, top: 10, height: 8, display: "flex", gap: 2 }}>
          {seg.map((s, i) => <div key={i} style={{ flex: s.w, background: s.on ? tone[i] : C.raised, borderRadius: i === 0 ? "4px 1px 1px 4px" : i === 3 ? "1px 4px 4px 1px" : 1 }} />)}
        </div>
        <div style={{ position: "absolute", left: `calc(${pos}% - 1px)`, top: 2, width: 2, height: 24, background: C.text, borderRadius: 1 }} />
      </div>
      <div style={{ position: "relative", height: 16, marginTop: 4, fontSize: 11, color: C.muted, ...num }}>
        {[z1, z2, t].map((v) => <span key={v} style={{ position: "absolute", left: at(v), transform: "translateX(-50%)" }}>{fmt(v)}</span>)}
      </div>
      <div style={{ display: "flex", marginTop: 4, fontSize: 11, color: C.muted }}>
        {["위험", "주의", "적정", "초과"].map((l, i) => <span key={l} style={{ flex: seg[i].w, textAlign: "center", color: seg[i].on ? C.text : C.muted }}>{l}</span>)}
      </div>
    </div>
  );
}

function Macro({ label, v, t, note }) {
  const left = t - v;
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ fontSize: 12, color: C.sub }}>{label}</div>
      <div style={{ marginTop: 8, ...num }}>
        <span style={{ fontSize: 24, fontWeight: 500, color: C.text, lineHeight: 1 }}>{v}</span>
        <span style={{ fontSize: 12, color: C.muted }}> / {t}g</span>
      </div>
      <div style={{ height: 4, background: C.raised, borderRadius: 2, marginTop: 12, overflow: "hidden" }}>
        <div style={{ width: `${Math.min(100, (v / t) * 100)}%`, height: "100%", background: left < 0 ? C.bad : C.sub, borderRadius: 2 }} />
      </div>
      <div style={{ fontSize: 11, color: left < 0 ? C.bad : C.muted, marginTop: 8, ...num }}>{left < 0 ? `${-left}g 초과` : `${left}g 남음`}{note ? ` · ${note}` : ""}</div>
    </div>
  );
}

const Row = ({ time, name, extra, right }) => (
  <div style={{ display: "flex", alignItems: "center", height: 40, borderTop: `1px solid ${C.line}`, fontSize: 14 }}>
    <span style={{ width: 40, fontSize: 12, color: C.muted, ...num }}>{time}</span>
    <span style={{ flex: 1, minWidth: 0, color: C.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{name}{extra && <span style={{ color: C.muted }}> {extra}</span>}</span>
    <span style={{ fontSize: 13, color: C.sub, ...num }}>{right}</span>
  </div>
);
const GroupHead = ({ label, meta }) => (
  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", padding: "16px 0 8px" }}>
    <span style={{ fontSize: 12, color: C.sub }}>{label}</span>
    <span style={{ fontSize: 11, color: C.muted, ...num }}>{meta}</span>
  </div>
);
const period = (h) => (h < 11 ? "아침" : h < 15 ? "점심" : h < 18 ? "간식" : "저녁");

export function HomeAfter() {
  const day = buildSample()["day:" + dayStr(0)];
  const meals = day.meals, exs = day.exercises;
  const sum = (k) => Math.round(meals.reduce((s, m) => s + m[k] * m.serving, 0));
  const intake = sum("k"), exTotal = exs.reduce((s, e) => s + e.kcal, 0), eatback = Math.round(exTotal * 0.5);
  const adj = intake - eatback, T = 1470, z1 = Math.round(T * 0.75), z2 = Math.round(T * 0.9);
  const status = adj < z1 ? ["너무 적음", C.bad] : adj < z2 ? ["공격적", C.gold] : adj <= T ? ["적정", C.good] : ["초과", C.gold];
  const groups = []; meals.forEach((m) => { const p = period(m.hour); const g = groups.find((x) => x.p === p) || (groups.push({ p, items: [] }), groups[groups.length - 1]); g.items.push(m); });
  const d = new Date(); const title = `${d.getMonth() + 1}월 ${d.getDate()}일`; const dow = ["일", "월", "화", "수", "목", "금", "토"][d.getDay()] + "요일";
  const card = { background: C.card, border: `1px solid ${C.line}`, borderRadius: 16, padding: 20 };
  const rise = (i) => ({ animation: `bp-rise 420ms ${EASE} ${i * 50}ms both` });
  return (
    <div style={{ fontFamily: "'Pretendard', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif", background: C.bg, color: C.text, minHeight: "100vh", maxWidth: 480, margin: "0 auto", padding: "0 16px 96px" }}>
      <style>{`@keyframes bp-rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }`}</style>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", height: 56 }}>
        <span style={{ fontSize: 16, fontWeight: 500 }}>Body Plan</span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4, height: 32, padding: "0 12px", background: C.raised, border: `1px solid ${C.line}`, borderRadius: 8, fontSize: 13, color: C.sub, ...num }}>오늘 <Icon d={I.chevron} size={16} /></span>
      </div>

      <div style={{ padding: "16px 4px 24px", ...rise(0) }}>
        <div style={{ fontSize: 32, fontWeight: 500, lineHeight: 1.15, letterSpacing: "-0.01em" }}>{title} <span style={{ color: C.muted }}>{dow}</span></div>
        <div style={{ fontSize: 13, color: C.sub, marginTop: 8 }}>감량 모드 · 목표 체지방 16%</div>
      </div>

      <div style={{ ...card, padding: 24, ...rise(1) }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: C.sub }}>
          보정 섭취
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: C.text }}><span style={{ width: 6, height: 6, borderRadius: 3, background: status[1] }} />{status[0]}</span>
        </div>
        <div style={{ marginTop: 12, ...num }}>
          <span style={{ fontSize: 56, fontWeight: 500, lineHeight: 1, letterSpacing: "-0.03em" }}>{fmt(adj)}</span>
          <span style={{ fontSize: 16, color: C.muted, marginLeft: 8 }}>kcal</span>
        </div>
        <div style={{ fontSize: 13, color: C.sub, marginTop: 12, ...num }}>목표 {fmt(T)}까지 <span style={{ color: C.text }}>{fmt(T - adj)}</span> 남음</div>
        <Gauge value={adj} z1={z1} z2={z2} t={T} />
        <div style={{ display: "flex", marginTop: 24, paddingTop: 16, borderTop: `1px solid ${C.line}` }}>
          {[["섭취", fmt(intake)], ["운동 소모", "−" + fmt(exTotal)], ["운동 반영 50%", "−" + fmt(eatback)]].map(([l, v]) => (
            <div key={l} style={{ flex: 1 }}>
              <div style={{ fontSize: 11, color: C.muted }}>{l}</div>
              <div style={{ fontSize: 16, fontWeight: 500, marginTop: 4, ...num }}>{v}</div>
            </div>
          ))}
        </div>
      </div>

      <div style={{ ...card, marginTop: 12, display: "flex", gap: 20, ...rise(2) }}>
        <Macro label="단백질" v={sum("p")} t={148} />
        <Macro label="탄수화물" v={sum("c")} t={163} note="운동 +33" />
        <Macro label="지방" v={sum("f")} t={40} />
      </div>

      <div style={{ ...card, marginTop: 12, paddingBottom: 8, ...rise(3) }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <span style={{ fontSize: 16, fontWeight: 500 }}>먹은 것</span>
          <span style={{ fontSize: 12, color: C.muted, ...num }}>{meals.length}건 · {fmt(intake)} kcal</span>
        </div>
        {groups.map((g) => {
          const s = (k) => Math.round(g.items.reduce((a, m) => a + m[k] * m.serving, 0));
          return (
            <div key={g.p}>
              <GroupHead label={g.p} meta={`단 ${s("p")} · 탄 ${s("c")} · 지 ${s("f")} · ${fmt(s("k"))} kcal`} />
              {g.items.map((m, i) => <Row key={i} time={`${String(m.hour).padStart(2, "0")}시`} name={m.n} extra={m.serving !== 1 ? `×${m.serving}` : ""} right={fmt(m.k * m.serving)} />)}
            </div>
          );
        })}
      </div>

      <div style={{ ...card, marginTop: 12, paddingBottom: 8, ...rise(4) }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 16, fontWeight: 500 }}>운동</span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 12, color: C.sub, ...num }}>
            4일 연속
            <span title="오늘 운동 도장" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 28, height: 28, borderRadius: 14, border: `1.5px solid ${C.gold}`, color: C.gold, transform: "rotate(-8deg)" }}><Icon d={I.check} size={16} /></span>
          </span>
        </div>
        <GroupHead label="저녁" meta={`${exs.reduce((s, e) => s + e.duration, 0)}분 · −${fmt(exTotal)} kcal`} />
        {exs.map((e, i) => <Row key={i} time={`${String(e.hour).padStart(2, "0")}시`} name={e.n} extra={`${e.duration}분`} right={"−" + fmt(e.kcal)} />)}
      </div>

      <div style={{ position: "fixed", left: 0, right: 0, bottom: 0, background: "rgba(15,15,16,0.96)", borderTop: `1px solid ${C.line}` }}>
        <div style={{ maxWidth: 480, margin: "0 auto", display: "flex", height: 64, paddingBottom: 4 }}>
          {[["홈", I.home], ["식단", I.diet], ["운동", I.ex], ["체성분", I.body], ["통계", I.stats]].map(([l, d], i) => (
            <div key={l} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 4, color: i === 0 ? C.text : C.muted, fontSize: 11 }}>
              <Icon d={d} />{l}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
