// 시연용 — 홈 H(둥근 타일·링) 분위기의 식단·운동 화면 컨셉. 숫자는 지어낸 샘플.
import React from "react";
import { buildSample, dayStr } from "./mock/sample.js";
import { fmt, num, FONT, EASE, Icon, I, TABS } from "./homeData.jsx";
export const C = { bg: "#161513", line: "rgba(239,233,222,0.12)", text: "#efe9de", sub: "#b0a99b", muted: "#857f73", gold: "#d4af37", tile: "#211f1c", chip: "#2e2b27", fill: "#4a453d", bad: "#e5484d" };
export const KF = `@keyframes bp-rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }`;
export const rise = (i) => ({ animation: `bp-rise 420ms ${EASE} ${i * 50}ms both` });
export const tile = { background: C.tile, borderRadius: 24, padding: 20 };
const DOW = ["일", "월", "화", "수", "목", "금", "토"];
export const X = { search: <><circle cx="11" cy="11" r="6" /><path d="m20 20-4.5-4.5" /></>, cam: <><rect x="3" y="7" width="18" height="13" rx="3" /><circle cx="12" cy="13.5" r="3.5" /><path d="M9 7l1.5-2h3L15 7" /></>, plus: <path d="M12 6v12M6 12h12" /> };
const BUCKET = [["새벽", 0, 6], ["아침", 6, 11], ["점심", 11, 15], ["저녁", 15, 21], ["야간", 21, 24]];

export function data() {
  const all = buildSample(); const day = (n) => all["day:" + dayStr(n)]; const t = day(0);
  const kc = (m) => m.k * m.serving, sum = (ms, k) => Math.round(ms.reduce((s, m) => s + m[k] * m.serving, 0));
  const intake = sum(t.meals, "k"), ex = t.exercises.reduce((s, e) => s + e.kcal, 0), adj = intake - Math.round(ex * 0.5), T = 1470;
  const P = sum(t.meals, "p"), Cb = sum(t.meals, "c"), F = sum(t.meals, "f"), mk = P * 4 + Cb * 4 + F * 9;
  const ratio = [["단백질", Math.round((P * 4 / mk) * 100), 40], ["탄수", Math.round((Cb * 4 / mk) * 100), 35], ["지방", 0, 25]]; ratio[2][1] = 100 - ratio[0][1] - ratio[1][1];
  const mealBuckets = BUCKET.map(([l, a, b]) => ({ l, v: Math.round(t.meals.filter((m) => m.hour >= a && m.hour < b).reduce((s, m) => s + kc(m), 0)) }));
  const series = []; for (let n = 29; n >= 0; n--) { const d = day(n); series.push(sum(d.meals, "k") - Math.round(d.exercises.reduce((s, e) => s + e.kcal, 0) * 0.5)); }
  const groups = []; t.meals.forEach((m) => { const p = m.hour < 11 ? "아침" : m.hour < 15 ? "점심" : m.hour < 18 ? "간식" : "저녁"; const g = groups.find((x) => x.p === p) || (groups.push({ p, items: [] }), groups[groups.length - 1]); g.items.push(m); });
  groups.forEach((g) => { g.k = Math.round(g.items.reduce((s, m) => s + kc(m), 0)); });
  const d = new Date();
  // 운동
  const mins = (n) => day(n).exercises.reduce((s, e) => s + e.duration, 0);
  let streak = 0; for (let n = 0; n < 35; n++) { if (day(n).exercises.length) streak++; else break; }
  let best = 0, run = 0; for (let n = 34; n >= 0; n--) { if (day(n).exercises.length) { run++; best = Math.max(best, run); } else run = 0; }
  const week = []; for (let n = 6; n >= 0; n--) { const dd = new Date(); dd.setDate(dd.getDate() - n); week.push({ d: DOW[dd.getDay()], ex: mins(n) > 0, today: n === 0 }); }
  const byDow = DOW.map(() => 0); for (let n = 0; n < 28; n++) { const dd = new Date(); dd.setDate(dd.getDate() - n); byDow[dd.getDay()] += mins(n); }
  const dowTotal = byDow.reduce((a, b) => a + b, 0);
  const cal = []; const start = 34 - ((new Date().getDay() + 6) % 7 + 28 - 34 + 34) % 7; // 월요일 시작에 맞춘 5주
  const first = 28 + ((new Date().getDay() + 6) % 7); for (let n = first; n >= 0; n--) { const dd = new Date(); dd.setDate(dd.getDate() - n); cal.push({ date: dd.getDate(), m: n <= 34 ? mins(n) : 0, today: n === 0 }); }
  void start;
  return { T, intake, adj, left: T - adj, P, Cb, F, ratio, mealBuckets, series, over: series.filter((v) => v > T).length, groups, meals: t.meals,
    yesterday: [...new Set(day(1).meals.map((m) => m.n))].slice(0, 6), month: d.getMonth() + 1, date: d.getDate(), dow: DOW[d.getDay()] + "요일",
    exs: t.exercises, exMin: mins(0), exKcal: ex, met: t.exercises.length ? (t.exercises.reduce((s, e) => s + e.m * e.duration, 0) / mins(0)).toFixed(1) : "–",
    streak, best, week, byDow: [1, 2, 3, 4, 5, 6, 0].map((i) => ({ d: DOW[i], v: byDow[i], we: i === 0 || i === 6 })), weekend: Math.round(((byDow[0] + byDow[6]) / dowTotal) * 100),
    yEx: day(1).exercises, cal,
    exBuckets: BUCKET.map(([l, a, b]) => ({ l, v: t.exercises.filter((e) => e.hour >= a && e.hour < b).reduce((s2, e) => s2 + e.duration, 0), hot: true })) };
}

export function Shell({ tab, title, D, children }) {
  return (
    <div style={{ fontFamily: FONT, background: C.bg, color: C.text, minHeight: "100vh", maxWidth: 480, margin: "0 auto", padding: "0 20px 112px" }}>
      <style>{KF}</style>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", height: 56, fontSize: 13, color: C.sub }}>
        <span style={{ fontSize: 20, fontWeight: 600, color: C.text }}>{title}</span><span>{D.month}월 {D.date}일 {D.dow}</span>
      </div>
      {children}
      <div style={{ position: "fixed", left: 0, right: 0, bottom: 16, display: "flex", justifyContent: "center" }}>
        <div style={{ display: "flex", gap: 4, padding: 4, borderRadius: 28, background: "rgba(34,32,28,0.96)", border: `1px solid ${C.line}` }}>
          {TABS.map(([l, d], i) => <div key={l} style={{ height: 44, padding: i === tab ? "0 16px" : "0 14px", borderRadius: 22, display: "flex", alignItems: "center", gap: 6, fontSize: 13, background: i === tab ? C.text : "transparent", color: i === tab ? C.bg : C.muted }}><Icon d={d} />{i === tab && l}</div>)}
        </div>
      </div>
    </div>
  );
}
export const H = ({ children, right }) => <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", margin: "32px 4px 12px" }}><span style={{ fontSize: 16, fontWeight: 600 }}>{children}</span>{right && <span style={{ fontSize: 12, color: C.muted, ...num }}>{right}</span>}</div>;
const Search = ({ ph, cam }) => (
  <div style={{ display: "flex", gap: 8 }}>
    <div style={{ flex: 1, height: 52, borderRadius: 26, background: C.tile, display: "flex", alignItems: "center", gap: 12, padding: "0 20px", color: C.muted, fontSize: 14 }}><Icon d={X.search} />{ph}</div>
    {cam && <div style={{ width: 52, height: 52, borderRadius: 26, background: C.text, color: C.bg, display: "flex", alignItems: "center", justifyContent: "center" }}><Icon d={X.cam} /></div>}
  </div>
);
const Chips = ({ items }) => (
  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
    {items.map((n) => <span key={n} style={{ height: 36, padding: "0 12px 0 14px", borderRadius: 18, background: C.chip, fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}>{n}<span style={{ color: C.muted, display: "flex" }}><Icon d={X.plus} size={14} /></span></span>)}
  </div>
);
export const Pillars = ({ items, h = 96, unit = "" }) => { const max = Math.max(1, ...items.map((b) => b.v)); return (
  <div style={{ display: "flex", gap: 8 }}>
    {items.map((b) => (
      <div key={b.l} style={{ flex: 1, textAlign: "center" }}>
        <div style={{ position: "relative", height: h, borderRadius: 18, background: C.chip, overflow: "hidden" }}>
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: `${(b.v / max) * 100}%`, minHeight: b.v ? 18 : 0, borderRadius: 18, background: b.hot ? C.gold : C.sub }} />
        </div>
        <div style={{ fontSize: 12, marginTop: 8, color: b.dim ? C.muted : C.text }}>{b.l}</div>
        <div style={{ fontSize: 11, color: C.muted, marginTop: 2, ...num }}>{b.v ? fmt(b.v) + unit : "–"}</div>
      </div>
    ))}
  </div>); };
export function Spark({ D }) {
  const W = 320, Hh = 88, mx = Math.max(...D.series, D.T) * 1.05, mn = Math.min(...D.series) * 0.9;
  const x = (i) => (i / (D.series.length - 1)) * W, y = (v) => Hh - ((v - mn) / (mx - mn)) * Hh;
  let d = `M ${x(0)} ${y(D.series[0])}`; for (let i = 1; i < D.series.length; i++) { const xm = (x(i - 1) + x(i)) / 2; d += ` C ${xm} ${y(D.series[i - 1])}, ${xm} ${y(D.series[i])}, ${x(i)} ${y(D.series[i])}`; }
  return (
    <svg viewBox={`0 0 ${W} ${Hh}`} width="100%" style={{ display: "block", overflow: "visible" }} aria-hidden="true">
      <path d={`${d} L ${W} ${Hh} L 0 ${Hh} Z`} fill={C.chip} />
      <path d={d} fill="none" stroke={C.text} strokeWidth="2" strokeLinecap="round" />
      <line x1="0" x2={W} y1={y(D.T)} y2={y(D.T)} stroke={C.gold} strokeWidth="1.5" strokeDasharray="2 6" strokeLinecap="round" />
      {D.series.map((v, i) => v > D.T && <circle key={i} cx={x(i)} cy={y(v)} r="3.5" fill={C.bad} />)}
    </svg>
  );
}
const MealTiles = ({ D }) => D.groups.map((g) => (
  <div key={g.p} style={{ ...tile, padding: "16px 20px 8px", marginTop: 12 }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}><span style={{ fontSize: 14, fontWeight: 600 }}>{g.p}</span><span style={{ fontSize: 13, color: C.sub, ...num }}>{fmt(g.k)} kcal</span></div>
    {g.items.map((m, i) => (
      <div key={i} style={{ display: "flex", alignItems: "center", height: 44 }}>
        <span style={{ width: 40, fontSize: 12, color: C.muted, ...num }}>{String(m.hour).padStart(2, "0")}시</span>
        <span style={{ flex: 1, fontSize: 14 }}>{m.n}{m.serving !== 1 && <span style={{ color: C.muted, fontSize: 12 }}> ×{m.serving}</span>}</span>
        <span style={{ fontSize: 14, ...num }}>{fmt(m.k * m.serving)}</span>
      </div>
    ))}
  </div>
));
const Composition = ({ D }) => { const sh = [C.text, C.sub, C.fill], fg = [C.bg, C.bg, C.text]; return (
  <div>
    <div style={{ display: "flex", gap: 4, height: 44 }}>
      {D.ratio.map(([l, v], i) => <div key={l} style={{ flex: v, borderRadius: 22, background: sh[i], color: fg[i], display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 600, ...num }}>{v}%</div>)}
    </div>
    <div style={{ display: "flex", gap: 4, marginTop: 8 }}>
      {D.ratio.map(([l, v, t]) => <div key={l} style={{ flex: v, textAlign: "center", fontSize: 11, color: C.muted, ...num }}><span style={{ color: C.sub }}>{l}</span> 목표 {t}</div>)}
    </div>
  </div>); };

/* 식단 1 — 살펴보기 먼저: 다음 끼니 권장이 주인공 */
export function DietA() {
  const D = data();
  return (
    <Shell tab={1} title="식단" D={D}>
      <div style={{ ...tile, padding: 24, textAlign: "center", ...rise(0) }}>
        <div style={{ fontSize: 13, color: C.sub }}>다음 끼니 권장</div>
        <div style={{ fontSize: 56, fontWeight: 400, letterSpacing: "-0.03em", lineHeight: 1.1, marginTop: 8, ...num }}>{fmt(D.left / 2)}<span style={{ fontSize: 16, color: C.muted, letterSpacing: 0 }}> kcal</span></div>
        <div style={{ display: "flex", justifyContent: "center", gap: 8, marginTop: 16 }}>
          {[["단백질", Math.round((148 - D.P) / 2)], ["탄수화물", Math.round((163 - D.Cb) / 2)]].map(([l, v]) => <span key={l} style={{ height: 36, padding: "0 16px", borderRadius: 18, background: C.chip, fontSize: 13, color: C.sub, display: "flex", alignItems: "center", gap: 6 }}>{l} <b style={{ color: C.text, fontWeight: 600, ...num }}>{v}g</b></span>)}
        </div>
        <div style={{ fontSize: 12, color: C.muted, marginTop: 16, ...num }}>남은 {fmt(D.left)} kcal을 남은 끼니 2번으로 나눈 값</div>
      </div>
      <H right="열량 비율">오늘 구성</H>
      <div style={rise(1)}><Composition D={D} /></div>
      <H right="kcal">시간대</H>
      <div style={rise(2)}><Pillars items={D.mealBuckets} /></div>
      <H right={`초과 ${D.over}일 / 30일`}>한 달 흐름</H>
      <div style={{ ...tile, ...rise(3) }}><Spark D={D} /><div style={{ fontSize: 11, color: C.muted, marginTop: 12 }}><span style={{ color: C.gold }}>점선</span> 목표 {fmt(D.T)} · <span style={{ color: C.bad }}>빨간 점</span> 넘은 날</div></div>
      <H>기록하기</H>
      <Search ph="음식 검색" cam /><Chips items={D.yesterday} />
      <H right={`섭취 ${fmt(D.intake)} kcal`}>오늘 기록</H>
      <MealTiles D={D} />
    </Shell>
  );
}
/* 식단 2 — 기록 먼저: 검색이 맨 위, 살펴보기는 아래 작은 타일 */
export function DietB() {
  const D = data();
  const events = D.meals;
  return (
    <Shell tab={1} title="식단" D={D}>
      <div style={rise(0)}><Search ph="무엇을 드셨나요" cam /><Chips items={D.yesterday.slice(0, 4)} /></div>
      <div style={{ display: "flex", gap: 12, marginTop: 24, ...rise(1) }}>
        <div style={{ ...tile, flex: 1, padding: 16 }}><div style={{ fontSize: 12, color: C.sub }}>오늘 섭취</div><div style={{ fontSize: 24, fontWeight: 600, marginTop: 4, ...num }}>{fmt(D.intake)}</div></div>
        <div style={{ ...tile, flex: 1, padding: 16 }}><div style={{ fontSize: 12, color: C.sub }}>다음 끼니 권장</div><div style={{ fontSize: 24, fontWeight: 600, marginTop: 4, color: C.gold, ...num }}>{fmt(D.left / 2)}</div></div>
      </div>
      <H right={`${D.meals.length}개`}>오늘 기록</H>
      <div style={{ position: "relative", ...rise(2) }}>
        <span style={{ position: "absolute", left: 47, top: 16, bottom: 20, width: 1, background: C.line }} />
        {events.map((e, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", height: 44 }}>
            <span style={{ width: 36, fontSize: 12, color: C.muted, ...num }}>{events[i - 1]?.hour === e.hour ? "" : String(e.hour).padStart(2, "0") + "시"}</span>
            <span style={{ width: 24, display: "flex", justifyContent: "center" }}><span style={{ width: 7, height: 7, borderRadius: 4, background: C.bg, border: `1px solid ${C.sub}`, position: "relative" }} /></span>
            <span style={{ flex: 1, fontSize: 14, paddingLeft: 8 }}>{e.n}</span><span style={{ fontSize: 13, color: C.sub, ...num }}>{fmt(e.k * e.serving)}</span>
          </div>
        ))}
      </div>
      <H>살펴보기</H>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, ...rise(3) }}>
        <div style={{ ...tile, padding: 16 }}><div style={{ fontSize: 12, color: C.sub }}>단백질 비율</div><div style={{ fontSize: 28, fontWeight: 500, marginTop: 4, ...num }}>{D.ratio[0][1]}%</div><div style={{ fontSize: 11, color: C.muted }}>목표 40%</div></div>
        <div style={{ ...tile, padding: 16 }}><div style={{ fontSize: 12, color: C.sub }}>가장 많이 먹은 때</div><div style={{ fontSize: 28, fontWeight: 500, marginTop: 4 }}>{[...D.mealBuckets].sort((a, b) => b.v - a.v)[0].l}</div><div style={{ fontSize: 11, color: C.muted, ...num }}>{fmt([...D.mealBuckets].sort((a, b) => b.v - a.v)[0].v)} kcal</div></div>
        <div style={{ ...tile, padding: 16, gridColumn: "1 / 3" }}><div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: C.sub, marginBottom: 12 }}><span>한 달 흐름</span><span style={num}>초과 {D.over}일 / 30일</span></div><Spark D={D} /></div>
      </div>
    </Shell>
  );
}

const Stamp = ({ size, children, tilt = -8, fill }) => (
  <span style={{ width: size, height: size, borderRadius: size / 2, border: `1.5px solid ${C.gold}`, color: fill ? C.bg : C.gold, background: fill ? C.gold : "transparent", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", transform: `rotate(${tilt}deg)`, boxShadow: fill ? "none" : `inset 0 0 0 3px ${C.bg}, inset 0 0 0 4px rgba(212,175,55,0.5)`, flexShrink: 0 }}>{children}</span>
);
const ExTiles = ({ D }) => (
  <div style={{ display: "flex", gap: 12 }}>
    {[["시간", D.exMin, "분"], ["소모", "−" + fmt(D.exKcal), "kcal"], ["평균 강도", D.met, "MET"]].map(([l, v, u]) => (
      <div key={l} style={{ ...tile, flex: 1, padding: 16 }}><div style={{ fontSize: 12, color: C.sub }}>{l}</div><div style={{ fontSize: 22, fontWeight: 600, marginTop: 4, ...num }}>{v}</div><div style={{ fontSize: 11, color: C.muted }}>{u}</div></div>
    ))}
  </div>
);
const ExList = ({ D }) => (
  <div style={{ ...tile, padding: "8px 20px" }}>
    {D.exs.map((e, i) => (
      <div key={i} style={{ display: "flex", alignItems: "center", height: 52, borderTop: i ? `1px solid ${C.line}` : "none" }}>
        <span style={{ width: 40, fontSize: 12, color: C.muted, ...num }}>{String(e.hour).padStart(2, "0")}시</span>
        <span style={{ flex: 1, fontSize: 14, color: C.gold }}>{e.n} <span style={{ color: C.muted, fontSize: 12 }}>{e.duration}분</span></span>
        <span style={{ fontSize: 14, ...num }}>−{fmt(e.kcal)}</span>
      </div>
    ))}
  </div>
);
/* 운동 1 — 도장판: 큰 연속 도장과 이번 주 도장 줄이 주인공 */
export function ExA() {
  const D = data();
  return (
    <Shell tab={2} title="운동" D={D}>
      <div style={{ ...tile, padding: 24, ...rise(0) }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <Stamp size={104} tilt={-10}><span style={{ fontSize: 30, fontWeight: 600, lineHeight: 1, ...num }}>{D.streak}일</span><span style={{ fontSize: 12, marginTop: 4 }}>연속</span></Stamp>
          <div><div style={{ fontSize: 20, fontWeight: 600 }}>오늘도 찍었습니다</div><div style={{ fontSize: 13, color: C.sub, marginTop: 4, ...num }}>가장 길었던 연속 {D.best}일</div></div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 24 }}>
          {D.week.map((w, i) => (
            <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
              <span style={{ width: 34, height: 34, borderRadius: 17, display: "flex", alignItems: "center", justifyContent: "center", color: w.today ? C.bg : C.gold, background: w.ex ? (w.today ? C.gold : "rgba(212,175,55,0.14)") : C.chip, transform: w.ex ? `rotate(${i % 2 ? 6 : -8}deg)` : "none" }}>{w.ex && <Icon d={I.check} size={16} />}</span>
              <span style={{ fontSize: 11, color: w.today ? C.text : C.muted }}>{w.today ? "오늘" : w.d}</span>
            </div>
          ))}
        </div>
      </div>
      <div style={{ marginTop: 12, ...rise(1) }}><ExTiles D={D} /></div>
      <H right={`최근 4주 · 주말 비중 ${D.weekend}%`}>요일별 운동 시간</H>
      <div style={rise(2)}><Pillars items={D.byDow.map((b) => ({ l: b.d, v: b.v, dim: b.we }))} unit="분" /></div>
      <H>기록하기</H>
      <Search ph="운동 검색" /><Chips items={D.yEx.map((e) => `${e.n} ${e.duration}분`)} />
      <H right={`소모 ${fmt(D.exKcal)} kcal`}>오늘 운동</H>
      <ExList D={D} />
    </Shell>
  );
}
/* 운동 2 — 달력: 오늘 숫자를 크게, 다섯 주를 점 달력으로 */
export function ExB() {
  const D = data();
  const mx = Math.max(...D.cal.map((c) => c.m));
  return (
    <Shell tab={2} title="운동" D={D}>
      <div style={{ textAlign: "center", padding: "16px 0 8px", ...rise(0) }}>
        <div style={{ fontSize: 13, color: C.sub }}>오늘 운동</div>
        <div style={{ fontSize: 72, fontWeight: 300, letterSpacing: "-0.04em", lineHeight: 1.05, ...num }}>{D.exMin}<span style={{ fontSize: 20, color: C.muted, letterSpacing: 0 }}> 분</span></div>
        <div style={{ display: "flex", justifyContent: "center", gap: 8, marginTop: 12 }}>
          {[`−${fmt(D.exKcal)} kcal`, `MET ${D.met}`].map((t) => <span key={t} style={{ height: 36, padding: "0 16px", borderRadius: 18, background: C.tile, fontSize: 13, display: "flex", alignItems: "center", ...num }}>{t}</span>)}
          <span style={{ height: 36, padding: "0 16px", borderRadius: 18, background: C.gold, color: C.bg, fontSize: 13, fontWeight: 600, display: "flex", alignItems: "center", ...num }}>{D.streak}일 연속</span>
        </div>
      </div>
      <H right="점이 클수록 오래 한 날">다섯 주</H>
      <div style={{ ...tile, ...rise(1) }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", rowGap: 8 }}>
          {["월", "화", "수", "목", "금", "토", "일"].map((d) => <div key={d} style={{ textAlign: "center", fontSize: 11, color: C.muted, paddingBottom: 4 }}>{d}</div>)}
          {D.cal.map((c, i) => { const s = c.m ? 14 + (c.m / mx) * 16 : 6; return (
            <div key={i} style={{ height: 36, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <span style={{ width: s, height: s, borderRadius: s / 2, background: c.m ? C.gold : C.chip, opacity: c.m ? (c.today ? 1 : 0.75) : 1, boxShadow: c.today ? `0 0 0 3px ${C.tile}, 0 0 0 4.5px ${C.text}` : "none" }} />
            </div>); })}
        </div>
        <div style={{ fontSize: 12, color: C.sub, marginTop: 16, textAlign: "center", ...num }}>가장 길었던 연속 {D.best}일 · 주말 비중 {D.weekend}%</div>
      </div>
      <H>기록하기</H>
      <Search ph="운동 검색" /><Chips items={D.yEx.map((e) => `${e.n} ${e.duration}분`)} />
      <H right={`소모 ${fmt(D.exKcal)} kcal`}>오늘 운동</H>
      <ExList D={D} />
    </Shell>
  );
}

const Fab = () => <div style={{ position: "fixed", left: 0, right: 0, bottom: 84, pointerEvents: "none" }}><div style={{ maxWidth: 480, margin: "0 auto", display: "flex", justifyContent: "flex-end", padding: "0 20px" }}><span style={{ width: 56, height: 56, borderRadius: 28, background: C.gold, color: C.bg, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 8px 24px rgba(0,0,0,0.4)" }}><Icon d={X.plus} size={26} sw={2} /></span></div></div>;
export const arcPath = (cx, cy, r, a0, a1) => { const p = (a) => [cx + r * Math.cos((a - 90) * Math.PI / 180), cy + r * Math.sin((a - 90) * Math.PI / 180)]; const [x0, y0] = p(a0), [x1, y1] = p(a1); return `M ${x0} ${y0} A ${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`; };

/* 식단 3 — 큰 링 하나: 구성 비율이 링, 끼니는 옆으로 넘기는 카드, 추가는 떠 있는 + 버튼 */
export function DietC() {
  const D = data(); const sh = [C.text, C.sub, C.fill]; let acc = 0;
  return (
    <Shell tab={1} title="식단" D={D}>
      <div style={{ position: "relative", width: 240, height: 240, margin: "8px auto 0", ...rise(0) }}>
        <svg width="240" height="240" viewBox="0 0 240 240" aria-hidden="true">
          {D.ratio.map(([l, v], i) => { const a0 = acc * 3.6 + 5, a1 = (acc + v) * 3.6 - 5; acc += v; return <path key={l} d={arcPath(120, 120, 102, a0, a1)} fill="none" stroke={sh[i]} strokeWidth="16" strokeLinecap="round" />; })}
        </svg>
        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
          <div style={{ fontSize: 12, color: C.muted }}>오늘 섭취</div>
          <div style={{ fontSize: 48, fontWeight: 400, letterSpacing: "-0.03em", lineHeight: 1.1, ...num }}>{fmt(D.intake)}</div>
          <div style={{ fontSize: 12, color: C.muted }}>kcal</div>
        </div>
      </div>
      <div style={{ display: "flex", justifyContent: "center", gap: 16, marginTop: 16, ...rise(1) }}>
        {D.ratio.map(([l, v, t], i) => <span key={l} style={{ fontSize: 12, color: C.sub, display: "flex", alignItems: "center", gap: 6, ...num }}><span style={{ width: 8, height: 8, borderRadius: 4, background: sh[i] }} />{l} <b style={{ color: C.text, fontWeight: 600 }}>{v}%</b><span style={{ color: C.muted }}>/{t}</span></span>)}
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: 56, borderRadius: 28, background: C.tile, padding: "0 8px 0 20px", marginTop: 24, ...rise(2) }}>
        <span style={{ fontSize: 14 }}>다음 끼니 권장</span>
        <span style={{ height: 40, padding: "0 16px", borderRadius: 20, background: C.gold, color: C.bg, fontSize: 15, fontWeight: 600, display: "flex", alignItems: "center", ...num }}>{fmt(D.left / 2)} kcal</span>
      </div>
      <H right="옆으로 넘기기">끼니</H>
      <div style={{ display: "flex", gap: 12, overflowX: "auto", margin: "0 -20px", padding: "0 20px 4px", scrollSnapType: "x mandatory", ...rise(3) }}>
        {[...D.groups, { p: "저녁", items: [], k: 0 }].map((g) => (
          <div key={g.p} style={{ ...tile, flex: "0 0 62%", scrollSnapAlign: "start", minHeight: 168, display: "flex", flexDirection: "column", border: g.items.length ? "none" : `1.5px dashed ${C.fill}`, background: g.items.length ? C.tile : "transparent" }}>
            <div style={{ fontSize: 13, color: C.sub }}>{g.p}</div>
            {g.items.length ? <>
              <div style={{ fontSize: 28, fontWeight: 500, marginTop: 4, ...num }}>{fmt(g.k)}<span style={{ fontSize: 12, color: C.muted }}> kcal</span></div>
              <div style={{ marginTop: 12, fontSize: 13, color: C.sub, lineHeight: 1.7 }}>{g.items.map((m) => <div key={m.n}>{m.n}</div>)}</div>
            </> : <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, color: C.muted, fontSize: 13 }}><span style={{ width: 40, height: 40, borderRadius: 20, background: C.chip, color: C.text, display: "flex", alignItems: "center", justifyContent: "center" }}><Icon d={X.plus} /></span>아직 기록 없음</div>}
          </div>
        ))}
      </div>
      <H right={`초과 ${D.over}일 / 30일`}>한 달 흐름</H>
      <div style={{ ...tile, ...rise(4) }}><Spark D={D} /></div>
      <Fab />
    </Shell>
  );
}
/* 식단 4 — 끼니 칸 4개: 하루를 네 칸으로, 빈 칸에 권장량이 들어간다 */
export function DietD() {
  const D = data(); const r = 20, len = 2 * Math.PI * r;
  const slots = ["아침", "점심", "간식", "저녁"].map((p) => D.groups.find((g) => g.p === p) || { p, items: [], k: 0 });
  const next = slots.findIndex((g) => !g.items.length);
  return (
    <Shell tab={1} title="식단" D={D}>
      <div style={{ ...rise(0) }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", padding: "0 4px" }}>
          <span style={num}><span style={{ fontSize: 40, fontWeight: 400, letterSpacing: "-0.03em" }}>{fmt(D.intake)}</span><span style={{ fontSize: 14, color: C.muted }}> kcal 섭취</span></span>
          <span style={{ fontSize: 13, color: C.sub, ...num }}>목표까지 {fmt(D.left)}</span>
        </div>
        <div style={{ height: 16, borderRadius: 8, background: C.tile, marginTop: 12, overflow: "hidden" }}><div style={{ width: `${Math.min(100, (D.adj / D.T) * 100)}%`, height: "100%", borderRadius: 8, background: C.text }} /></div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 24 }}>
        {slots.map((g, i) => g.items.length ? (
          <div key={g.p} style={{ ...tile, padding: 16, display: "flex", alignItems: "center", gap: 16, ...rise(1 + i) }}>
            <span style={{ position: "relative", width: 52, height: 52, flexShrink: 0 }}>
              <svg width="52" height="52" viewBox="0 0 52 52" aria-hidden="true" style={{ transform: "rotate(-90deg)" }}><circle cx="26" cy="26" r={r} fill="none" stroke={C.chip} strokeWidth="6" /><circle cx="26" cy="26" r={r} fill="none" stroke={C.text} strokeWidth="6" strokeLinecap="round" strokeDasharray={`${len * (g.k / D.intake)} ${len}`} /></svg>
              <span style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, color: C.sub, ...num }}>{Math.round((g.k / D.intake) * 100)}%</span>
            </span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: "block", fontSize: 15, fontWeight: 600 }}>{g.p}</span>
              <span style={{ display: "block", fontSize: 12, color: C.muted, marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{g.items.map((m) => m.n.split(" ")[0]).join(" · ")}</span>
            </span>
            <span style={{ fontSize: 18, fontWeight: 600, ...num }}>{fmt(g.k)}</span>
            <span style={{ width: 36, height: 36, borderRadius: 18, background: C.chip, display: "flex", alignItems: "center", justifyContent: "center", color: C.sub }}><Icon d={X.plus} size={18} /></span>
          </div>
        ) : (
          <div key={g.p} style={{ borderRadius: 24, padding: 16, display: "flex", alignItems: "center", gap: 16, border: `1.5px dashed ${i === next ? C.gold : C.fill}`, ...rise(1 + i) }}>
            <span style={{ width: 52, height: 52, borderRadius: 26, background: i === next ? C.gold : C.chip, color: i === next ? C.bg : C.text, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Icon d={X.plus} size={24} sw={2} /></span>
            <span style={{ flex: 1 }}><span style={{ display: "block", fontSize: 15, fontWeight: 600 }}>{g.p}</span><span style={{ display: "block", fontSize: 12, color: C.sub, marginTop: 2, ...num }}>권장 {fmt(D.left / 2)} kcal · 단백질 {Math.round((148 - D.P) / 2)}g</span></span>
          </div>
        ))}
      </div>
      <H>살펴보기</H>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {[`단백질 ${D.ratio[0][1]}% (목표 40)`, `탄수 ${D.ratio[1][1]}%`, `지방 ${D.ratio[2][1]}%`, `한 달 초과 ${D.over}일`].map((t) => <span key={t} style={{ height: 36, padding: "0 14px", borderRadius: 18, background: C.tile, fontSize: 13, color: C.sub, display: "flex", alignItems: "center", ...num }}>{t}</span>)}
      </div>
    </Shell>
  );
}
/* 운동 3 — 일주일 링: 일곱 조각 링이 주인공 */
export function ExC() {
  const D = data();
  return (
    <Shell tab={2} title="운동" D={D}>
      <div style={{ position: "relative", width: 260, height: 260, margin: "8px auto 0", ...rise(0) }}>
        <svg width="260" height="260" viewBox="0 0 260 260" aria-hidden="true">
          {D.week.map((w, i) => { const a0 = i * (360 / 7) + 6, a1 = (i + 1) * (360 / 7) - 6; const mid = ((a0 + a1) / 2 - 90) * Math.PI / 180;
            return <g key={i}><path d={arcPath(130, 130, 104, a0, a1)} fill="none" stroke={w.ex ? C.gold : C.chip} strokeOpacity={w.ex && !w.today ? 0.55 : 1} strokeWidth={w.today ? 20 : 14} strokeLinecap="round" />
              <text x={130 + 78 * Math.cos(mid)} y={130 + 78 * Math.sin(mid) + 4} fill={w.today ? C.text : C.muted} fontSize="11" textAnchor="middle">{w.today ? "오늘" : w.d}</text></g>; })}
        </svg>
        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
          <div style={{ fontSize: 52, fontWeight: 500, color: C.gold, lineHeight: 1, letterSpacing: "-0.03em", ...num }}>{D.streak}일</div>
          <div style={{ fontSize: 13, color: C.sub, marginTop: 6 }}>연속</div>
        </div>
      </div>
      <div style={{ textAlign: "center", fontSize: 13, color: C.sub, marginTop: 8, ...num, ...rise(1) }}>이번 주 {D.week.filter((w) => w.ex).length}일 · 가장 길었던 연속 {D.best}일</div>
      <div style={{ marginTop: 24, ...rise(2) }}><ExTiles D={D} /></div>
      <H right={`소모 ${fmt(D.exKcal)} kcal`}>오늘 운동</H>
      <ExList D={D} />
      <H right={`최근 4주 · 주말 ${D.weekend}%`}>요일별</H>
      <Pillars items={D.byDow.map((b) => ({ l: b.d, v: b.v, dim: b.we }))} unit="분" h={72} />
      <Fab />
    </Shell>
  );
}
/* 운동 4 — 오늘 카드: 오늘 한 운동이 큰 카드, 연속은 캡슐 막대, 요일은 가로 캡슐 */
export function ExD() {
  const D = data(); const mx = Math.max(...D.byDow.map((b) => b.v));
  return (
    <Shell tab={2} title="운동" D={D}>
      {D.exs.map((e, i) => (
        <div key={i} style={{ ...tile, padding: 24, background: C.gold, color: C.bg, ...rise(0) }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ width: 48, height: 48, borderRadius: 24, background: "rgba(22,21,19,0.14)", display: "flex", alignItems: "center", justifyContent: "center" }}><Icon d={I.ex} size={24} sw={2} /></span>
            <span><span style={{ display: "block", fontSize: 18, fontWeight: 700 }}>{e.n}</span><span style={{ display: "block", fontSize: 12, opacity: 0.7, ...num }}>오늘 {String(e.hour).padStart(2, "0")}시</span></span>
          </div>
          <div style={{ display: "flex", gap: 24, marginTop: 20, ...num }}>
            {[[e.duration, "분"], ["−" + fmt(e.kcal), "kcal"], [e.m.toFixed(1), "MET"]].map(([v, u]) => <span key={u}><span style={{ fontSize: 32, fontWeight: 600, letterSpacing: "-0.02em" }}>{v}</span><span style={{ fontSize: 12, opacity: 0.7 }}> {u}</span></span>)}
          </div>
        </div>
      ))}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, height: 52, borderRadius: 26, background: C.tile, marginTop: 12, fontSize: 14, ...rise(1) }}><Icon d={X.plus} size={18} />운동 추가</div>
      <H right={`최장 ${D.best}일`}>연속 {D.streak}일</H>
      <div style={{ display: "flex", gap: 6, ...rise(2) }}>
        {Array.from({ length: D.best }, (_, i) => <span key={i} style={{ flex: 1, height: 16, borderRadius: 8, background: i < D.streak ? C.gold : C.tile }} />)}
      </div>
      <H right="분">오늘 시간대</H>
      <div style={rise(3)}><Pillars items={D.exBuckets} h={72} /></div>
      <H right={`최근 4주 · 주말 ${D.weekend}%`}>요일별</H>
      <div style={{ display: "flex", flexDirection: "column", gap: 8, ...rise(4) }}>
        {D.byDow.map((b) => (
          <div key={b.d} style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ width: 16, fontSize: 12, color: b.we ? C.muted : C.sub }}>{b.d}</span>
            <span style={{ flex: 1, height: 28, borderRadius: 14, background: C.tile, overflow: "hidden" }}><span style={{ display: "block", width: `${(b.v / mx) * 100}%`, height: "100%", borderRadius: 14, background: C.fill }} /></span>
            <span style={{ width: 44, textAlign: "right", fontSize: 12, color: C.sub, ...num }}>{b.v ? b.v + "분" : "–"}</span>
          </div>
        ))}
      </div>
    </Shell>
  );
}
