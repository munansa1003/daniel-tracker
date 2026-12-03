// 시연용 — 체성분 화면 컨셉 3개(홈 H 분위기). 입력·수정·목표·초안 확정까지 눌러 볼 수 있다. 저장하지 않는다.
import React, { useState } from "react";
import { buildSample } from "./mock/sample.js";
import { bodyMetrics } from "../src/bodyMetrics.js";
import { fmt, num, Icon, I } from "./homeData.jsx";
import { C, rise, tile, X, data, Shell, H } from "./DietEx.jsx";
import { pill, field, lab, Btn, Stepper, Sheet, Toast, useToast } from "./Live.jsx";

const MET = { weight: { l: "체중", u: "kg", lo: 55, hi: 100, zones: [[40, "정상"], [75, "과체중"], [100, "비만"]], good: -1 }, muscle: { l: "골격근", u: "kg", lo: 25, hi: 45, zones: [[30, "부족"], [55, "보통"], [100, "우수"]], good: 1 }, fatPct: { l: "체지방", u: "%", lo: 5, hi: 35, zones: [[45, "적정"], [70, "경계"], [100, "과다"]], good: -1 } };
const KEYS = ["weight", "muscle", "fatPct"];
const r1 = (v) => Math.round(v * 10) / 10, sg = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(r1(v));
const dnum = (d) => new Date(d + "T12:00:00").getTime() / 864e5;
const md = (d) => d.slice(5).replace("-", ".");
// 7일 평균: 그 측정일을 포함해 앞 7일 안의 측정값 평균
const avg7 = (log, k) => log.map((b) => { const w = log.filter((x) => dnum(x.date) <= dnum(b.date) && dnum(x.date) > dnum(b.date) - 7); return w.reduce((s, x) => s + x[k], 0) / w.length; });

function useBody() {
  const [log, setLog] = useState(() => buildSample().bodylog); // 오래된 → 최신
  const [goals, setGoals] = useState({ weight: 66, muscle: 31.5, fatPct: 16 });
  const latest = log[log.length - 1], prev = log[log.length - 2];
  return { log, setLog, goals, setGoals, latest, prev, M: bodyMetrics(latest, prev, { height: 170, age: 35 }) };
}
function Trend({ B, k, days, h = 150 }) {
  const all = B.log, a = avg7(all, k); const last = dnum(all[all.length - 1].date);
  const idx = all.map((_, i) => i).filter((i) => dnum(all[i].date) > last - days);
  if (idx.length < 2) return <div style={{ height: h, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, color: C.muted }}>이 기간에는 측정 기록이 부족합니다</div>;
  const W = 320, vals = idx.flatMap((i) => [all[i][k], a[i]]).concat(B.goals[k] != null && Math.abs(B.goals[k] - a[idx[idx.length - 1]]) < 1 ? [B.goals[k]] : []);
  const mn = Math.min(...vals) - 0.2, mx = Math.max(...vals) + 0.2, x0 = dnum(all[idx[0]].date);
  const x = (i) => ((dnum(all[i].date) - x0) / (last - x0)) * (W - 12) + 6, y = (v) => h - 20 - ((v - mn) / (mx - mn)) * (h - 36);
  let d = ""; idx.forEach((i, n) => { if (!n) d = `M ${x(i)} ${y(a[i])}`; else { const p = idx[n - 1], xm = (x(p) + x(i)) / 2; d += ` C ${xm} ${y(a[p])}, ${xm} ${y(a[i])}, ${x(i)} ${y(a[i])}`; } });
  const g = B.goals[k], showG = g >= mn && g <= mx, li = idx[idx.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${h}`} width="100%" style={{ display: "block", overflow: "visible" }} aria-hidden="true">
      {showG && <><line x1="0" x2={W} y1={y(g)} y2={y(g)} stroke={C.sub} strokeWidth="1" strokeDasharray="2 6" strokeLinecap="round" /><text x={W} y={y(g) - 6} fill={C.sub} fontSize="10" textAnchor="end">목표 {g}</text></>}
      <path d={`${d} L ${x(li)} ${h - 20} L ${x(idx[0])} ${h - 20} Z`} fill="rgba(212,175,55,0.08)" />
      {idx.map((i) => <circle key={i} cx={x(i)} cy={y(all[i][k])} r="2.5" fill={C.muted} />)}
      <path d={d} fill="none" stroke={C.gold} strokeWidth="3" strokeLinecap="round" />
      <circle cx={x(li)} cy={y(a[li])} r="6" fill={C.bg} stroke={C.gold} strokeWidth="3" />
      <text x="6" y={h - 4} fill={C.muted} fontSize="10">{md(all[idx[0]].date)}</text><text x={W - 6} y={h - 4} fill={C.muted} fontSize="10" textAnchor="end">{md(all[li].date)}</text>
    </svg>
  );
}
const Seg = ({ items, v, set, small }) => <div style={{ display: "flex", gap: 4, background: C.chip, borderRadius: 20, padding: 4 }}>{items.map(([k, l]) => <button key={k} onClick={() => set(k)} style={{ flex: 1, height: small ? 28 : 36, borderRadius: 18, border: "none", fontSize: small ? 12 : 13, fontWeight: 500, fontFamily: "inherit", cursor: "pointer", background: v === k ? C.text : "transparent", color: v === k ? C.bg : C.sub }}>{l}</button>)}</div>;
const RANGES = [[7, "1주"], [30, "1개월"], [90, "3개월"], [9999, "전체"]];
function TrendCard({ B, hero }) {
  const [k, setK] = useState("weight"); const [days, setDays] = useState(30);
  const a = avg7(B.log, k), n = a.length - 1, wk = B.log.findIndex((b) => dnum(b.date) > dnum(B.log[n].date) - 7.5), slope = a[n] - a[Math.max(0, wk - 1)];
  return (
    <div style={hero ? null : tile}>
      <Seg items={KEYS.map((x) => [x, MET[x].l])} v={k} set={setK} />
      {hero && <div style={{ textAlign: "center", margin: "24px 0 8px" }}>
        <div style={{ fontSize: 12, color: C.muted }}>7일 평균</div>
        <div style={{ fontSize: 64, fontWeight: 400, letterSpacing: "-0.04em", lineHeight: 1.05, ...num }}>{r1(a[n]).toFixed(1)}<span style={{ fontSize: 18, color: C.muted, letterSpacing: 0 }}> {MET[k].u}</span></div>
        <div style={{ display: "flex", justifyContent: "center", gap: 8, marginTop: 12 }}>
          <span style={{ ...pill, height: 36, fontSize: 13, cursor: "default", background: C.tile, ...num }}>오늘 측정 {B.latest[k]}{MET[k].u}</span>
          <span style={{ ...pill, height: 36, fontSize: 13, cursor: "default", background: r1(slope) !== 0 && Math.sign(slope) === MET[k].good ? C.gold : C.tile, color: r1(slope) !== 0 && Math.sign(slope) === MET[k].good ? C.bg : C.text, fontWeight: 600, ...num }}>{r1(slope) === 0 ? "지난주와 같음" : `지난주보다 ${sg(slope)}${MET[k].u}`}</span>
        </div>
      </div>}
      <div style={{ margin: hero ? "16px 0 12px" : "16px 0 12px" }}><Trend B={B} k={k} days={days} h={hero ? 170 : 130} /></div>
      <Seg small items={RANGES} v={days} set={setDays} />
      <div style={{ fontSize: 11, color: C.muted, marginTop: 12, textAlign: "center" }}><span style={{ color: C.gold }}>굵은 선</span> 7일 평균 · 작은 점 그날 측정값</div>
    </div>
  );
}
function GoalRow({ B, k }) {
  const m = MET[k], v = B.latest[k], g = B.goals[k], pos = (x) => Math.max(2, Math.min(98, ((x - m.lo) / (m.hi - m.lo)) * 100));
  const rem = r1(g - v), done = m.good < 0 ? v <= g : v >= g; let from = 0;
  return (
    <div style={{ padding: "12px 0" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span style={num}><span style={{ fontSize: 13, color: C.sub }}>{m.l} </span><span style={{ fontSize: 20, fontWeight: 600 }}>{v}</span><span style={{ fontSize: 12, color: C.muted }}>{m.u}</span></span>
        <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: C.sub }}>목표<Stepper v={g} set={(x) => B.setGoals({ ...B.goals, [k]: x })} step={0.5} min={m.lo} unit="" /></span>
      </div>
      <div style={{ position: "relative", height: 16, marginTop: 12 }}>
        <div style={{ display: "flex", gap: 3, height: 16 }}>{m.zones.map(([to, l], i) => { const w = to - from; from = to; return <span key={l} style={{ flex: w, borderRadius: 8, background: [C.fill, "#39352f", "#2c2925"][m.good > 0 ? 2 - i : i] }} />; })}</div>
        <span style={{ position: "absolute", top: -4, left: `${pos(g)}%`, width: 3, height: 24, marginLeft: -1.5, borderRadius: 2, background: C.text }} />
        <span style={{ position: "absolute", top: -2, left: `${pos(v)}%`, width: 20, height: 20, marginLeft: -10, borderRadius: 10, background: C.gold, border: `3px solid ${C.tile}`, boxSizing: "border-box" }} />
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: C.muted, marginTop: 8 }}><span>{m.zones.map((z) => z[1]).join(" · ")}</span><span style={{ color: done ? C.gold : C.sub, ...num }}>{done ? "달성" : `${sg(rem)}${m.u} 남음`}</span></div>
    </div>
  );
}
function BodyForm({ init, title, onSave, onDelete, onClose, time }) {
  const [f, setF] = useState(init); const ok = +f.weight > 0;
  return (
    <Sheet title={title} onClose={onClose}>
      {time && <div style={{ fontSize: 12, color: C.sub, marginBottom: 4 }}>측정 시각 {time}</div>}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        {[["weight", "체중 (kg)"], ["muscle", "골격근량 (kg)"], ["fatPct", "체지방률 (%)"], ["score", "인바디 점수"]].map(([k, l]) => <div key={k}><div style={lab}>{l}</div><input type="number" inputMode="decimal" value={f[k] ?? ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} placeholder="0" style={{ ...field, textAlign: "center", fontSize: 18 }} /></div>)}
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 24 }}>
        {onDelete && <Btn kind="danger" onClick={onDelete}>삭제</Btn>}<Btn onClick={onClose} style={{ flex: 1 }}>취소</Btn>
        <Btn kind="gold" onClick={() => ok && onSave({ weight: +f.weight, muscle: +f.muscle || 0, fatPct: +f.fatPct || 0, score: +f.score || 0 })} style={{ flex: 2, opacity: ok ? 1 : 0.4 }}>저장</Btn>
      </div>
    </Sheet>
  );
}
function Draft({ B, say, onDone }) {
  const [m, setM] = useState(""); const [sc, setSc] = useState("");
  return (
    <div style={{ ...tile, border: `1.5px solid ${C.gold}`, background: "transparent" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><span style={{ ...pill, height: 28, fontSize: 12, background: C.gold, color: C.bg, fontWeight: 600, cursor: "default" }}>자동 수신</span><span style={{ fontSize: 12, color: C.sub }}>오늘 06:12 측정을 골랐습니다</span></div>
      <div style={{ fontSize: 15, marginTop: 12, ...num }}>체중 <b>{B.latest.weight}</b>kg · 체지방률 <b>{B.latest.fatPct}</b>%</div>
      <div style={{ fontSize: 12, color: C.muted, marginTop: 4 }}>골격근과 점수를 적으면 확정됩니다</div>
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <input type="number" inputMode="decimal" value={m} onChange={(e) => setM(e.target.value)} placeholder="골격근량 (kg)" style={{ ...field, height: 44, fontSize: 14 }} />
        <input type="number" inputMode="numeric" value={sc} onChange={(e) => setSc(e.target.value)} placeholder="인바디 점수" style={{ ...field, height: 44, fontSize: 14 }} />
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <Btn onClick={() => { onDone(); say("초안을 버렸습니다"); }} style={{ flex: 1, height: 44, fontSize: 13, color: C.sub }}>버리기</Btn>
        <Btn kind="gold" onClick={() => { if (+m > 0) { B.setLog(B.log.map((b, i) => (i === B.log.length - 1 ? { ...b, muscle: +m, score: +sc || b.score } : b))); onDone(); say("확정했습니다"); } }} style={{ flex: 2, height: 44, fontSize: 14, opacity: +m > 0 ? 1 : 0.4 }}>확정</Btn>
      </div>
    </div>
  );
}
function Rest({ B, D, say }) {
  const [edit, setEdit] = useState(null); const [all, setAll] = useState(false); const [photo, setPhoto] = useState(false); const [ai, setAi] = useState(false);
  const rows = [...B.log].map((b, i) => ({ ...b, i })).reverse(), shown = all ? rows : rows.slice(0, 3);
  const span = Math.round(dnum(B.latest.date) - dnum(B.prev.date));
  return (
    <>
      <H right="− + 로 목표 바꾸기">목표</H>
      <div style={{ ...tile, padding: "8px 20px" }}>{["weight", "fatPct", "muscle"].map((k, i) => <div key={k} style={{ borderTop: i ? `1px solid ${C.line}` : "none" }}><GoalRow B={B} k={k} /></div>)}</div>
      <H right={ai ? "다시 분석" : ""}>AI 코칭</H>
      <div style={tile}>
        {ai ? <div style={{ fontSize: 14, lineHeight: 1.7, color: C.sub }}>(시연용 예시 문장) 지난 측정보다 체지방률이 조금 내려갔고 골격근은 그대로입니다. 단백질 섭취를 지금처럼 유지하세요.</div>
          : <Btn onClick={() => setAi(true)} style={{ width: "100%", color: C.gold }}>AI 체성분 분석</Btn>}
      </div>
      <H right={`${span}일 사이`}>측정 사이 요약</H>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        {[["평균 단백질", D.P, "g/일"], ["평균 섭취", fmt(D.intake), "kcal"], ["운동 빈도", "주 " + D.week.filter((w) => w.ex).length, "회"], ["일평균 소모", D.exKcal, "kcal"]].map(([l, v, u]) => <div key={l} style={{ ...tile, padding: 16 }}><div style={{ fontSize: 12, color: C.sub }}>{l}</div><div style={{ fontSize: 22, fontWeight: 600, marginTop: 4, ...num }}>{v}<span style={{ fontSize: 12, color: C.muted, fontWeight: 400 }}> {u}</span></div></div>)}
      </div>
      <div onClick={() => setPhoto(!photo)} style={{ ...tile, marginTop: 24, cursor: "pointer" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><span style={{ fontSize: 16, fontWeight: 600, display: "flex", alignItems: "center", gap: 8 }}><Icon d={X.cam} />진행 사진</span><span style={{ color: C.muted, display: "flex", transform: photo ? "rotate(180deg)" : "none" }}><Icon d={I.chevron} /></span></div>
        {photo && <div style={{ display: "flex", gap: 8, marginTop: 16 }}>{["11.03", "11.17", "12.01"].map((d) => <div key={d} style={{ flex: 1, aspectRatio: "3 / 4", borderRadius: 16, background: C.chip, display: "flex", alignItems: "flex-end", justifyContent: "center", paddingBottom: 8, fontSize: 11, color: C.muted, ...num }}>{d}</div>)}<div style={{ flex: 1, aspectRatio: "3 / 4", borderRadius: 16, border: `1.5px dashed ${C.fill}`, display: "flex", alignItems: "center", justifyContent: "center", color: C.sub }}><Icon d={X.plus} /></div></div>}
      </div>
      <H right="줄을 누르면 수정·삭제">기록 {B.log.length}건</H>
      <div style={{ ...tile, padding: "4px 20px" }}>
        {shown.map((b, n) => (
          <div key={b.date} onClick={() => setEdit(b.i)} style={{ display: "flex", alignItems: "center", minHeight: 52, borderTop: n ? `1px solid ${C.line}` : "none", cursor: "pointer", ...num }}>
            <span style={{ width: 52, fontSize: 12, color: C.muted }}>{md(b.date)}</span>
            <span style={{ flex: 1, fontSize: 14 }}>{b.weight}kg · {b.muscle}kg · {b.fatPct}%{n % 2 === 0 && <span style={{ fontSize: 10, color: C.gold, marginLeft: 6 }}>자동</span>}</span>
            <span style={{ fontSize: 13, color: C.sub }}>{b.score}점</span><span style={{ color: C.muted, marginLeft: 4, display: "flex" }}><Icon d={I.right} size={16} /></span>
          </div>
        ))}
        <button onClick={() => setAll(!all)} style={{ ...pill, width: "100%", justifyContent: "center", background: "none", color: C.sub, fontSize: 13, borderTop: `1px solid ${C.line}`, borderRadius: 0 }}>{all ? "접기" : `전체 보기 (${B.log.length}건)`}</button>
      </div>
      {edit != null && B.log[edit] && <BodyForm title={`${md(B.log[edit].date)} 기록 고치기`} time="06:12" init={B.log[edit]} onClose={() => setEdit(null)}
        onDelete={() => { B.setLog(B.log.filter((_, i) => i !== edit)); setEdit(null); say("지웠습니다"); }} onSave={(p) => { B.setLog(B.log.map((b, i) => (i === edit ? { ...b, ...p } : b))); setEdit(null); say("고쳤습니다"); }} />}
    </>
  );
}
function Frame({ hero }) {
  const B = useBody(); const D = data(); const [toast, say] = useToast(); const [add, setAdd] = useState(false); const [draft, setDraft] = useState(true); const [nudge, setNudge] = useState(true);
  return (
    <Shell tab={3} title="체성분" D={D}>
      {draft && <div style={{ marginBottom: 16, ...rise(0) }}><Draft B={B} say={say} onDone={() => setDraft(false)} /></div>}
      <div style={rise(1)}>{hero(B)}</div>
      <Btn kind="gold" onClick={() => setAdd(true)} style={{ width: "100%", marginTop: 20 }}><Icon d={X.plus} size={20} sw={2} />오늘 측정 적기</Btn>
      {nudge && B.M.dF !== 0 && <div style={{ ...tile, marginTop: 12, padding: 16, display: "flex", alignItems: "center", gap: 12 }}>
        <span style={{ flex: 1, fontSize: 13 }}><b style={{ color: C.gold }}>눈에 띄는 변화</b> <span style={{ color: C.sub, ...num }}>체지방률 {sg(B.M.dF)}%</span></span>
        <button onClick={() => say("AI 코칭이 열립니다")} style={{ ...pill, height: 36, fontSize: 13, background: C.gold, color: C.bg, fontWeight: 600 }}>코칭 받기</button>
        <button onClick={() => setNudge(false)} style={{ ...pill, height: 36, fontSize: 13, color: C.sub, padding: "0 12px" }}>닫기</button>
      </div>}
      <Rest B={B} D={D} say={say} />
      {add && <BodyForm title="오늘 측정 적기" init={{}} onClose={() => setAdd(false)} onSave={(p) => { B.setLog(B.log.map((b, i) => (i === B.log.length - 1 ? { ...b, ...p } : b))); setAdd(false); say("적었습니다"); }} />}
      <Toast t={toast} />
    </Shell>
  );
}
const Facts = ({ B }) => (
  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center", marginTop: 16 }}>
    {[["점수", B.latest.score + "점"], ["BMI", B.M.bmi], ["기초대사", fmt(B.M.bmr)], ["체지방량", B.M.fatMass + "kg"], ["제지방량", B.M.leanMass + "kg"], ["체중 조절", sg(B.M.weightAdj) + "kg"]].map(([l, v]) => <span key={l} style={{ ...pill, height: 36, fontSize: 12, cursor: "default", background: C.tile, color: C.sub, ...num }}>{l} <b style={{ color: C.text, fontWeight: 600 }}>{v}</b></span>)}
  </div>
);
/* 체성분 1 — 평균선: 7일 평균 큰 숫자와 굵은 금색 선이 주인공 */
export const Body1 = () => <Frame hero={(B) => <><TrendCard B={B} hero /><Facts B={B} /></>} />;
/* 체성분 2 — 링 셋: 목표까지 얼마나 왔는지 링 세 개가 주인공 */
export const Body2 = () => <Frame hero={(B) => { const first = B.log[0], r = 38, len = 2 * Math.PI * r; return (<>
  <div style={{ ...tile, padding: "24px 8px", display: "flex" }}>
    {KEYS.map((k) => { const m = MET[k], v = B.latest[k], g = B.goals[k], tot = g - first[k], p = tot === 0 ? 1 : Math.max(0.04, Math.min(1, (v - first[k]) / tot)), d = B.M[{ weight: "dW", muscle: "dM", fatPct: "dF" }[k]];
      return (<div key={k} style={{ flex: 1, textAlign: "center" }}>
        <div style={{ position: "relative", width: 96, height: 96, margin: "0 auto" }}>
          <svg width="96" height="96" viewBox="0 0 96 96" aria-hidden="true" style={{ transform: "rotate(-90deg)" }}><circle cx="48" cy="48" r={r} fill="none" stroke={C.chip} strokeWidth="9" /><circle cx="48" cy="48" r={r} fill="none" stroke={p >= 1 ? C.gold : C.text} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${len * p} ${len}`} /></svg>
          <span style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", ...num }}><span style={{ fontSize: 20, fontWeight: 600, lineHeight: 1 }}>{v}</span><span style={{ fontSize: 10, color: C.muted, marginTop: 2 }}>{m.u}</span></span>
        </div>
        <div style={{ fontSize: 13, marginTop: 12 }}>{m.l}</div>
        <div style={{ fontSize: 11, color: C.muted, marginTop: 4, ...num }}>목표 {g}<br />지난번 {d === 0 ? "같음" : sg(d)}</div>
      </div>); })}
  </div>
  <div style={{ fontSize: 11, color: C.muted, textAlign: "center", marginTop: 8 }}>링은 첫 기록에서 목표까지 온 만큼 찹니다</div>
  <Facts B={B} />
  <H>흐름</H><TrendCard B={B} /></>); }} />;
/* 체성분 3 — 측정표: 점수 다이얼과 표준 대비 막대가 주인공 */
export const Body3 = () => <Frame hero={(B) => { const W = 300, R = 124, cx = W / 2, cy = 140, sc = B.latest.score; const pt = (v, r = R) => { const a = Math.PI * (1 - v / 100); return [cx + r * Math.cos(a), cy - r * Math.sin(a)]; };
  const arc = (v0, v1) => { const [x0, y0] = pt(v0), [x1, y1] = pt(v1); return `M ${x0} ${y0} A ${R} ${R} 0 0 1 ${x1} ${y1}`; }; const [nx, ny] = pt(sc, R - 4), [bx, by] = pt(sc, 74);
  const std = { weight: B.M.stdWeight, muscle: B.M.stdMuscle, fatPct: B.M.stdFatPct }, dl = { weight: B.M.dW, muscle: B.M.dM, fatPct: B.M.dF };
  return (<>
    <div style={{ position: "relative", width: W, height: 156, margin: "0 auto" }}>
      <svg width={W} height={156} viewBox={`0 0 ${W} 156`} aria-hidden="true">
        <path d={arc(0, 100)} fill="none" stroke={C.chip} strokeWidth="10" strokeLinecap="round" /><path d={arc(0, sc)} fill="none" stroke={C.gold} strokeWidth="10" strokeLinecap="round" />
        <line x1={bx} y1={by} x2={nx} y2={ny} stroke={C.text} strokeWidth="2" strokeLinecap="round" />
      </svg>
      <div style={{ position: "absolute", left: 0, right: 0, top: 78, textAlign: "center" }}><span style={{ fontSize: 56, fontWeight: 400, letterSpacing: "-0.03em", lineHeight: 1, ...num }}>{sc}</span><span style={{ fontSize: 16, color: C.muted }}> 점</span></div>
    </div>
    <div style={{ textAlign: "center", fontSize: 13, color: C.sub, marginTop: 4, ...num }}>인바디 점수 · {md(B.latest.date)} 측정 · BMI {B.M.bmi} · 기초대사 {fmt(B.M.bmr)}</div>
    <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 24 }}>
      {KEYS.map((k) => { const m = MET[k], v = B.latest[k], w = Math.min(100, (v / (std[k] * 1.5)) * 100); return (
        <div key={k} style={{ position: "relative", height: 52, borderRadius: 26, background: C.tile, overflow: "hidden" }}>
          <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${w}%`, borderRadius: 26, background: C.fill }} />
          <span style={{ position: "absolute", left: `${100 / 1.5}%`, top: 8, bottom: 8, width: 2, borderRadius: 1, background: C.sub }} />
          <div style={{ position: "relative", height: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 20px", ...num }}>
            <span style={{ fontSize: 14, fontWeight: 500 }}>{m.l} <span style={{ fontSize: 17, fontWeight: 600 }}>{v}</span><span style={{ fontSize: 12, color: C.sub }}>{m.u}</span></span>
            <span style={{ fontSize: 12, color: dl[k] === 0 ? C.muted : Math.sign(dl[k]) === m.good ? C.gold : C.sub }}>{dl[k] === 0 ? "같음" : sg(dl[k])}</span>
          </div>
        </div>); })}
    </div>
    <div style={{ fontSize: 11, color: C.muted, textAlign: "center", marginTop: 8 }}>세로 선은 표준값 · 오른쪽 숫자는 지난 측정과의 차이</div>
    <div style={{ display: "flex", gap: 12, marginTop: 16 }}>
      {[["체지방량", B.M.fatMass, "kg"], ["제지방량", B.M.leanMass, "kg"], ["체중 조절", sg(B.M.weightAdj), "kg"]].map(([l, v, u]) => <div key={l} style={{ ...tile, flex: 1, padding: 16 }}><div style={{ fontSize: 12, color: C.sub }}>{l}</div><div style={{ fontSize: 20, fontWeight: 600, marginTop: 4, ...num }}>{v}<span style={{ fontSize: 11, color: C.muted, fontWeight: 400 }}> {u}</span></div></div>)}
    </div>
    <H>흐름</H><TrendCard B={B} /></>); }} />;
