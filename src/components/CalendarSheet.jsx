// 맨 위 머리줄과 월간 달력 — "C 채운 원"(2026-12, 달력·머리줄 컨셉 시연 PR #119에서 고른 안).
// 머리줄: 작은 상태 줄(앱 이름 · 모드 · 목표 체지방 · 이름) + 큰 날짜 제목. 제목을 누르면 아래에서 달력 창이 올라온다.
// 달력 한 칸: 적정한 날 = 채운 원, 초과 = 빨간 테, 탄·단·지 = 점 3개(목표의 90% 이상이면 켜짐).
// 판정은 예전 링 달력과 같은 순서·같은 함수(그 날의 모드 → 목표 → isCalOk). 계산은 바꾸지 않는다.
import { useEffect } from "react";
import { UI, NUM, rise } from "../theme.jsx";
import { Icon } from "./ui/Icon.jsx";
import { useMediaQuery } from "../hooks/useMediaQuery.js";
import { aggregateDay, effectiveDayMode, isCalOk, isRestStamp } from "../utils.js";
import { eventsForDate, typeMeta } from "../healthEvents.js";

export const DOW = ["일", "월", "화", "수", "목", "금", "토"];
const pad = (n) => String(n).padStart(2, "0");
const parse = (ds) => new Date(ds + "T12:00:00");

// "12월 4일 금요일"
export function longDate(ds) {
  const d = parse(ds);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${DOW[d.getDay()]}요일`;
}
export function shiftMonth(ym, n) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return d.getFullYear() + "-" + pad(d.getMonth() + 1);
}
export function monthCells(ym) {
  const [y, m] = ym.split("-").map(Number);
  const offset = new Date(y, m - 1, 1).getDay();
  const n = new Date(y, m, 0).getDate();
  return { y, m, offset, list: Array.from({ length: n }, (_, i) => `${y}-${pad(m)}-${pad(i + 1)}`) };
}

// 하루 판정 — 예전 링 달력(App.jsx)의 계산을 그대로 옮긴 것.
// 그 날의 모드로 목표/되먹기를 골라 판정(과거 감량일은 감량 기준 그대로). 휴식일 도장(+운동 ≤300)은 고정 기준.
// 오늘은 아직 덜 먹은 날이라 적정/초과를 판정하지 않는다(calOk = null).
export function calDay({ ds, dd, todayStr, targetsByMode, dayTargetK, dayTargets = null, healthEvents }) {
  const a = dd ? aggregateDay(dd) : null;
  const isToday = ds === todayStr;
  const dMode = effectiveDayMode(dd, a ? a.ex : 0, dd?.mode || "cut");
  // 탄단지 점도 그 날짜의 목표(그 달 체중)로 — 칼로리 판정(dayTargetK)과 같은 기준(코드 검수 #10)
  const dT = (dayTargets && dayTargets(dMode, ds)) || targetsByMode[dMode] || targetsByMode.cut;
  return {
    ds,
    day: Number(ds.slice(8)),
    isToday,
    has: !!a && a.k > 0,
    // 먹은 칸에 뭔가 적긴 했는지(물·블랙커피 같은 0 kcal 포함). 판정(적정·초과)에는 쓰지 않고 "기록 있음" 표시만(감사 #123 F2)
    logged: !!a && a.k > 0 || (Array.isArray(dd?.meals) && dd.meals.length > 0),
    pP: a ? Math.min(a.p / dT.p, 1) : 0,
    pC: a ? Math.min(a.c / dT.c, 1) : 0,
    pF: a ? Math.min(a.f / dT.f, 1) : 0,
    calOk: a && !isToday ? isCalOk(a.k, a.ex, dayTargetK(dMode, ds), dMode) : null,
    rest: isRestStamp(dd),
    hev: eventsForDate(healthEvents, ds)[0] || null,
  };
}

// 점 하나가 켜지는 기준 — 목표의 90% 이상(표시 규칙, 판정 계산과 무관)
export const MACRO_LIT = 0.9;
export const macroDots = (info) => [info.pP, info.pC, info.pF].map((v) => info.has && v >= MACRO_LIT);

const btnReset = { WebkitAppearance: "none", appearance: "none", border: "none", margin: 0, padding: 0, background: "transparent", fontFamily: "inherit", color: "inherit", cursor: "pointer" };

// 휴식일 표시 — 이모지 대신 작은 초승달 선 그림
const Moon = ({ size = 11, color = UI.sub }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" /></svg>
);
const dot = (bg, extra) => <span style={{ width: 8, height: 8, borderRadius: 4, background: bg, display: "inline-block", ...extra }} />;

export function cellLabel(info) {
  return `${info.day}일${info.isToday ? " 오늘" : ""}${info.has && info.calOk === true ? " 적정" : ""}${info.has && info.calOk === false ? " 초과" : ""}${info.rest ? " 휴식일" : ""}${info.hev ? " " + typeMeta(info.hev.type).name : ""}`;
}

function DayCell({ info, selected, onPick }) {
  // 판정(적정·초과)은 먹은 기록이 있는 날만 — 운동·휴식 도장만 있는 날은 빈 날(감사 #120 F2·U1)
  const over = info.has && info.calOk === false;
  const ok = info.has && info.calOk === true;
  const circle = selected ? { background: UI.text, color: UI.bg, ...(over ? { boxShadow: `inset 0 0 0 2px ${UI.warn}` } : null) }
    : over ? { boxShadow: `inset 0 0 0 1.5px ${UI.warn}`, color: UI.text }
    // 채운 원은 "적정" 판정이 난 날만. 오늘은 아직 덜 먹은 날이라 판정하지 않으므로(calOk = null) 금색 테만 — 예전 달력과 같다.
    : ok ? { background: UI.fill, color: UI.text } : { color: info.logged ? UI.text : UI.muted };
  const lit = macroDots(info);
  return (
    <button type="button" aria-label={cellLabel(info)} aria-pressed={selected} data-day={info.ds} data-state={over ? "over" : ok ? "ok" : info.logged ? "has" : "empty"}
      onClick={() => onPick(info.ds)}
      style={{ ...btnReset, minHeight: 56, borderRadius: 16, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 5 }}>
      <span style={{ position: "relative", width: 38, height: 38, borderRadius: 19, display: "flex", alignItems: "center", justifyContent: "center", fontSize: UI.fs.md, fontWeight: info.isToday || selected ? 700 : 500, ...NUM, ...circle,
        ...(info.isToday ? { outline: `2px solid ${UI.gold}`, outlineOffset: 2 } : null) }}>
        {info.day}
        {info.rest && <span data-mark="rest" style={{ position: "absolute", top: -3, left: -4, lineHeight: 0, background: UI.tile, borderRadius: 8, padding: 1 }}><Moon /></span>}
        {info.hev && <span data-mark="health" aria-hidden="true" style={{ position: "absolute", bottom: -4, left: -5, fontSize: 11, lineHeight: 1 }}>{typeMeta(info.hev.type).ico}</span>}
      </span>
      <span aria-hidden="true" style={{ display: "flex", gap: 3 }}>
        {lit.map((on, i) => <span key={i} data-dot={on ? "on" : "off"} style={{ width: 5, height: 5, borderRadius: 3, background: on ? UI.text : UI.chip }} />)}
      </span>
    </button>
  );
}

const RoundBtn = ({ icon, label, onClick }) => (
  <button type="button" aria-label={label} onClick={onClick}
    style={{ ...btnReset, width: UI.hit, height: UI.hit, borderRadius: UI.hit / 2, display: "flex", alignItems: "center", justifyContent: "center", color: UI.sub, flexShrink: 0 }}>
    <Icon name={icon} />
  </button>
);

// 아래에서 올라오는 달력 창. 바깥(어두운 막)·Esc·날짜 선택·"오늘"로 닫힌다.
export function CalendarSheet({ open, onClose, calMonth, setCalMonth, date, todayStr, getDay, onPick, onToday, maintain }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  const { y, m, offset, list } = monthCells(calMonth);
  // 이미 오늘·당월에 있으면 "오늘" 칩 숨김(예전과 같은 조건)
  const showToday = calMonth !== todayStr.slice(0, 7) || date !== todayStr;
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 100, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div data-testid="cal-backdrop" onClick={onClose} className="dbp-fade-in" style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.6)" }} />
      <div role="dialog" aria-modal="true" aria-label="날짜 고르기" className="bp-rise"
        style={{ position: "relative", width: "100%", maxWidth: 480, maxHeight: "90vh", overflowY: "auto", background: UI.tile, color: UI.text,
          borderRadius: `${UI.radius.tile}px ${UI.radius.tile}px 0 0`, padding: "8px 8px calc(20px + env(safe-area-inset-bottom))", ...rise(0) }}>
        <div style={{ width: 36, height: 4, borderRadius: 2, background: UI.fill, margin: "4px auto 8px" }} />
        <div style={{ display: "flex", alignItems: "center", gap: 4, marginBottom: 4 }}>
          <RoundBtn icon="left" label="지난달" onClick={() => setCalMonth(shiftMonth(calMonth, -1))} />
          <div style={{ flex: 1, textAlign: "center", fontSize: UI.fs.lg, fontWeight: 600, ...NUM }}>{y}년 {m}월</div>
          {showToday && (
            <button type="button" onClick={onToday}
              style={{ ...btnReset, minHeight: UI.hit, padding: "0 6px", display: "flex", alignItems: "center" }}>
              <span style={{ height: 32, padding: "0 12px", borderRadius: 16, background: UI.goldSoft, color: UI.gold, fontSize: UI.fs.sm, fontWeight: 600, display: "flex", alignItems: "center" }}>오늘</span>
            </button>
          )}
          <RoundBtn icon="right" label="다음 달" onClick={() => setCalMonth(shiftMonth(calMonth, 1))} />
        </div>
        <div role="row" style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", marginBottom: 2 }}>
          {DOW.map((d) => <div key={d} style={{ textAlign: "center", fontSize: UI.fs.xs, color: UI.muted, padding: "4px 0" }}>{d}</div>)}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", rowGap: 2 }}>
          {Array.from({ length: offset }, (_, i) => <div key={"e" + i} />)}
          {list.map((ds) => <DayCell key={ds} info={getDay(ds)} selected={ds === date} onPick={onPick} />)}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: "4px 14px", marginTop: 10, paddingTop: 10, borderTop: `1px solid ${UI.line}`, fontSize: UI.fs.xs, color: UI.sub }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>{dot(UI.fill, { width: 12, height: 12, borderRadius: 6 })}{maintain ? "적정(유지)" : "적정(적자)"}</span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>{dot("transparent", { width: 12, height: 12, borderRadius: 6, boxShadow: `inset 0 0 0 1.5px ${UI.warn}` })}초과</span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><span style={{ display: "inline-flex", gap: 2 }}>{dot(UI.text, { width: 5, height: 5 })}{dot(UI.text, { width: 5, height: 5 })}{dot(UI.chip, { width: 5, height: 5 })}</span>단·탄·지 90% 이상</span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><Moon />휴식일</span>
        </div>
      </div>
    </div>
  );
}

// 세로 화면 제목 글자 크기 — 보통 20px, 폭 333px 미만(320 폭 폰)에서만 화면 폭의 6%(최소 18px)로 줄여
// 가장 긴 날짜("오늘 · 12월 31일 수요일")도 "…" 없이 다 보이게 한다(감사 #123 F4). 360 폭 이상은 그대로 20px.
export const TITLE_FS_PORTRAIT = `clamp(${UI.fs.lg + 2}px, 6vw, ${UI.fs.xl}px)`;

// 맨 위 머리줄 — 상태 줄 + 큰 날짜 제목(누르면 달력 창). 오른쪽 메뉴는 App이 children으로 넘긴다.
// 머리줄 오른쪽 버튼이 둘(보내기·메뉴)이라 좁은 폰에서는 날짜가 "…"으로 잘린다 — 폭 375 미만은 여백을 줄이고,
// 360 미만은 "요일" 두 글자도 뺀다("오늘 · 12월 31일 수"). 375 이상과 가로는 그대로.
export const HEADER_NARROW_QUERY = "(max-width: 374px)";
export const HEADER_TINY_QUERY = "(max-width: 359px)";

export function AppHeader({ appName, mode, targetFat, userName, date, todayStr, calOpen, onToggleCal, landscape, children }) {
  const narrow = useMediaQuery(HEADER_NARROW_QUERY) && !landscape;
  const tiny = useMediaQuery(HEADER_TINY_QUERY) && !landscape;
  const status = (
    <div style={{ fontSize: UI.fs.sm, color: UI.sub, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
      {appName} · <span style={{ color: UI.gold }}>{mode === "maintain" ? "유지 모드" : "감량 모드"}</span>{targetFat ? <> · 체지방 {targetFat}%</> : null} · {userName}
    </div>
  );
  const title = (
    <button type="button" aria-expanded={calOpen} aria-haspopup="dialog" onClick={onToggleCal}
      style={{ ...btnReset, minHeight: UI.hit, maxWidth: "100%", flexShrink: landscape ? 0 : 1, display: "flex", alignItems: "center", gap: narrow ? 4 : 6, textAlign: "left",
        fontSize: landscape ? UI.fs.lg : TITLE_FS_PORTRAIT, fontWeight: 600, letterSpacing: "-0.3px", color: UI.text, ...NUM }}>
      <span style={{ minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{date === todayStr ? "오늘 · " : ""}{tiny ? longDate(date).replace(/요일$/, "") : longDate(date)}</span>
      <span style={{ color: UI.sub, display: "flex", flexShrink: 0 }}><Icon name={calOpen ? "up" : "down"} size={landscape ? 18 : 20} /></span>
    </button>
  );
  return (
    <div style={{ padding: landscape ? "2px 12px 2px 20px" : narrow ? "12px 4px 8px 20px" : "12px 12px 8px 20px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: narrow ? 4 : 8 }}>
      {landscape
        ? <div style={{ minWidth: 0, display: "flex", alignItems: "center", gap: 12 }}>{title}{status}</div>
        : <div style={{ minWidth: 0 }}>{status}{title}</div>}
      {children}
    </div>
  );
}
