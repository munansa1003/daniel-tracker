// 시연용 — 통계 화면 컨셉 4개(홈 H 분위기). 기간·주차·분석 기간·분류·챌린지 참여까지 눌러 볼 수 있다. 저장하지 않는다.
// 숫자는 전부 지어낸 샘플이고, 등급 계산은 앱 규칙(단백질 40 · 칼로리 30 · 운동 30, 주 4회 만점)을 흉내 낸 것이다.
import React, { useState } from "react";
import { buildSample, dayStr } from "./mock/sample.js";
import { fmt, num, Icon, I } from "./homeData.jsx";
import { C, rise, tile, data, Shell, H } from "./DietEx.jsx";
import { pill, Btn, Toast, useToast } from "./Live.jsx";

const PT = 120, KT = 1470, DOW = ["월", "화", "수", "목", "금", "토", "일"];
const r1 = (v) => Math.round(v * 10) / 10, sg = (v, d = 1) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(d).replace(/\.0$/, "");
const md = (d) => d.slice(5).replace("-", ".");
const letter = (s) => (s >= 90 ? "S" : s >= 80 ? "A" : s >= 65 ? "B" : s >= 50 ? "C" : "D");
const fake = (n) => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };

function build() {
  const all = buildSample(), di = (new Date().getDay() + 6) % 7;
  const dayOf = (n) => { const d = all["day:" + dayStr(n)]; if (!d) { const p = Math.round(95 + fake(n) * 45), k = Math.round(1300 + fake(n + 9) * 420), ex = fake(n + 5) > 0.5 ? 240 : 0; return { p, k, ex }; }
    const s = (key) => Math.round(d.meals.reduce((a, m) => a + m[key] * m.serving, 0)); return { p: s("p"), k: s("k"), ex: d.exercises.reduce((a, e) => a + e.kcal, 0) }; };
  const weeks = []; // 0 = 이번 주
  for (let w = 0; w < 8; w++) {
    const days = DOW.map((_, i) => { const n = di + 7 * w - i; return n < 0 ? null : { ...dayOf(n), n }; });
    const got = days.filter(Boolean), cnt = got.length, pD = got.filter((d) => d.p >= PT).length, kD = got.filter((d) => d.k <= KT * 1.1).length, eD = got.filter((d) => d.ex > 0).length;
    const score = cnt ? 40 * pD / cnt + 30 * kD / cnt + 30 * Math.min(1, eD / 4) : 0, avg = (key) => (cnt ? Math.round(got.reduce((a, d) => a + d[key], 0) / cnt) : 0);
    weeks.push({ w, days, cnt, pD, kD, eD, score: Math.round(score), L: letter(score), p: avg("p"), k: avg("k"), ex: avg("ex"), range: md(dayStr(di + 7 * w)) + " ~ " + md(dayStr(di + 7 * w - 6)) });
  }
  return { weeks, body: all.bodylog, di };
}
const Seg = ({ items, v, set, small }) => <div style={{ display: "flex", gap: 4, background: C.chip, borderRadius: 20, padding: 4 }}>{items.map(([k, l]) => <button key={k} onClick={() => set(k)} style={{ flex: 1, height: small ? 28 : 36, borderRadius: 18, border: "none", fontSize: small ? 12 : 13, fontWeight: 500, fontFamily: "inherit", cursor: "pointer", padding: 0, background: v === k ? C.text : "transparent", color: v === k ? C.bg : C.sub }}>{l}</button>)}</div>;
const Ring = ({ p, size = 64, sw = 7, gold, children }) => { const r = (size - sw) / 2, len = 2 * Math.PI * r; return (
  <span style={{ position: "relative", width: size, height: size, display: "inline-block", flexShrink: 0 }}>
    <svg width={size} height={size} aria-hidden="true" style={{ transform: "rotate(-90deg)", display: "block" }}><circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={C.chip} strokeWidth={sw} /><circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={gold ? C.gold : C.text} strokeWidth={sw} strokeLinecap="round" strokeDasharray={`${len * Math.max(0.03, Math.min(1, p))} ${len}`} /></svg>
    <span style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", ...num }}>{children}</span>
  </span>); };
const Curve = ({ vals, h = 56, w = 320, sw = 3, area }) => { const mn = Math.min(...vals), mx = Math.max(...vals), sp = mx - mn || 1, x = (i) => 6 + (i / (vals.length - 1)) * (w - 12), y = (v) => h - 8 - ((v - mn) / sp) * (h - 16);
  let d = ""; vals.forEach((v, i) => { if (!i) d = `M ${x(0)} ${y(v)}`; else { const xm = (x(i - 1) + x(i)) / 2; d += ` C ${xm} ${y(vals[i - 1])}, ${xm} ${y(v)}, ${x(i)} ${y(v)}`; } });
  return <svg viewBox={`0 0 ${w} ${h}`} width="100%" aria-hidden="true" style={{ display: "block", overflow: "visible" }}>{area && <path d={`${d} L ${x(vals.length - 1)} ${h} L ${x(0)} ${h} Z`} fill="rgba(212,175,55,0.08)" />}<path d={d} fill="none" stroke={C.gold} strokeWidth={sw} strokeLinecap="round" /><circle cx={x(vals.length - 1)} cy={y(vals[vals.length - 1])} r={sw + 2} fill={C.bg} stroke={C.gold} strokeWidth={sw} /></svg>; };

/* ── 기간별 체성분 변화 ── */
const PERIODS = [[7, "1주"], [30, "1개월"], [90, "3개월"], [9999, "전체"]];
const BM = [["weight", "체중", "kg", -1], ["fatPct", "체지방률", "%", -1], ["muscle", "골격근", "kg", 1]];
function useChange(S) {
  const [days, setDays] = useState(30); const last = new Date(S.body[S.body.length - 1].date + "T12:00:00").getTime();
  const rows = S.body.filter((b) => (last - new Date(b.date + "T12:00:00").getTime()) / 864e5 <= days);
  const d = (k) => r1(rows[rows.length - 1][k] - rows[0][k]);
  const sum = rows.length < 2 ? "이 기간에는 측정이 한 번뿐이라 변화를 볼 수 없습니다" : d("fatPct") < 0 && d("muscle") >= -0.1 ? "근육은 지키고 지방만 줄고 있습니다" : d("fatPct") < 0 ? "지방이 줄었지만 근육도 조금 빠졌습니다" : "체지방률이 그대로이거나 올랐습니다";
  return { days, setDays, rows, d, sum, range: `${md(rows[0].date)} ~ ${md(rows[rows.length - 1].date)} · 측정 ${rows.length}회` };
}
const good = (v, dir) => v !== 0 && Math.sign(v) === dir;
function ChangeTiles({ Ch }) { return (
  <div style={{ display: "flex", gap: 8 }}>
    {BM.map(([k, l, u, dir]) => { const v = Ch.d(k); return (
      <div key={k} style={{ flex: 1, background: C.tile, borderRadius: 24, padding: "16px 12px 12px", textAlign: "center" }}>
        <div style={{ fontSize: 12, color: C.sub }}>{l}</div>
        <div style={{ fontSize: 22, fontWeight: 600, margin: "4px 0 8px", color: good(v, dir) ? C.gold : C.text, ...num }}>{v === 0 ? "같음" : sg(v)}<span style={{ fontSize: 11, color: C.muted, fontWeight: 400 }}>{v === 0 ? "" : u}</span></div>
        {Ch.rows.length > 1 && <Curve vals={Ch.rows.map((b) => b[k])} h={32} w={100} sw={2} />}
      </div>); })}
  </div>); }
function ChangeCard({ S }) { const Ch = useChange(S); return (<>
  <Seg small items={PERIODS} v={Ch.days} set={Ch.setDays} />
  <div style={{ marginTop: 12 }}><ChangeTiles Ch={Ch} /></div>
  <div style={{ fontSize: 12, color: C.muted, textAlign: "center", marginTop: 12, ...num }}>{Ch.range}</div>
  <div style={{ fontSize: 13, color: C.sub, textAlign: "center", marginTop: 4 }}>{Ch.sum}</div></>); }
function ChangeHero({ S }) { const Ch = useChange(S); const [k, setK] = useState("fatPct"); const [, l, u, dir] = BM.find((b) => b[0] === k), v = Ch.d(k); return (<>
  <Seg items={BM.map((b) => [b[0], b[1]])} v={k} set={setK} />
  <div style={{ textAlign: "center", margin: "24px 0 4px" }}>
    <div style={{ fontSize: 12, color: C.muted }}>{PERIODS.find((p) => p[0] === Ch.days)[1]} 동안 {l} 변화</div>
    <div style={{ fontSize: 72, fontWeight: 400, letterSpacing: "-0.04em", lineHeight: 1.05, color: good(v, dir) ? C.gold : C.text, ...num }}>{v === 0 ? "0" : sg(v)}<span style={{ fontSize: 20, color: C.muted, letterSpacing: 0 }}> {u}</span></div>
    <div style={{ fontSize: 13, color: C.sub, marginTop: 8, ...num }}>{Ch.rows[0][k]}{u} 에서 {Ch.rows[Ch.rows.length - 1][k]}{u} 로</div>
  </div>
  {Ch.rows.length > 1 && <div style={{ margin: "16px 0" }}><Curve vals={Ch.rows.map((b) => b[k])} h={120} area /></div>}
  <Seg small items={PERIODS} v={Ch.days} set={Ch.setDays} />
  <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap", marginTop: 16 }}>
    {BM.filter((b) => b[0] !== k).map(([kk, ll, uu, dd]) => <button key={kk} onClick={() => setK(kk)} style={{ ...pill, height: 36, fontSize: 13, background: C.tile, ...num }}>{ll} <b style={{ color: good(Ch.d(kk), dd) ? C.gold : C.text }}>{Ch.d(kk) === 0 ? "같음" : sg(Ch.d(kk)) + uu}</b></button>)}
  </div>
  <div style={{ fontSize: 12, color: C.muted, textAlign: "center", marginTop: 12, ...num }}>{Ch.range}</div>
  <div style={{ fontSize: 13, color: C.sub, textAlign: "center", marginTop: 4 }}>{Ch.sum}</div></>); }

/* ── 주간 성적표 ── */
const Stamp = ({ L, size = 72, dim }) => <span style={{ width: size, height: size, borderRadius: size / 2, border: `${Math.max(2, size / 28)}px solid ${dim ? C.fill : C.gold}`, boxShadow: dim ? "none" : `inset 0 0 0 ${size / 18}px ${C.bg}, inset 0 0 0 ${size / 18 + 1.5}px rgba(212,175,55,0.5)`, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: size * 0.46, fontWeight: 700, color: dim ? C.muted : C.gold, transform: dim ? "none" : "rotate(-8deg)", flexShrink: 0, boxSizing: "border-box" }}>{L}</span>;
function WeekDots({ S, wk, setWk }) { return (
  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
    <button aria-label="이전 주" onClick={() => setWk(Math.min(7, wk + 1))} style={{ ...pill, width: 40, height: 40, padding: 0, justifyContent: "center", color: C.sub, opacity: wk === 7 ? 0.3 : 1 }}><Icon d={I.left} /></button>
    <div style={{ flex: 1, textAlign: "center" }}>
      <div style={{ fontSize: 14, fontWeight: 600, ...num }}>{wk === 0 ? "이번 주" : wk === 1 ? "지난주" : `${wk}주 전`} <span style={{ color: C.muted, fontWeight: 400, fontSize: 12 }}>{S.weeks[wk].range}</span></div>
      <div style={{ display: "flex", gap: 6, justifyContent: "center", marginTop: 8 }}>{[7, 6, 5, 4, 3, 2, 1, 0].map((w) => <button key={w} aria-label={`${w}주 전`} onClick={() => setWk(w)} style={{ width: 18, height: 18, borderRadius: 9, padding: 0, cursor: "pointer", border: wk === w ? `2px solid ${C.text}` : "2px solid transparent", background: w === 0 ? C.chip : ["S", "A"].includes(S.weeks[w].L) ? C.gold : S.weeks[w].L === "B" ? C.sub : C.fill, boxSizing: "border-box" }} />)}</div>
    </div>
    <button aria-label="다음 주" onClick={() => setWk(Math.max(0, wk - 1))} style={{ ...pill, width: 40, height: 40, padding: 0, justifyContent: "center", color: C.sub, opacity: wk === 0 ? 0.3 : 1 }}><Icon d={I.right} /></button>
  </div>); }
const ROWS = [["단백질 목표", (d) => d.p >= PT, "pD"], ["섭취 목표", (d) => d.k <= KT * 1.1, "kD"], ["운동 실행", (d) => d.ex > 0, "eD"]];
function Matrix({ S, wk }) { const W = S.weeks[wk], P = S.weeks[Math.min(7, wk + 1)]; return (
  <div style={{ ...tile, padding: "16px 20px" }}>
    <div style={{ display: "flex", paddingLeft: 76, marginBottom: 4 }}>{DOW.map((d) => <span key={d} style={{ flex: 1, textAlign: "center", fontSize: 11, color: C.muted }}>{d}</span>)}<span style={{ width: 84 }} /></div>
    {ROWS.map(([l, ok, key]) => (
      <div key={l} style={{ display: "flex", alignItems: "center", minHeight: 44 }}>
        <span style={{ width: 76, fontSize: 13, color: C.sub }}>{l}</span>
        {W.days.map((d, i) => <span key={i} style={{ flex: 1, display: "flex", justifyContent: "center" }}><span style={{ width: 18, height: 18, borderRadius: 9, boxSizing: "border-box", background: d && ok(d) ? C.gold : "transparent", border: d ? (ok(d) ? "none" : `2px solid ${C.fill}`) : `2px dashed ${C.chip}` }} /></span>)}
        <span style={{ width: 84, textAlign: "right", fontSize: 13, whiteSpace: "nowrap", ...num }}><b>{W[key]}</b><span style={{ color: C.muted }}>/{W.cnt}</span><span style={{ fontSize: 11, color: C.muted }}> · 전주 {P[key]}</span></span>
      </div>))}
    <div style={{ fontSize: 11, color: C.muted, marginTop: 8 }}>금색 = 달성 · 빈 원 = 미달 · 점선 = 아직 안 온 날</div>
  </div>); }
function Averages({ S, wk }) { const W = S.weeks[wk], P = S.weeks[Math.min(7, wk + 1)]; return (
  <div style={{ display: "flex", gap: 8 }}>
    {[["단백질", W.p, P.p, "g", 1], ["칼로리", W.k, P.k, "kcal", -1], ["운동 소모", W.ex, P.ex, "kcal", 1]].map(([l, v, pv, u, dir]) => <div key={l} style={{ flex: 1, background: C.tile, borderRadius: 24, padding: 16 }}>
      <div style={{ fontSize: 12, color: C.sub }}>{l}</div>
      <div style={{ fontSize: 20, fontWeight: 600, marginTop: 4, ...num }}>{fmt(v)}<span style={{ fontSize: 11, color: C.muted, fontWeight: 400 }}> {u}</span></div>
      <div style={{ fontSize: 11, marginTop: 4, color: good(v - pv, dir) ? C.gold : C.muted, ...num }}>전주보다 {v === pv ? "같음" : sg(v - pv, 0)}</div>
    </div>)}
  </div>); }
const coach = (W) => (W.pD < W.cnt - 1 ? `단백질 목표를 ${W.cnt}일 중 ${W.pD}일 채웠습니다. 남은 날은 끼니마다 단백질 한 가지를 먼저 고르세요.` : W.eD < 3 ? `운동이 ${W.eD}회입니다. 주 4회면 운동 점수가 만점입니다.` : "지금 흐름이면 좋은 등급이 나옵니다. 주말 섭취만 지키세요.");
function Report({ S, wk, setWk, noHead }) { const W = S.weeks[wk], P = S.weeks[Math.min(7, wk + 1)], live = wk === 0; return (<>
  <WeekDots S={S} wk={wk} setWk={setWk} />
  {!noHead && <div style={{ ...tile, marginTop: 16, display: "flex", alignItems: "center", gap: 16 }}>
    <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 12 }}><Stamp L={P.L} size={56} /><span><span style={{ fontSize: 12, color: C.sub, display: "block" }}>{live ? "지난주 확정" : "그 전 주"}</span><span style={{ fontSize: 13, ...num }}>{P.score}점</span></span></div>
    <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 12 }}>{live ? <Stamp L="?" size={56} dim /> : <Stamp L={W.L} size={56} />}<span><span style={{ fontSize: 12, color: C.sub, display: "block" }}>{live ? "이번 주" : "이 주 등급"}</span><span style={{ fontSize: 13, ...num }}>{live ? "월요일 공개" : `${W.score}점`}</span></span></div>
  </div>}
  {live && <div style={{ ...tile, marginTop: 12, padding: 16 }}>
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: C.sub }}><span style={{ color: C.gold, fontWeight: 600 }}>중간 점검</span><span style={num}>진행 중 {W.cnt}/7일</span></div>
    <div style={{ height: 8, borderRadius: 4, background: C.chip, margin: "12px 0", overflow: "hidden" }}><div style={{ width: `${(W.cnt / 7) * 100}%`, height: "100%", borderRadius: 4, background: C.text }} /></div>
    <div style={{ fontSize: 14, lineHeight: 1.6 }}>{coach(W)}</div>
  </div>}
  <H right={live ? "이번 주 · 전주 비교" : "이 주 · 전주 비교"}>핵심 지표 달성률</H><Matrix S={S} wk={wk} />
  <H right="하루 평균">주간 평균</H><Averages S={S} wk={wk} /></>); }

/* ── 나의 인사이트 ── */
const SPAN = [[14, "2주"], [30, "1개월"], [90, "3개월"], [180, "6개월"]];
const STORY = {
  비교: [["잘 지킨 주", "단백질을 5일 넘게 채운 주에는 체지방률이 평균 0.3% 내려갔습니다."], ["못 지킨 주", "3일 이하로 채운 주에는 거의 변화가 없었습니다."], ["차이", "두 주의 섭취 칼로리는 비슷했습니다. 차이는 단백질이었습니다."], "단백질 목표를 채운 날 수가 체지방 변화를 가장 잘 설명합니다."],
  음식: [["자주 먹은 것", "닭가슴살 · 그릭요거트 · 현미밥이 전체 끼니의 절반입니다."], ["넘친 날", "야간에 먹은 날은 하루 섭취가 평균 480 kcal 많았습니다."], ["지방", "지방이 목표를 넘은 날의 대부분은 저녁 한 끼 때문이었습니다."], "저녁 메뉴를 미리 정한 날은 섭취 목표를 지켰습니다."],
  운동: [["빈도", "근력 운동을 주 4회 한 주가 가장 많았습니다."], ["쉰 날", "목요일과 일요일에 가장 자주 쉬었습니다."], ["다음 날", "운동한 다음 날 아침 체중은 평균 0.2 kg 낮았습니다."], "주 4회 흐름이 끊긴 주에 등급도 한 단계 내려갔습니다."],
  공식: [["섭취", "하루 평균 1,520 kcal을 먹었습니다."], ["운동 반영", "운동 소모의 절반인 평균 130 kcal을 뺍니다."], ["남는 것", "순칼로리는 평균 1,390 kcal로 목표 1,470보다 낮습니다."], "지금 계산식대로면 한 달에 지방 약 0.8 kg이 줄어드는 속도입니다."],
};
function Insights() { const [span, setSpan] = useState(30); const [cat, setCat] = useState("비교"); const [done, setDone] = useState([]); const st = STORY[cat], few = span > 30; return (<>
  <div style={{ fontSize: 12, color: C.sub, margin: "0 4px 8px", display: "flex", justifyContent: "space-between" }}><span>분석 기간</span><span style={num}>기록 {Math.min(span, 35)}일치 사용</span></div>
  <Seg small items={SPAN} v={span} set={setSpan} />
  {few && <div style={{ ...tile, marginTop: 12, padding: 16, fontSize: 13, color: C.sub, border: `1px dashed ${C.fill}`, background: "transparent" }}>이 기간을 다 채울 만큼 기록이 아직 없습니다. 있는 35일치로 분석합니다.</div>}
  <H right="시연용 예시 문장">패턴 분석</H>
  <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>{Object.keys(STORY).map((c) => <button key={c} onClick={() => setCat(c)} style={{ ...pill, flex: 1, justifyContent: "center", padding: 0, height: 40, fontSize: 13, background: cat === c ? C.text : C.chip, color: cat === c ? C.bg : C.sub, fontWeight: cat === c ? 600 : 400 }}>{c}</button>)}</div>
  <div style={tile}>
    {st.slice(0, 3).map(([t, s], i) => <div key={t} style={{ display: "flex", gap: 12, paddingBottom: 16 }}>
      <span style={{ width: 28, height: 28, borderRadius: 14, background: C.chip, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 600, flexShrink: 0, ...num }}>{i + 1}</span>
      <span><span style={{ fontSize: 13, fontWeight: 600, display: "block" }}>{t}</span><span style={{ fontSize: 13, color: C.sub, lineHeight: 1.6 }}>{s}</span></span>
    </div>)}
    <div style={{ borderRadius: 20, background: "rgba(212,175,55,0.1)", padding: 16, fontSize: 14, lineHeight: 1.6 }}><span style={{ color: C.gold, fontWeight: 600 }}>결론 </span>{st[3]}</div>
  </div>
  <H right="잘된 날의 공통점">황금 패턴</H>
  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{[["아침 단백질 30g 이상", "9일"], ["저녁 7시 전 식사", "7일"], ["근력 운동 한 날", "12일"], ["야간 간식 없음", "14일"]].map(([l, n]) => <span key={l} style={{ ...pill, cursor: "default", background: C.tile, fontSize: 13 }}><span style={{ width: 8, height: 8, borderRadius: 4, background: C.gold }} />{l}<span style={{ color: C.muted, ...num }}>{n}</span></span>)}</div>
  <H right="평소와 크게 달랐던 날">최근 이상치</H>
  <div style={{ ...tile, padding: "4px 20px" }}>{[["11.29", "섭취 2,140 kcal", "평소보다 +620"], ["11.24", "단백질 71 g", "평소보다 −49"]].map(([d, a, b], i) => <div key={d} style={{ display: "flex", alignItems: "center", minHeight: 52, borderTop: i ? `1px solid ${C.line}` : "none", ...num }}><span style={{ width: 52, fontSize: 12, color: C.muted }}>{d}</span><span style={{ flex: 1, fontSize: 14 }}>{a}</span><span style={{ fontSize: 12, color: C.sub }}>{b}</span></div>)}</div>
  <H right="함께 움직인 것">상관관계</H>
  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>{[["단백질 섭취", "체지방률", 0.62, "많이 먹을수록 내려감"], ["야간 섭취", "다음 날 체중", 0.48, "먹은 다음 날 올라감"], ["운동 시간", "골격근", 0.31, "약하게 함께 오름"]].map(([a, b, r, t]) => <div key={a} style={{ ...tile, padding: 16, display: "flex", alignItems: "center", gap: 16 }}>
    <Ring p={r} size={52} sw={6} gold={r > 0.5}><span style={{ fontSize: 12, fontWeight: 600 }}>{r.toFixed(2).slice(1)}</span></Ring>
    <span style={{ flex: 1 }}><span style={{ fontSize: 14, display: "block" }}>{a} <span style={{ color: C.muted }}>과</span> {b}</span><span style={{ fontSize: 12, color: C.sub }}>{t}</span></span></div>)}</div>
  <H right="누르면 완료 표시">이번 주 우선순위 액션</H>
  <div style={{ ...tile, padding: "4px 20px" }}>{["토요일 저녁 메뉴를 금요일에 정하기", "쉬는 날 지방 60 g 넘기지 않기", "아침마다 공복에 체성분 재기"].map((a, i) => { const on = done.includes(i); return <div key={a} onClick={() => setDone(on ? done.filter((x) => x !== i) : [...done, i])} style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 56, borderTop: i ? `1px solid ${C.line}` : "none", cursor: "pointer" }}>
    <span style={{ width: 28, height: 28, borderRadius: 14, boxSizing: "border-box", border: on ? "none" : `2px solid ${C.fill}`, background: on ? C.gold : "transparent", color: C.bg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{on && <Icon d={I.check} size={18} sw={2.5} />}</span>
    <span style={{ fontSize: 14, color: on ? C.muted : C.text, textDecoration: on ? "line-through" : "none" }}>{a}</span></div>; })}</div></>); }

/* ── 커뮤니티 ── */
function Community({ S, say }) { const [join, setJoin] = useState(true); const W = S.weeks[0]; const me = W.pD; const board = [["회원 가", 6], ["회원 나", 5], ["나", me], ["회원 다", 3], ["회원 라", 2]].sort((a, b) => b[1] - a[1]); return (<>
  <div style={tile}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><span style={{ fontSize: 16, fontWeight: 600 }}>이번 주 단백질 챌린지</span>
      <button onClick={() => { setJoin(!join); say(join ? "참여를 멈췄습니다" : "참여합니다"); }} style={{ ...pill, height: 36, fontSize: 13, fontWeight: 600, background: join ? C.gold : C.chip, color: join ? C.bg : C.text }}>{join ? "참여 중" : "참여하기"}</button></div>
    <div style={{ fontSize: 12, color: C.sub, marginTop: 4 }}>목표를 채운 날 수로 겨룹니다 · 리더보드는 시연용 가짜 회원</div>
    <div style={{ marginTop: 12 }}>{board.map(([n, v], i) => <div key={n} style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 44, ...num }}>
      <span style={{ width: 28, height: 28, borderRadius: 14, background: i === 0 ? C.gold : C.chip, color: i === 0 ? C.bg : C.sub, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 600 }}>{i + 1}</span>
      <span style={{ width: 56, fontSize: 14, fontWeight: n === "나" ? 600 : 400, color: n === "나" ? C.gold : C.text }}>{n}</span>
      <span style={{ flex: 1, height: 12, borderRadius: 6, background: C.chip, overflow: "hidden" }}><span style={{ display: "block", width: `${(v / 7) * 100}%`, height: "100%", borderRadius: 6, background: n === "나" ? C.gold : C.fill }} /></span>
      <span style={{ width: 32, textAlign: "right", fontSize: 13 }}>{v}일</span></div>)}</div>
  </div>
  <div style={{ ...tile, marginTop: 12, display: "flex", alignItems: "center", gap: 16 }}>
    <Ring p={W.eD / 4} size={72} sw={8} gold={W.eD >= 4}><span style={{ fontSize: 18, fontWeight: 600 }}>{W.eD}</span><span style={{ fontSize: 10, color: C.muted }}>/ 4회</span></Ring>
    <span><span style={{ fontSize: 16, fontWeight: 600, display: "block" }}>운동 습관 챌린지</span><span style={{ fontSize: 13, color: C.sub }}>{W.eD >= 4 ? "이번 주 목표를 채웠습니다" : `이번 주 ${4 - W.eD}회 더 하면 달성`}</span></span>
  </div>
  <H right="표준 참고 데이터와 비교">나의 위치</H>
  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>{[["체지방률", S.body[S.body.length - 1].fatPct, 18, "%", 10, 30], ["일평균 단백질", W.p, 90, "g", 40, 160]].map(([l, v, std, u, lo, hi]) => { const pos = (x) => Math.max(4, Math.min(96, ((x - lo) / (hi - lo)) * 100)); return (
    <div key={l} style={tile}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", ...num }}><span style={{ fontSize: 13, color: C.sub }}>{l}</span><span><b style={{ fontSize: 20 }}>{v}</b><span style={{ fontSize: 12, color: C.muted }}>{u} · 표준 {std}{u}</span></span></div>
      <div style={{ position: "relative", height: 16, borderRadius: 8, background: C.chip, marginTop: 16 }}>
        <span style={{ position: "absolute", top: -4, left: `${pos(std)}%`, width: 3, height: 24, marginLeft: -1.5, borderRadius: 2, background: C.sub }} />
        <span style={{ position: "absolute", top: -2, left: `${pos(v)}%`, width: 20, height: 20, marginLeft: -10, borderRadius: 10, background: C.gold, border: `3px solid ${C.tile}`, boxSizing: "border-box" }} />
      </div>
      <div style={{ fontSize: 11, color: C.muted, marginTop: 12 }}>금색 점 = 나 · 세로 선 = 표준</div>
    </div>); })}</div>
  <H right="시연용 가짜 순위">인기 운동 TOP 5</H>
  <div style={{ ...tile, padding: "4px 20px" }}>{["근력 운동", "걷기", "실내 자전거", "달리기", "수영"].map((n, i) => <div key={n} style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 48, borderTop: i ? `1px solid ${C.line}` : "none" }}><span style={{ width: 24, fontSize: 14, fontWeight: 600, color: i === 0 ? C.gold : C.muted, ...num }}>{i + 1}</span><span style={{ flex: 1, fontSize: 14 }}>{n}</span><span style={{ width: 96, height: 8, borderRadius: 4, background: C.chip, overflow: "hidden" }}><span style={{ display: "block", width: `${100 - i * 17}%`, height: "100%", borderRadius: 4, background: C.fill }} /></span></div>)}</div>
  <div style={{ fontSize: 11, color: C.muted, textAlign: "center", marginTop: 16, lineHeight: 1.6 }}>커뮤니티 숫자는 예시와 표준 참고 데이터입니다. 다른 사람의 기록은 보이지 않습니다.</div></>); }

/* ── 화면 틀 ── */
const TABS3 = [["r", "주간 성적표"], ["i", "나의 인사이트"], ["c", "커뮤니티"]];
function Tabs({ S, say, wk, setWk, noHead, init = "r", extra }) { const [t, setT] = useState(init); const items = extra ? [...TABS3, extra.tab] : TABS3; return (<>
  <div style={{ margin: "32px 0 20px" }}><Seg items={items} v={t} set={setT} /></div>
  {t === "r" && <Report S={S} wk={wk} setWk={setWk} noHead={noHead} />}{t === "i" && <Insights />}{t === "c" && <Community S={S} say={say} />}{extra && t === extra.tab[0] && extra.body}</>); }
function useS() { const [S] = useState(build); const [wk, setWk] = useState(0); const [toast, say] = useToast(); return { S, wk, setWk, toast, say, D: data() }; }

/* 통계 1 — 성적 도장: 지난주 등급이 큰 금색 도장으로 찍혀 있다 */
export function Stats1() { const { S, wk, setWk, toast, say, D } = useS(); const P = S.weeks[1], W = S.weeks[0]; return (
  <Shell tab={4} title="통계" D={D}>
    <div style={{ textAlign: "center", padding: "8px 0 0", ...rise(0) }}>
      <div style={{ position: "relative", width: 208, height: 208, margin: "0 auto" }}>
        <svg width="208" height="208" aria-hidden="true" style={{ position: "absolute", inset: 0, transform: "rotate(-90deg)" }}>{P.days.map((d, i) => { const r = 98, len = 2 * Math.PI * r, seg = len / 7; const ok = d && d.p >= PT && d.k <= KT * 1.1; return <circle key={i} cx="104" cy="104" r={r} fill="none" stroke={ok ? C.gold : C.chip} strokeWidth="6" strokeLinecap="round" strokeDasharray={`${seg - 14} ${len - seg + 14}`} strokeDashoffset={-(i * seg + 7)} />; })}</svg>
        <span style={{ position: "absolute", inset: 28, display: "flex", alignItems: "center", justifyContent: "center" }}><Stamp L={P.L} size={152} /></span>
      </div>
      <div style={{ fontSize: 15, fontWeight: 600, marginTop: 16 }}>지난주 성적 <span style={{ color: C.gold, ...num }}>{P.score}점</span></div>
      <div style={{ fontSize: 12, color: C.muted, marginTop: 4 }}>바깥 조각 7개 = 월~일, 금색은 단백질과 섭취를 둘 다 지킨 날</div>
      <div style={{ display: "flex", gap: 8, justifyContent: "center", marginTop: 16 }}>
        <span style={{ ...pill, height: 36, fontSize: 13, cursor: "default", background: C.tile, ...num }}>이번 주 {W.cnt}/7일 진행</span>
        <span style={{ ...pill, height: 36, fontSize: 13, cursor: "default", background: C.tile, color: C.sub }}>등급은 월요일 0시 공개</span>
      </div>
    </div>
    <H>기간별 체성분 변화</H><div style={rise(1)}><ChangeCard S={S} /></div>
    <Tabs S={S} say={say} wk={wk} setWk={setWk} /><Toast t={toast} />
  </Shell>); }
/* 통계 2 — 변화 숫자: 기간 동안 몸이 얼마나 바뀌었는지 큰 숫자 하나 */
export function Stats2() { const { S, wk, setWk, toast, say, D } = useS(); return (
  <Shell tab={4} title="통계" D={D}>
    <div style={rise(0)}><ChangeHero S={S} /></div>
    <Tabs S={S} say={say} wk={wk} setWk={setWk} /><Toast t={toast} />
  </Shell>); }
/* 통계 3 — 넘기는 카드: 오늘 알아야 할 것 네 장을 옆으로 넘긴다. 아래는 접었다 펴는 줄 */
export function Stats3() { const { S, wk, setWk, toast, say, D } = useS(); const [open, setOpen] = useState("r"); const [pg, setPg] = useState(0); const P = S.weeks[1], W = S.weeks[0]; const last = S.body[S.body.length - 1], first = S.body.find((b) => (new Date(last.date) - new Date(b.date)) / 864e5 <= 30), dF = r1(last.fatPct - first.fatPct);
  const card = { flex: "0 0 78%", scrollSnapAlign: "center", background: C.tile, borderRadius: 32, padding: 24, minHeight: 248, boxSizing: "border-box", display: "flex", flexDirection: "column" };
  const cap = { fontSize: 12, color: C.sub }, foot = { fontSize: 13, color: C.sub, marginTop: "auto", paddingTop: 16, lineHeight: 1.5 };
  const go = (k) => { setOpen(k); setTimeout(() => document.getElementById("st3-" + k)?.scrollIntoView({ behavior: "smooth", block: "start" }), 50); };
  const more = (k) => <button onClick={() => go(k)} style={{ ...pill, height: 36, fontSize: 13, marginTop: 12, alignSelf: "flex-start" }}>자세히<Icon d={I.right} size={16} /></button>;
  const secs = [["r", "주간 성적표", `지난주 ${P.L} · 이번 주 ${W.cnt}/7일`, <Report S={S} wk={wk} setWk={setWk} />], ["b", "기간별 체성분 변화", `체지방률 ${sg(dF)}%`, <ChangeCard S={S} />], ["i", "나의 인사이트", "패턴 · 이상치 · 상관관계 · 할 일", <Insights />], ["c", "커뮤니티", "챌린지 · 나의 위치 · 인기 운동", <Community S={S} say={say} />]];
  return (
  <Shell tab={4} title="통계" D={D}>
    <div onScroll={(e) => setPg(Math.round(e.currentTarget.scrollLeft / (e.currentTarget.clientWidth * 0.78 + 12)))} style={{ display: "flex", gap: 12, overflowX: "auto", scrollSnapType: "x mandatory", margin: "0 -20px", padding: "0 20px", scrollbarWidth: "none", ...rise(0) }}>
      <div style={card}><span style={cap}>지난주 성적</span><div style={{ display: "flex", alignItems: "center", gap: 16, marginTop: 16 }}><Stamp L={P.L} size={96} /><span style={{ fontSize: 40, fontWeight: 400, letterSpacing: "-0.03em", ...num }}>{P.score}<span style={{ fontSize: 14, color: C.muted }}> 점</span></span></div><div style={foot}>이번 주는 {W.cnt}/7일 진행 중. 등급은 월요일 0시에 공개됩니다.</div>{more("r")}</div>
      <div style={card}><span style={cap}>한 달 동안 체지방률</span><div style={{ fontSize: 56, fontWeight: 400, letterSpacing: "-0.04em", lineHeight: 1.1, marginTop: 12, color: dF < 0 ? C.gold : C.text, ...num }}>{sg(dF)}<span style={{ fontSize: 16, color: C.muted }}> %</span></div><div style={{ marginTop: 12 }}><Curve vals={S.body.map((b) => b.fatPct)} h={48} w={240} /></div><div style={foot}>근육은 지키고 지방만 줄고 있습니다.</div>{more("b")}</div>
      <div style={card}><span style={cap}>황금 패턴</span><div style={{ fontSize: 24, fontWeight: 600, lineHeight: 1.35, marginTop: 16 }}>아침 단백질 <span style={{ color: C.gold }}>30g</span>을 채운 날은 하루 목표도 지켰습니다</div><div style={foot}>최근 한 달 중 9일 · 시연용 예시 문장</div>{more("i")}</div>
      <div style={card}><span style={cap}>이번 주 할 일 1순위</span><div style={{ fontSize: 24, fontWeight: 600, lineHeight: 1.35, marginTop: 16 }}>토요일 저녁 메뉴를 금요일에 정하기</div><div style={foot}>우선순위 액션 3개 중 첫 번째</div>{more("i")}</div>
    </div>
    <div style={{ display: "flex", gap: 6, justifyContent: "center", marginTop: 16 }}>{[0, 1, 2, 3].map((i) => <span key={i} style={{ width: pg === i ? 20 : 6, height: 6, borderRadius: 3, background: pg === i ? C.text : C.fill, transition: "width 200ms" }} />)}</div>
    <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 32 }}>
      {secs.map(([k, t, s, body]) => <div key={k} id={"st3-" + k} style={{ scrollMarginTop: 120 }}>
        <button onClick={() => setOpen(open === k ? "" : k)} style={{ ...tile, width: "100%", border: "none", color: C.text, fontFamily: "inherit", cursor: "pointer", display: "flex", alignItems: "center", textAlign: "left", borderRadius: 28, boxSizing: "border-box" }}>
          <span style={{ flex: 1 }}><span style={{ fontSize: 16, fontWeight: 600, display: "block" }}>{t}</span><span style={{ fontSize: 12, color: C.sub, ...num }}>{s}</span></span>
          <span style={{ color: C.muted, display: "flex", transform: open === k ? "rotate(180deg)" : "none", transition: "transform 200ms" }}><Icon d={I.chevron} /></span></button>
        {open === k && <div style={{ padding: "16px 0 8px" }}>{body}</div>}
      </div>)}
    </div><Toast t={toast} />
  </Shell>); }
/* 통계 4 — 8주 링: 최근 8주가 링 여덟 개로. 링을 누르면 그 주 성적표 */
export function Stats4() { const { S, wk, setWk, toast, say, D } = useS(); const W = S.weeks[wk]; return (
  <Shell tab={4} title="통계" D={D}>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "20px 8px", ...rise(0) }}>
      {[7, 6, 5, 4, 3, 2, 1, 0].map((w) => { const x = S.weeks[w], live = w === 0, sel = wk === w; return (
        <button key={w} onClick={() => setWk(w)} style={{ border: "none", background: sel ? C.tile : "none", borderRadius: 24, padding: "12px 0", cursor: "pointer", fontFamily: "inherit", color: C.text, display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
          <Ring p={live ? x.cnt / 7 : x.score / 100} size={64} sw={7} gold={!live && x.score >= 80}><span style={{ fontSize: live ? 13 : 20, fontWeight: 600, color: !live && x.score >= 80 ? C.gold : C.text }}>{live ? `${x.cnt}/7` : x.L}</span></Ring>
          <span style={{ fontSize: 11, color: sel ? C.text : C.muted, ...num }}>{live ? "이번 주" : x.range.slice(0, 5) + "~"}</span>
        </button>); })}
    </div>
    <div style={{ textAlign: "center", marginTop: 20 }}>
      <div style={{ fontSize: 12, color: C.muted, ...num }}>{wk === 0 ? "이번 주" : wk === 1 ? "지난주" : `${wk}주 전`} · {W.range}</div>
      <div style={{ fontSize: 56, fontWeight: 400, letterSpacing: "-0.04em", lineHeight: 1.1, ...num }}>{wk === 0 ? `${W.cnt}` : W.score}<span style={{ fontSize: 16, color: C.muted, letterSpacing: 0 }}>{wk === 0 ? " / 7일 진행" : " 점"}</span></div>
      <div style={{ fontSize: 13, color: C.sub, marginTop: 4 }}>{wk === 0 ? "등급은 월요일 0시에 공개됩니다" : `등급 ${W.L} · 링은 그 주 점수만큼 찹니다`}</div>
    </div>
    <Tabs S={S} say={say} wk={wk} setWk={setWk} extra={{ tab: ["b", "체성분 변화"], body: <ChangeCard S={S} /> }} /><Toast t={toast} />
  </Shell>); }
