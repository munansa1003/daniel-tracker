// 시연 전용(병합 금지 브랜치) — 맨 위 머리줄과 월간 달력의 새 모양 컨셉 A~D를 로그인 없이 눌러 본다.
// 판정(적정/초과·휴식일·목표)은 앱의 실제 함수(src/utils.js)를 그대로 부른다. 숫자는 지어낸 샘플.
// "지금" 칸은 main(b6865d6) src/App.jsx 의 머리줄·링 캘린더를 모양 그대로 옮긴 것이다.
import React, { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { UI, NUM, THEME } from "../../../src/theme.jsx";
import { Icon } from "../../../src/components/ui/Icon.jsx";
import { Ring } from "../../../src/components/ui/Ring.jsx";
import { aggregateDay, effectiveDayMode, isCalOk, calcTargets, restTargets, isRestStamp, exFeedback, today } from "../../../src/utils.js";
import { eventsForDate, typeMeta } from "../../../src/healthEvents.js";
import { buildSample } from "./sample.js";

// 시연 페이지는 어떤 API도 부르지 않는다.
const realFetch = window.fetch.bind(window);
window.fetch = (u, o) => { const s = String(u && u.url ? u.url : u); if (s.includes("/api/")) return Promise.reject(new Error("demo: api blocked")); return realFetch(u, o); };

const SAMPLE = buildSample();
const DOW = ["일", "월", "화", "수", "목", "금", "토"];
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const parse = (ds) => new Date(ds + "T12:00:00");
const addDays = (ds, n) => { const d = parse(ds); d.setDate(d.getDate() + n); return ymd(d); };
const longDate = (ds) => { const d = parse(ds); return `${d.getMonth() + 1}월 ${d.getDate()}일 ${DOW[d.getDay()]}요일`; };
const shiftMonth = (ym, n) => { const [y, m] = ym.split("-").map(Number); const d = new Date(y, m - 1 + n, 1); return d.getFullYear() + "-" + pad(d.getMonth() + 1); };
const weekStart = (ds) => addDays(ds, -parse(ds).getDay());

const W = SAMPLE.profile;
const TARGETS = { cut: calcTargets(W.weight, W.height, W.age, "cut"), maintain: calcTargets(W.weight, W.height, W.age, "maintain"), rest: restTargets(W.weight) };

// 하루 판정 — 앱 달력과 같은 순서: 그 날의 모드 → 목표 → 비율·적정 여부.
function dayInfo(ds, date, todayStr) {
  const dd = SAMPLE.days[ds];
  const a = dd ? aggregateDay(dd) : null;
  const mode = effectiveDayMode(dd, a ? a.ex : 0, dd?.mode || "cut");
  const T = TARGETS[mode] || TARGETS.cut;
  const has = !!a && a.k > 0;
  const isToday = ds === todayStr;
  const allowed = T.k + Math.round((a ? a.ex : 0) * exFeedback(mode));
  return {
    ds, day: Number(ds.slice(8)), dow: parse(ds).getDay(), a, T, has, isToday, isSelected: ds === date, allowed,
    pP: a ? Math.min(a.p / T.p, 1) : 0, pC: a ? Math.min(a.c / T.c, 1) : 0, pF: a ? Math.min(a.f / T.f, 1) : 0,
    kFrac: has ? Math.min(a.k / allowed, 1) : 0,
    calOk: has && !isToday ? isCalOk(a.k, a.ex, T.k, mode) : null, // 오늘은 아직 덜 먹은 날이라 판정하지 않는다
    rest: isRestStamp(dd), hev: eventsForDate(SAMPLE.healthEvents, ds)[0],
  };
}
const monthCells = (ym) => {
  const [y, m] = ym.split("-").map(Number);
  const offset = new Date(y, m - 1, 1).getDay(), n = new Date(y, m, 0).getDate();
  return { y, m, offset, list: Array.from({ length: n }, (_, i) => `${y}-${pad(m)}-${pad(i + 1)}`) };
};

/* ───── 공용 조각 ───── */
const btnReset = { WebkitAppearance: "none", appearance: "none", border: "none", margin: 0, padding: 0, background: "transparent", fontFamily: "inherit", color: "inherit", cursor: "pointer" };
const RoundBtn = ({ icon, label, onClick, on }) => (
  <button type="button" aria-label={label} onClick={onClick} style={{ ...btnReset, width: 44, height: 44, borderRadius: 22, display: "flex", alignItems: "center", justifyContent: "center", color: UI.sub, background: on ? UI.chip : "transparent", flexShrink: 0 }}><Icon name={icon} /></button>
);
// 휴식일 표시 — 이모지 대신 작은 초승달 선 그림
const Moon = ({ size = 11, color = UI.sub }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" /></svg>
);
const arc = (c, r, frac, color, sw, track = UI.chip) => {
  const len = 2 * Math.PI * r;
  return (<>
    <circle cx={c} cy={c} r={r} fill="none" stroke={track} strokeWidth={sw} />
    {frac > 0 && <circle cx={c} cy={c} r={r} fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeDasharray={`${len * frac} ${len}`} transform={`rotate(-90 ${c} ${c})`} />}
  </>);
};
const Marks = ({ info }) => (<>
  {info.rest && <span style={{ position: "absolute", top: -3, left: -4, lineHeight: 0, background: UI.tile, borderRadius: 8, padding: 1 }}><Moon /></span>}
  {info.hev && <span aria-hidden="true" style={{ position: "absolute", bottom: -4, left: -5, fontSize: 11, lineHeight: 1 }}>{typeMeta(info.hev.type).ico}</span>}
</>);

function MonthHead({ ym, setYm, date, todayStr, onToday }) {
  const [y, m] = ym.split("-").map(Number);
  const showToday = ym !== todayStr.slice(0, 7) || date !== todayStr;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 4, marginBottom: 4 }}>
      <RoundBtn icon="left" label="지난달" onClick={() => setYm(shiftMonth(ym, -1))} />
      <div style={{ flex: 1, textAlign: "center", fontSize: UI.fs.lg, fontWeight: 600, color: UI.text, ...NUM }}>{y}년 {m}월</div>
      {showToday && <button type="button" onClick={onToday} style={{ ...btnReset, height: 32, padding: "0 12px", borderRadius: 16, background: UI.goldSoft, color: UI.gold, fontSize: UI.fs.sm, fontWeight: 600 }}>오늘</button>}
      <RoundBtn icon="right" label="다음 달" onClick={() => setYm(shiftMonth(ym, 1))} />
    </div>
  );
}
const WeekRow = () => (
  <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", marginBottom: 2 }}>
    {DOW.map((d) => <div key={d} style={{ textAlign: "center", fontSize: UI.fs.xs, color: UI.muted, padding: "4px 0" }}>{d}</div>)}
  </div>
);
function Grid({ ym, date, todayStr, Cell, onPick }) {
  const { offset, list } = monthCells(ym);
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", rowGap: 2 }}>
      {Array.from({ length: offset }, (_, i) => <div key={"e" + i} />)}
      {list.map((ds) => <Cell key={ds} info={dayInfo(ds, date, todayStr)} onPick={onPick} />)}
    </div>
  );
}
const cellBtn = (info) => ({ ...btnReset, minHeight: 56, borderRadius: 16, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2, background: info.isSelected ? UI.chip : "transparent" });
const cellLabel = (info) => `${info.day}일${info.isToday ? " 오늘" : ""}${info.calOk === false ? " 초과" : ""}${info.rest ? " 휴식일" : ""}`;
const numColor = (info) => (info.isToday ? UI.gold : info.has ? UI.text : UI.muted);
const Legend = ({ children }) => <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: "4px 14px", marginTop: 10, paddingTop: 10, borderTop: `1px solid ${UI.line}`, fontSize: UI.fs.xs, color: UI.sub }}>{children}</div>;
const LItem = ({ mark, children }) => <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>{mark}{children}</span>;
const dot = (bg, extra) => <span style={{ width: 8, height: 8, borderRadius: 4, background: bg, display: "inline-block", ...extra }} />;

/* ───── A · 겹친 링, 밝기로 구분 ───── */
const TONE = { f: UI.text, c: "#a39c8e", p: "#6f695e" };
function CellA({ info, onPick }) {
  return (
    <button type="button" aria-label={cellLabel(info)} onClick={() => onPick(info.ds)} style={cellBtn(info)}>
      <span style={{ fontSize: UI.fs.xs, lineHeight: 1, fontWeight: info.isToday || info.isSelected ? 700 : 400, color: numColor(info), ...NUM }}>{info.day}</span>
      <span style={{ position: "relative", lineHeight: 0, opacity: info.has ? 1 : 0.45 }}>
        <svg width="38" height="38" viewBox="0 0 38 38" aria-hidden="true">
          {arc(19, 17, info.pF, TONE.f, 3, UI.track)}{arc(19, 12.5, info.pC, TONE.c, 3, UI.track)}{arc(19, 8, info.pP, TONE.p, 3, UI.track)}
        </svg>
        {info.calOk === false && <span style={{ position: "absolute", top: -1, right: -3, width: 8, height: 8, borderRadius: 4, background: UI.warn, boxShadow: `0 0 0 2px ${UI.tile}` }} />}
        <Marks info={info} />
      </span>
    </button>
  );
}
const LegendA = () => (<Legend>
  <LItem mark={dot(TONE.f)}>바깥 지방</LItem><LItem mark={dot(TONE.c)}>가운데 탄수</LItem><LItem mark={dot(TONE.p)}>안쪽 단백질</LItem>
  <LItem mark={dot(UI.warn)}>칼로리 초과</LItem><LItem mark={<Moon />}>휴식일</LItem>
</Legend>);

/* ───── B · 하루 링 하나(칼로리) + 이 달 탄단지 ───── */
function CellB({ info, onPick, noBg }) {
  const color = info.calOk === false ? UI.warn : UI.text;
  return (
    <button type="button" aria-label={cellLabel(info)} onClick={() => onPick(info.ds)} style={{ ...cellBtn(info), minHeight: 52, background: "transparent" }}>
      <span style={{ position: "relative", width: 42, height: 42, borderRadius: 21, background: info.isSelected && !noBg ? UI.chip : "transparent" }}>
        <svg width="42" height="42" viewBox="0 0 42 42" aria-hidden="true" style={{ display: "block" }}>{arc(21, 18.5, info.kFrac, color, 3.5, info.isSelected ? UI.fill : UI.chip)}</svg>
        <span style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: UI.fs.sm, fontWeight: info.isToday || info.isSelected ? 700 : 500, color: numColor(info), ...NUM }}>{info.day}</span>
        <Marks info={info} />
      </span>
    </button>
  );
}
function MonthMacros({ ym, todayStr }) {
  // 표시용 새 계산(시연): 이 달 기록한 날(오늘 제외)의 목표 대비 평균 비율
  const avg = useMemo(() => {
    const rows = monthCells(ym).list.map((ds) => dayInfo(ds, "", todayStr)).filter((i) => i.has && !i.isToday);
    const mean = (f) => (rows.length ? Math.round(rows.reduce((s, i) => s + f(i), 0) / rows.length * 100) : 0);
    return { n: rows.length, p: mean((i) => i.a.p / i.T.p), c: mean((i) => i.a.c / i.T.c), f: mean((i) => i.a.f / i.T.f), over: rows.filter((i) => i.calOk === false).length };
  }, [ym, todayStr]);
  const one = (label, v) => (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
      <Ring value={v} max={100} size={56} stroke={5} label={`${label} 평균 ${v}%`}><span style={{ fontSize: UI.fs.sm, fontWeight: 600, color: v > 100 ? UI.warn : UI.text, ...NUM }}>{v}%</span></Ring>
      <span style={{ fontSize: UI.fs.xs, color: UI.sub }}>{label}</span>
    </div>
  );
  return (
    <div style={{ marginTop: 10, paddingTop: 12, borderTop: `1px solid ${UI.line}` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", padding: "0 8px 10px", fontSize: UI.fs.sm, color: UI.sub }}>
        <span>이 달 평균 · 기록 {avg.n}일</span><span style={{ color: avg.over ? UI.warn : UI.sub }}>칼로리 초과 {avg.over}일</span>
      </div>
      <div style={{ display: "flex", justifyContent: "space-around" }}>{one("단백질", avg.p)}{one("탄수", avg.c)}{one("지방", avg.f)}</div>
    </div>
  );
}
const LegendB = () => (<Legend>
  <LItem mark={dot("transparent", { border: `2px solid ${UI.text}`, width: 10, height: 10, borderRadius: 5 })}>칼로리(목표 대비)</LItem>
  <LItem mark={dot("transparent", { border: `2px solid ${UI.warn}`, width: 10, height: 10, borderRadius: 5 })}>초과</LItem><LItem mark={<Moon />}>휴식일</LItem>
</Legend>);

/* ───── C · 채운 원 + 점 세 개 ───── */
function CellC({ info, onPick }) {
  const over = info.calOk === false;
  const circle = info.isSelected ? { background: UI.text, color: UI.bg }
    : over ? { boxShadow: `inset 0 0 0 1.5px ${UI.warn}`, color: UI.text }
    : info.has ? { background: UI.fill, color: UI.text } : { color: UI.muted };
  const lit = (v) => (info.has && v >= 0.9 ? UI.text : UI.chip);
  return (
    <button type="button" aria-label={cellLabel(info)} onClick={() => onPick(info.ds)} style={{ ...cellBtn(info), background: "transparent", gap: 5 }}>
      <span style={{ position: "relative", width: 38, height: 38, borderRadius: 19, display: "flex", alignItems: "center", justifyContent: "center", fontSize: UI.fs.md, fontWeight: info.isToday || info.isSelected ? 700 : 500, ...NUM, ...circle,
        ...(info.isToday ? { outline: `2px solid ${UI.gold}`, outlineOffset: 2 } : null) }}>
        {info.day}<Marks info={info} />
      </span>
      <span style={{ display: "flex", gap: 3 }}>{[info.pP, info.pC, info.pF].map((v, i) => <span key={i} style={{ width: 5, height: 5, borderRadius: 3, background: lit(v) }} />)}</span>
    </button>
  );
}
const LegendC = () => (<Legend>
  <LItem mark={dot(UI.fill, { width: 12, height: 12, borderRadius: 6 })}>적정</LItem>
  <LItem mark={dot("transparent", { width: 12, height: 12, borderRadius: 6, boxShadow: `inset 0 0 0 1.5px ${UI.warn}` })}>초과</LItem>
  <LItem mark={<span style={{ display: "inline-flex", gap: 2 }}>{dot(UI.text, { width: 5, height: 5 })}{dot(UI.text, { width: 5, height: 5 })}{dot(UI.chip, { width: 5, height: 5 })}</span>}>단·탄·지 90% 이상</LItem>
  <LItem mark={<Moon />}>휴식일</LItem>
</Legend>);

/* ───── 머리줄 ───── */
function Menu() { return <RoundBtn icon="more" label="메뉴(시연에서는 열리지 않음)" onClick={() => {}} />; }
const SubLine = () => <div style={{ fontSize: UI.fs.sm, color: UI.sub, marginTop: 2 }}>체지방 {W.targetFat}% · <span style={{ color: UI.gold }}>감량 모드</span> · {W.name}</div>;
const headWrap = { padding: "12px 12px 12px 20px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 };
function HeaderPill({ date, open, onToggle }) {
  return (
    <div style={headWrap}>
      <div><div style={{ fontSize: UI.fs.xl, fontWeight: 600, letterSpacing: "-0.3px" }}>Body Plan</div><SubLine /></div>
      <div style={{ display: "flex", alignItems: "center", gap: 2 }}>
        <button type="button" aria-expanded={open} onClick={onToggle} style={{ ...btnReset, height: 44, padding: "0 14px 0 12px", borderRadius: 22, background: open ? UI.goldSoft : UI.chip, color: open ? UI.gold : UI.text, display: "flex", alignItems: "center", gap: 6, fontSize: UI.fs.base, fontWeight: 600, ...NUM }}>
          <Icon name="calendar" size={18} />{date.slice(5, 7)}.{date.slice(8, 10)}<Icon name={open ? "up" : "down"} size={16} />
        </button>
        <Menu />
      </div>
    </div>
  );
}
function HeaderTitle({ date, open, onToggle, todayStr }) {
  return (
    <div style={headWrap}>
      <div>
        <div style={{ fontSize: UI.fs.sm, color: UI.sub, marginBottom: 2 }}>Body Plan · <span style={{ color: UI.gold }}>감량 모드</span></div>
        <button type="button" aria-expanded={open} onClick={onToggle} style={{ ...btnReset, minHeight: 44, display: "flex", alignItems: "center", gap: 6, fontSize: UI.fs.xl, fontWeight: 600, letterSpacing: "-0.3px", color: UI.text }}>
          {date === todayStr ? "오늘 · " : ""}{longDate(date)}<span style={{ color: UI.sub, display: "flex" }}><Icon name={open ? "up" : "down"} size={20} /></span>
        </button>
      </div>
      <Menu />
    </div>
  );
}
const card = { background: UI.tile, borderRadius: UI.radius.tile, margin: "0 12px 12px", padding: "8px 8px 14px" };

/* ───── 지금(main 그대로) ───── */
function NowHeader({ date, open, onToggle }) {
  return (
    <div style={{ padding: "16px 20px 12px", borderBottom: `1px solid ${THEME.border}`, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
      <div>
        <div style={{ fontSize: 18, fontWeight: 500, letterSpacing: "-0.3px" }}>Body Plan</div>
        <div style={{ fontSize: 11, color: THEME.gold, fontVariantNumeric: "tabular-nums", opacity: 0.7 }}>체지방 {W.targetFat}% · 감량 모드 · {W.name}</div>
      </div>
      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
        <button onClick={onToggle} style={{ background: open ? "rgba(212,175,55,0.1)" : THEME.card, border: `1px solid ${open ? "rgba(212,175,55,0.3)" : THEME.borderLight}`, borderRadius: 8, color: open ? "#d4af37" : THEME.text, padding: "6px 10px", fontSize: 11, fontVariantNumeric: "tabular-nums", cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}>
          {date.slice(5, 7)}.{date.slice(8, 10)}<span style={{ fontSize: 9, color: open ? "#d4af37" : "#707070" }}>{open ? "▲" : "▼"}</span>
        </button>
        <Menu />
      </div>
    </div>
  );
}
function NowCalendar({ ym, setYm, date, todayStr, onPick, onToday }) {
  const { y, m, offset, list } = monthCells(ym);
  const showTodayChip = ym !== todayStr.slice(0, 7) || date !== todayStr;
  const ring = (cx, cy, r, pct, color, sw = 2.5) => {
    const c = 2 * Math.PI * r; const p = Math.min(Math.max(pct, 0), 1);
    return (<><circle cx={cx} cy={cy} r={r} fill="none" stroke={color + "33"} strokeWidth={sw} /><circle cx={cx} cy={cy} r={r} fill="none" stroke={color} strokeWidth={sw} strokeDasharray={c} strokeDashoffset={c * (1 - p)} transform={`rotate(-90 ${cx} ${cy})`} strokeLinecap="round" /></>);
  };
  const lg = (color, label) => <span style={{ fontSize: 8, color, display: "flex", alignItems: "center", gap: 2 }}><span style={{ width: 5, height: 5, borderRadius: "50%", background: color, display: "inline-block" }} />{label}</span>;
  return (
    <div style={{ background: "#1e1e1e", borderBottom: "1px solid rgba(212,175,55,0.15)", padding: "12px 16px 14px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
        <span onClick={() => setYm(shiftMonth(ym, -1))} style={{ fontSize: 14, color: "#707070", cursor: "pointer", padding: "4px 8px" }}>◀</span>
        <span style={{ fontSize: 14, fontWeight: 500, color: "#f5f5f0" }}>{y}년 {m}월</span>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {showTodayChip && <button onClick={onToday} style={{ background: "rgba(212,175,55,0.15)", border: "1px solid rgba(212,175,55,0.35)", borderRadius: 12, color: "#d4af37", padding: "3px 9px", fontSize: 10, fontWeight: 600, cursor: "pointer" }}>⊙ 오늘</button>}
          <span onClick={() => setYm(shiftMonth(ym, 1))} style={{ fontSize: 14, color: "#707070", cursor: "pointer", padding: "4px 8px" }}>▶</span>
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 1, marginBottom: 4 }}>
        {DOW.map((d) => <div key={d} style={{ textAlign: "center", fontSize: 9, color: d === "토" || d === "일" ? "#707070" : "#4a4a4a", padding: "2px 0" }}>{d}</div>)}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 2 }}>
        {Array.from({ length: offset }, (_, i) => <div key={"e" + i} />)}
        {list.map((ds) => {
          const i = dayInfo(ds, date, todayStr);
          return (
            <div key={ds} onClick={() => onPick(ds)} style={{ textAlign: "center", cursor: "pointer", padding: "1px 0" }}>
              <div style={{ fontSize: 7, color: i.isToday ? "#d4af37" : i.isSelected ? "#f5f5f0" : (i.dow === 0 || i.dow === 6) ? "#707070" : "#4a4a4a", fontWeight: i.isToday ? 500 : 400, marginBottom: 1 }}>{i.day}</div>
              <div style={{ position: "relative", display: "inline-block" }}>
                {i.isToday && <div style={{ position: "absolute", top: -2, left: -2, right: -2, bottom: -2, border: "1.5px solid rgba(212,175,55,0.4)", borderRadius: "50%" }} />}
                <svg width="36" height="36" viewBox="0 0 36 36" style={{ opacity: i.has ? 1 : 0.3 }}>{ring(18, 18, 14.5, i.pF, "#e05252")}{ring(18, 18, 11, i.pC, "#d4af37")}{ring(18, 18, 7.5, i.pP, "#4a8fc9")}</svg>
                {i.has && i.calOk !== null && <div style={{ position: "absolute", top: 0, right: -1, width: 6, height: 6, borderRadius: "50%", background: i.calOk ? "#5a9e6f" : "#e05252" }} />}
                {i.rest && <div style={{ position: "absolute", top: -2, left: -2, fontSize: 8, lineHeight: 1 }}>😴</div>}
                {i.hev && <div style={{ position: "absolute", bottom: -1, left: -1, fontSize: 9, lineHeight: 1 }}>{typeMeta(i.hev.type).ico}</div>}
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ display: "flex", justifyContent: "center", gap: 10, marginTop: 8, paddingTop: 8, borderTop: "0.5px solid rgba(255,255,255,0.06)" }}>
        {lg("#e05252", "지방")}{lg("#d4af37", "탄수")}{lg("#4a8fc9", "단백질")}<span style={{ fontSize: 8, color: "#707070" }}>|</span>{lg("#5a9e6f", "적자")}{lg("#e05252", "초과")}
      </div>
    </div>
  );
}

/* ───── 고른 날 요약(홈 화면 자리) ───── */
function DayCard({ date, todayStr }) {
  const i = dayInfo(date, date, todayStr);
  const a = i.a || { k: 0, p: 0, c: 0, f: 0, ex: 0 };
  const one = (label, v, max) => (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
      <Ring value={v} max={max} size={68} stroke={6} label={`${label} ${Math.round(v)} / ${max}g`}><span style={{ fontSize: UI.fs.base, fontWeight: 600, ...NUM }}>{Math.round(v)}</span><span style={{ fontSize: 10, color: UI.muted }}>g</span></Ring>
      <span style={{ fontSize: UI.fs.xs, color: UI.sub }}>{label} · 목표 {max}</span>
    </div>
  );
  return (
    <div style={{ ...card, padding: 20 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <span style={{ fontSize: UI.fs.lg, fontWeight: 600 }}>{longDate(date)}</span>
        {i.isToday && <span style={{ fontSize: UI.fs.xs, color: UI.gold, background: UI.goldSoft, borderRadius: 12, padding: "3px 8px" }}>오늘</span>}
        {i.rest && <span style={{ fontSize: UI.fs.xs, color: UI.sub, background: UI.chip, borderRadius: 12, padding: "3px 8px" }}>휴식일</span>}
        {i.hev && <span style={{ fontSize: UI.fs.xs, color: UI.sub, background: UI.chip, borderRadius: 12, padding: "3px 8px" }}>{typeMeta(i.hev.type).ico} {i.hev.label}</span>}
      </div>
      {i.has ? (<>
        <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginBottom: 16 }}>
          <span style={{ fontSize: UI.fs.h1, fontWeight: 600, color: i.calOk === false ? UI.warn : UI.text, ...NUM }}>{Math.round(a.k).toLocaleString()}</span>
          <span style={{ fontSize: UI.fs.md, color: UI.sub, ...NUM }}>/ {i.allowed.toLocaleString()} kcal{i.calOk === false ? " · 초과" : i.calOk ? " · 적정" : ""}</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-around" }}>{one("단백질", a.p, i.T.p)}{one("탄수", a.c, i.T.c)}{one("지방", a.f, i.T.f)}</div>
      </>) : <div style={{ fontSize: UI.fs.md, color: UI.muted, padding: "12px 0" }}>이 날은 기록이 없어요.</div>}
      <div style={{ fontSize: UI.fs.xs, color: UI.muted, marginTop: 16 }}>여기부터는 홈 화면 자리입니다. 날짜를 누르면 이 요약이 그 날로 바뀝니다.</div>
    </div>
  );
}

/* ───── 껍데기 ───── */
const VARS = [
  { k: "now", name: "지금", desc: "지금 앱의 달력(3색 링, 작은 글자)" },
  { k: "a", name: "A 겹친 링", desc: "링 3개는 그대로, 색 대신 밝기로 지방·탄수·단백질 구분" },
  { k: "b", name: "B 링 하나", desc: "하루에 링 하나(칼로리). 탄단지는 아래 '이 달 평균' 링 3개로" },
  { k: "c", name: "C 채운 원", desc: "적정한 날은 채운 원, 초과는 빨간 테. 탄단지는 점 3개. 아래에서 올라오는 창" },
  { k: "d", name: "D 주간 띠", desc: "이번 주 7일이 늘 보이고, 누르면 한 달로 펼쳐짐" },
];

function Shell() {
  const todayStr = today();
  const init = new URLSearchParams(location.search).get("v");
  const [v, setV] = useState(VARS.some((x) => x.k === init) ? init : "a");
  const [date, setDate] = useState(todayStr);
  const [ym, setYm] = useState(todayStr.slice(0, 7));
  const [open, setOpen] = useState(v !== "d");
  const [week, setWeek] = useState(weekStart(todayStr));
  const toggle = () => setOpen((o) => { if (!o) setYm(date.slice(0, 7)); return !o; });
  const pick = (ds) => { setDate(ds); setWeek(weekStart(ds)); setOpen(false); };
  const goToday = () => { setDate(todayStr); setWeek(weekStart(todayStr)); setYm(todayStr.slice(0, 7)); setOpen(false); };
  const change = (k) => { setV(k); setOpen(k !== "d"); setYm(date.slice(0, 7)); setWeek(weekStart(date)); window.scrollTo(0, 0); };
  const cur = VARS.find((x) => x.k === v);
  const common = { ym, setYm, date, todayStr };
  const monthCard = (Cell, foot) => (
    <div style={card}><MonthHead {...common} onToday={goToday} /><WeekRow /><Grid {...common} Cell={Cell} onPick={pick} />{foot}</div>
  );
  return (
    <div style={{ background: v === "now" ? THEME.bg : UI.bg, color: v === "now" ? THEME.text : UI.text, minHeight: "100vh", fontFamily: UI.font }}>
      <div style={{ position: "sticky", top: 0, zIndex: 50, background: "#0f0e0d", borderBottom: "1px solid rgba(239,233,222,0.08)" }}>
        <div style={{ maxWidth: 480, margin: "0 auto", padding: "8px 12px 10px" }}>
          <div style={{ fontSize: 11, color: "#857f73", marginBottom: 6 }}>달력·머리줄 컨셉 시연 · 지어낸 샘플 · 로그인 없음</div>
          <div style={{ display: "flex", gap: 2, background: "#211f1c", borderRadius: 20, padding: 4 }}>
            {VARS.map((x) => <button key={x.k} type="button" onClick={() => change(x.k)} style={{ ...btnReset, flex: x.k === "now" ? "0 0 44px" : 1, height: 36, fontSize: 12, fontWeight: 600, borderRadius: 18, whiteSpace: "nowrap", background: v === x.k ? "#efe9de" : "transparent", color: v === x.k ? "#161513" : "#b0a99b" }}>{x.name}</button>)}
          </div>
          <div style={{ fontSize: 12, color: "#b0a99b", marginTop: 8, lineHeight: 1.4 }}>{cur.desc}</div>
        </div>
      </div>
      <div style={{ maxWidth: 480, margin: "0 auto", paddingBottom: 48 }}>
        {v === "now" && (<><NowHeader date={date} open={open} onToggle={toggle} />{open && <NowCalendar {...common} onPick={pick} onToday={goToday} />}<div style={{ height: 16 }} /></>)}
        {(v === "a" || v === "b") && (<>
          <HeaderPill date={date} open={open} onToggle={toggle} />
          {open && v === "a" && monthCard(CellA, <LegendA />)}
          {open && v === "b" && monthCard(CellB, <><MonthMacros ym={ym} todayStr={todayStr} /><LegendB /></>)}
        </>)}
        {v === "c" && (<>
          <HeaderTitle date={date} open={open} onToggle={toggle} todayStr={todayStr} />
          {open && (<>
            <div onClick={() => setOpen(false)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 60 }} />
            <div role="dialog" aria-label="날짜 고르기" style={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 61, display: "flex", justifyContent: "center" }}>
              <div style={{ width: "100%", maxWidth: 480, background: UI.tile, borderRadius: "24px 24px 0 0", padding: "8px 8px calc(20px + env(safe-area-inset-bottom))" }}>
                <div style={{ width: 36, height: 4, borderRadius: 2, background: UI.fill, margin: "4px auto 8px" }} />
                <MonthHead {...common} onToday={goToday} /><WeekRow /><Grid {...common} Cell={CellC} onPick={pick} /><LegendC />
              </div>
            </div>
          </>)}
        </>)}
        {v === "d" && (<>
          <div style={headWrap}><div><div style={{ fontSize: UI.fs.xl, fontWeight: 600, letterSpacing: "-0.3px" }}>Body Plan</div><SubLine /></div><Menu /></div>
          <div style={card}>
            {open ? (<><MonthHead {...common} onToday={goToday} /><WeekRow /><Grid {...common} Cell={CellB} onPick={pick} /></>) : (<>
              <div style={{ display: "flex", alignItems: "center", gap: 4, marginBottom: 4 }}>
                <RoundBtn icon="left" label="지난주" onClick={() => setWeek(addDays(week, -7))} />
                <div style={{ flex: 1, textAlign: "center", fontSize: UI.fs.lg, fontWeight: 600, ...NUM }}>{Number(week.slice(5, 7))}월 {Number(week.slice(8))}일 주</div>
                {date !== todayStr || week !== weekStart(todayStr) ? <button type="button" onClick={goToday} style={{ ...btnReset, height: 32, padding: "0 12px", borderRadius: 16, background: UI.goldSoft, color: UI.gold, fontSize: UI.fs.sm, fontWeight: 600 }}>오늘</button> : null}
                <RoundBtn icon="right" label="다음 주" onClick={() => setWeek(addDays(week, 7))} />
              </div>
              <WeekRow />
              <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)" }}>
                {Array.from({ length: 7 }, (_, n) => addDays(week, n)).map((ds) => <CellB key={ds} info={dayInfo(ds, date, todayStr)} onPick={(d) => { setDate(d); setWeek(weekStart(d)); }} />)}
              </div>
            </>)}
            <button type="button" aria-expanded={open} onClick={toggle} style={{ ...btnReset, width: "100%", minHeight: 44, marginTop: 6, display: "flex", alignItems: "center", justifyContent: "center", gap: 4, fontSize: UI.fs.sm, color: UI.sub }}>
              {open ? "한 주만 보기" : "한 달 펼치기"}<Icon name={open ? "up" : "down"} size={16} />
            </button>
          </div>
        </>)}
        <div style={v === "now" ? { padding: "0 0 0" } : undefined}><DayCard date={date} todayStr={todayStr} /></div>
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")).render(<Shell />);
