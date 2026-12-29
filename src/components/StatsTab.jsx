import { useState, useMemo, useCallback } from "react";
import { UI, NUM, rise } from "../theme.jsx";
import { Tile } from "./ui/Tile.jsx";
import { PillButton, Chip } from "./ui/Pill.jsx";
import { SectionHeader } from "./ui/SectionHeader.jsx";
import { IconButton } from "./ui/Field.jsx";
import { Icon } from "./ui/Icon.jsx";
import { Ring } from "./ui/Ring.jsx";
import { today, isCompletedDay, calcTargets, aggregateDay, isCalOk, adjustForDate, effectiveDayMode, makeDayTargets, REST_K } from "../utils.js";
import { friendCalc } from "../friendTargets.js";
import { useOrientation } from "../hooks/useOrientation.js";

/* 주간 등급 — 단백질 40 · 칼로리 30 · 운동 30(주 4회 만점).
   이 산식이 StatsTab 안에 두 벌 복붙돼 있었다(감사 R-34). 한쪽만 고치면 주간 카드와
   8주 트렌드가 서로 다른 등급을 보여주는데, 그 어긋남은 화면을 나란히 놓기 전엔 안 보인다.
   빈 주(n=0)의 색만 쓰임새별로 달라 인자로 받는다. */
export function weekGrade(w, emptyColor = "#4a4a4a") {
  if (!w || !w.n) return { letter: "—", color: emptyColor };
  // 단백질·칼로리는 식단을 적은 날만 센다 — 운동만 적은 날이 "섭취 미달"로 세어졌다(#133 Codex 4). nMeal 이 없으면 예전처럼 n
  const nm = w.nMeal ?? w.n;
  const s = (nm ? (w.pDays / nm) * 40 + (w.dDays / nm) * 30 : 0) + Math.min(w.eDays / 4, 1) * 30;
  if (s >= 90) return { letter: "A+", color: "#5a9e6f" };
  if (s >= 80) return { letter: "A", color: "#5a9e6f" };
  if (s >= 70) return { letter: "B+", color: "#5a9e6f" };
  if (s >= 60) return { letter: "B", color: "#4a8fc9" };
  if (s >= 50) return { letter: "C+", color: "#d4af37" };
  if (s >= 40) return { letter: "C", color: "#d4af37" };
  if (s >= 30) return { letter: "D", color: "#e05252" };
  return { letter: "F", color: "#e05252" };
}

// ── 화면 부품(R5 화면 다듬기) — 그리기 전용, 값 판정 없음 ──
// 둥근 바꾸기 버튼 줄(기간·하위 탭 공용)
const segWrap = { display: "flex", gap: 4, background: UI.chip, borderRadius: 22, padding: 4 };
// 좁은 칸(작은 폰 가로)에서 글자가 옆 칸으로 넘치지 않게 "…"로 줄인다(감사 #123 F1)
export const segBtn = (on, h = 36) => ({ flex: 1, minWidth: 0, height: h, borderRadius: h / 2, borderTop: "none", borderRight: "none", borderBottom: "none", borderLeft: "none", padding: 0, fontSize: h > 32 ? UI.fs.md : UI.fs.sm, fontWeight: on ? 600 : 500, fontFamily: "inherit", cursor: "pointer", background: on ? UI.text : "transparent", color: on ? UI.bg : UI.sub, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" });
function Seg({ items, value, onPick, h, label }) {
  return (
    <div style={segWrap} role="group" aria-label={label}>
      {items.map(([k, l]) => <button key={k} type="button" aria-pressed={value === k} title={l} onClick={() => onPick(k)} style={segBtn(value === k, h)}>{l}</button>)}
    </div>
  );
}

// 주차 점 — 보통은 지름 18px. 칸(버튼)이 좁아지면(작은 폰 가로) 점이 "칸 + 양쪽 틈 2px씩"까지만 커져
// 이웃 점과 겹치지 않고, 점을 누르면 늘 자기 주가 골라진다(감사 #123 F1). 줄 간격(gap)은 4px.
export const weekDot = { width: "min(18px, calc(100% + 4px))", aspectRatio: "1 / 1", flexShrink: 0 };

// 성적 도장 — 등급 글자를 금색 원 안에 비스듬히 찍는다. dim = 아직 공개 전("?")·기록 없음
function Stamp({ letter, size = 72, dim }) {
  return (
    <span aria-hidden="true" style={{
      width: size, height: size, borderRadius: size / 2, boxSizing: "border-box", flexShrink: 0,
      border: `${Math.max(2, Math.round(size / 28))}px solid ${dim ? UI.fill : UI.gold}`,
      boxShadow: dim ? "none" : `inset 0 0 0 ${size / 18}px ${UI.bg}, inset 0 0 0 ${size / 18 + 1.5}px rgba(212,175,55,0.5)`,
      display: "inline-flex", alignItems: "center", justifyContent: "center",
      fontSize: Math.round(size * (String(letter).length > 1 ? 0.38 : 0.46)), fontWeight: 700, color: dim ? UI.muted : UI.gold,
      transform: dim ? "none" : "rotate(-8deg)", ...NUM,
    }}>{letter}</span>
  );
}

export function StatsTab({ bodyLog, allDays, goals, onSaveGoals, user, appTargets, targetsByMode, dayTargets: dayTargetsProp, mode = "cut", appAdjust = 0, tdeeHistory = [] }) {
  const landscape = useOrientation(); // 가로모드 여부 — 표시 재배치 전용, 계산과 무관
  const [pickedTab, setStatsTab] = useState("report");
  // 커뮤니티는 지어낸 순위와 남성 기준표라 운영자가 아닌 계정에는 없다. 골라 둔 값이 커뮤니티면 성적표로
  const noCommunity = user?.isOwner === false;
  const statsTab = noCommunity && pickedTab === "community" ? "report" : pickedTab;
  const [summaryPeriod, setSummaryPeriod] = useState("1m");
  const totalDays = Object.keys(allDays).length;
  // 폴백 목표(appTargets prop이 없을 때만). 옛 폴백은 **목표 체중(goals.weight)을 현재 체중
  // 자리에 넣고** 키·나이까지 175/35로 박아 둬, prop이 빠지는 순간 조용히 다른 목표로
  // 판정했다(감사 R-50). 현재 체중은 마지막 실측을, 키·나이는 프로필을 쓴다 — 둘 다 이미 있다.
  // 친구 프로필이면 같은 계산을 친구용으로 바꿔 끼운다(friendTargets.js). 아니면 null 이라 예전 그대로다.
  const friend = useMemo(() => friendCalc(user), [user]);
  const friendDay = useMemo(() => friend && makeDayTargets({ bodyLog, fallbackWeight: user.startWeight, tdeeHistory, calc: friend }), [friend, bodyLog, user, tdeeHistory]);
  const curWeight = bodyLog.length ? bodyLog[bodyLog.length - 1].weight : (goals.weight || 75);
  const targets = appTargets || (friendDay ? friendDay(mode, today()) : null) || calcTargets(curWeight, user?.height || 175, user?.age || 35, mode);
  // 그 날짜 기준 목표 세트 — App이 만든 단일 출처(utils.makeDayTargets)를 그대로 쓴다.
  // 체중 기준은 "그 날짜가 속한 달"의 평균이라, 보는 시점이나 선택 날짜에 따라 같은 날의
  // 판정이 달라지지 않는다(2026-08 감사 R-10). prop이 없는 옛 호출부는 기존 동작으로 폴백.
  const dayTargets = dayTargetsProp || friendDay
    || ((m, ds) => {
      const base = targetsByMode ? (targetsByMode[m] || targetsByMode.cut) : targets;
      return m === "rest" ? base : { ...base, k: base.k - appAdjust + adjustForDate(tdeeHistory, ds) };
    });
  const dayTargetK = (m, ds) => (m === "rest" && !friend ? REST_K : dayTargets(m, ds).k);
  const [weekOffset, setWeekOffset] = useState(0); // 0=이번주, -1=지난주, -2=2주전...
  const latest = bodyLog[bodyLog.length - 1];
  const first = bodyLog[0];

  // ═══ 기간별 요약 데이터 ═══
  const periodSummary = useMemo(() => {
    if (bodyLog.length < 2) return null;
    const sorted = [...bodyLog].sort((a, b) => a.date.localeCompare(b.date));
    const todayDate = new Date(today() + "T12:00:00");
    let startDate;
    if (summaryPeriod === "1w") { startDate = new Date(todayDate); startDate.setDate(startDate.getDate() - 7); }
    else if (summaryPeriod === "1m") { startDate = new Date(todayDate); startDate.setMonth(startDate.getMonth() - 1); }
    else if (summaryPeriod === "3m") { startDate = new Date(todayDate); startDate.setMonth(startDate.getMonth() - 3); }
    else { startDate = new Date(sorted[0].date + "T12:00:00"); }
    const startStr = startDate.getFullYear() + "-" + String(startDate.getMonth() + 1).padStart(2, "0") + "-" + String(startDate.getDate()).padStart(2, "0");
    const periodEntries = sorted.filter(b => b.date >= startStr);
    if (periodEntries.length < 1) return null;
    const from = summaryPeriod === "all" ? sorted[0] : periodEntries[0];
    const to = periodEntries[periodEntries.length - 1];
    if (from.date === to.date && summaryPeriod !== "all") return null;
    const dW = Math.round((to.weight - from.weight) * 10) / 10;
    const dF = Math.round((to.fatPct - from.fatPct) * 10) / 10;
    const dM = Math.round((to.muscle - from.muscle) * 10) / 10;
    // 선택 기간 전체를 스파크라인에 반영 (점이 많으면 균등 샘플링으로 최대 24개)
    const MAX_SPARK = 24;
    let spark;
    if (periodEntries.length <= MAX_SPARK) {
      spark = periodEntries;
    } else {
      const step = (periodEntries.length - 1) / (MAX_SPARK - 1);
      spark = Array.from({ length: MAX_SPARK }, (_, i) => periodEntries[Math.round(i * step)]);
    }
    const gW = dW <= 0, gF = dF <= 0, gM = dM >= 0;
    const gc = (gW ? 1 : 0) + (gF ? 1 : 0) + (gM ? 1 : 0);
    const pLabel = { "1w": "1주", "1m": "1개월", "3m": "3개월", "all": "전체" }[summaryPeriod];

    // 같은 기간(측정 from~to)의 식단/운동 집계 — 코멘트 근거로 사용
    let diet = null;
    if (allDays) {
      let tK = 0, tP = 0, tEx = 0, tTk = 0, exDays = 0, n = 0;
      Object.entries(allDays).forEach(([d, day]) => {
        if (d >= from.date && d <= to.date && isCompletedDay(d)) {
          const a = aggregateDay(day);
          // 목표 비교는 그 날의 유효 모드 목표를 평균(감량↔유지 전환·휴식일 도장을 걸쳐도 정확)
          if (a.k > 0) { tK += a.k; tP += a.p; tTk += dayTargetK(effectiveDayMode(day, a.ex, day.mode || "cut"), d); n++; }
          if (a.ex > 0) { tEx += a.ex; exDays++; }
        }
      });
      if (n > 0) diet = { avgK: Math.round(tK / n), avgP: Math.round(tP / n), avgTk: Math.round(tTk / n), avgEx: exDays > 0 ? Math.round(tEx / exDays) : 0, exDays, days: n };
    }

    // ── 풍부한 코멘트 생성 (규칙 기반) ──
    let status, sColor;
    const head = gc === 3 ? `${pLabel} 리컴프 진행 중 💪` : gc >= 2 ? `${pLabel} 전반적으로 양호` : `${pLabel} 관리가 필요해요`;
    sColor = gc === 3 ? "#5a9e6f" : gc >= 2 ? "#d4af37" : "#e05252";

    // 변화 요약 (방향 + 수치)
    const chg = [];
    if (dW !== 0) chg.push(`체중 ${dW > 0 ? "+" : ""}${dW}kg`);
    if (dF !== 0) chg.push(`체지방 ${dF > 0 ? "+" : ""}${dF}%p`);
    if (dM !== 0) chg.push(`골격근 ${dM > 0 ? "+" : ""}${dM}kg`);
    const chgStr = chg.length ? chg.join(" · ") : "변화 거의 없음";

    // 원인/조언 (식단·운동 데이터 연계)
    let advice = "";
    if (diet) {
      const overK = diet.avgK - diet.avgTk;
      const pOk = diet.avgP >= targets.p * 0.9;
      if (!gW || !gF) {
        // 체중/체지방이 늘었거나 안 빠진 경우 → 섭취 점검
        if (overK > 80) advice = `일평균 섭취 ${diet.avgK.toLocaleString()}kcal로 목표(${diet.avgTk.toLocaleString()})보다 ${overK}kcal 높았어요. 총량을 줄이면 개선됩니다.`;
        else advice = `섭취는 목표 부근(${diet.avgK.toLocaleString()}kcal)이었어요. 기록 누락이나 활동량을 점검해보세요.`;
        if (pOk) advice += ` 단백질(${diet.avgP}g)은 충분했습니다.`;
      } else if (gc === 3) {
        advice = `일평균 ${diet.avgK.toLocaleString()}kcal·단백질 ${diet.avgP}g, 운동 ${diet.exDays}일. 지금 페이스가 이상적이에요!`;
      } else {
        advice = `일평균 섭취 ${diet.avgK.toLocaleString()}kcal·단백질 ${diet.avgP}g, 운동 ${diet.exDays}일 기록.`;
        if (!pOk) advice += ` 단백질이 목표(${targets.p}g)보다 부족하니 보충해보세요.`;
      }
    }

    status = advice ? `${head} — ${chgStr}. ${advice}` : `${head} — ${chgStr}.`;
    return { from, to, dW, dF, dM, spark, dateLabel: from.date.slice(5) + " → " + to.date.slice(5), cnt: periodEntries.length, status, sColor, gW, gF, gM, diet };
  }, [bodyLog, summaryPeriod, allDays, targets, targetsByMode, appAdjust, tdeeHistory]);

  // 주간 날짜 배열 (월~일) 구하기, offset만큼 과거로 이동
  const getWeekDates = useCallback((dateStr, offset = 0) => {
    const d = new Date(dateStr + "T12:00:00");
    const day = d.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    return Array.from({ length: 7 }, (_, i) => {
      const dd = new Date(d); dd.setDate(d.getDate() + diff + i + offset * 7);
      return dd.getFullYear() + "-" + String(dd.getMonth() + 1).padStart(2, "0") + "-" + String(dd.getDate()).padStart(2, "0");
    });
  }, []);

  // 한 주(월~일) 분석 — 주간 성적표와 맨 위 성적 도장이 같이 쓴다.
  // R5(화면 다듬기)에서 weeklyReport 메모 안에 있던 것을 그대로 꺼냈다. 계산·판정은 한 글자도 안 바꿈.
  const analyzeWeek = (dates, todayStr = today()) => {
    const dayLabels = ["월", "화", "수", "목", "금", "토", "일"];
    let pDays = 0, dDays = 0, eDays = 0, totP = 0, totK = 0, totEx = 0, n = 0, nMeal = 0;
    const daily = dates.map((ds, i) => {
      const isToday = ds === todayStr;
      const dd = allDays[ds];
      if (!dd || ((!dd.meals || !dd.meals.length) && (!dd.exercises || !dd.exercises.length)))
        return { date: ds, label: dayLabels[i], has: false, pHit: false, dHit: false, eHit: false, isToday };
      const a = aggregateDay(dd);
      // 판정은 화면 표시값(반올림) 기준 — 표시가 목표와 같으면 달성으로 직관 일치
      // 칼로리 판정은 '그 날의 유효 모드' 기준(휴식일 도장이면 고정 1,675). 단백질은 모드 무관.
      const dM = effectiveDayMode(dd, a.ex, dd.mode || "cut");
      // 단백질 판정도 그 날짜의 목표(그 달 체중) — 칼로리·주간 푸시와 같은 기준(코드 검수 #10)
      const ph = Math.round(a.p) >= dayTargets(dM, ds).p, dh = a.k > 0 && isCalOk(a.k, a.ex, dayTargetK(dM, ds), dM), eh = (dd.exercises || []).length > 0;
      const lateEat = (dd.meals || []).some(m => (m.hour || 0) >= 22);
      // 오늘은 미완성이므로 평균/카운트에서 제외 (시각화에는 isToday 플래그로 별도 표시)
      if (!isToday) {
        n++; totEx += a.ex;
        // 섭취 평균은 식단을 적은 날만 — 운동만 들어온 날이 0kcal 로 평균을 끌어내렸다(코드 검수 #11)
        if ((dd.meals || []).length) { nMeal++; totP += a.p; totK += a.k; }
        if (ph) pDays++; if (dh) dDays++; if (eh) eDays++;
      }
      return { date: ds, label: dayLabels[i], has: true, hasMeal: (dd.meals || []).length > 0, pHit: ph, dHit: dh, eHit: eh, p: Math.round(a.p), k: Math.round(a.k), ex: Math.round(a.ex), lateEat, isToday };
    });
    return { daily, n, nMeal, pDays, dDays, eDays, avgP: nMeal ? Math.round(totP / nMeal) : 0, avgK: nMeal ? Math.round(totK / nMeal) : 0, avgEx: n ? Math.round(totEx / n) : 0 };
  };

  // ═══ 주간 리포트 데이터 ═══
  const weeklyReport = useMemo(() => {
    const todayStr = today();
    const thisWeekDates = getWeekDates(todayStr, weekOffset);
    const lastWeekDates = getWeekDates(todayStr, weekOffset - 1);
    const tw = analyzeWeek(thisWeekDates, todayStr);
    const lw = analyzeWeek(lastWeekDates, todayStr);
    const todayDow = new Date(todayStr + "T12:00:00").getDay();
    const dayIdx = todayDow === 0 ? 6 : todayDow - 1;
    // 이번 주(weekOffset=0)는 항상 진행 중. 월요일 0시가 되면 새 "이번 주"가 시작되고
    // 방금 끝난 주는 자동으로 weekOffset=-1로 밀려나면서 등급 공개됨.
    const isComplete = weekOffset < 0;

    const grade = (w) => weekGrade(w, "#4a4a4a");

    // 코칭 생성
    // 중간 점검: 이번 주(weekOffset=0) + 수~토(dayIdx 2~5) + 3일 이상 기록
    // 최종 코칭: 과거 주(weekOffset<0) + 5일 이상 기록
    let coaching = "";
    const showMid = weekOffset === 0 && dayIdx >= 2 && dayIdx <= 5 && tw.n >= 3;
    const showFinal = isComplete && tw.n >= 5;
    if (showMid || showFinal) {
      const pts = [];
      if (tw.avgP >= targets.p) pts.push(`단백질 평균 ${tw.avgP}g으로 목표 달성 중!`);
      else pts.push(`단백질이 목표보다 일평균 ${targets.p - tw.avgP}g 부족합니다. 닭가슴살 1팩(~30g)을 추가해보세요.`);
      // 식단을 적은 날만(k > 0) — 운동만 적은 주말은 0kcal 이라 "초과"가 아니다(#133 재검수 2차 8)
      const wkendFails = tw.daily.filter((d, i) => i >= 5 && d.has && d.k > 0 && !d.dHit).length;
      const calWord = mode === "maintain" ? "목표 유지" : "적자 유지";
      if (tw.nMeal > 0 && tw.dDays >= Math.ceil(tw.nMeal * 0.7)) pts.push(`칼로리 ${calWord}율 좋습니다!`);
      else if (wkendFails > 0) pts.push("주말 칼로리 초과 경향 → 토요일 식단을 미리 계획해보세요.");
      else pts.push(`칼로리 ${calWord}를 더 신경 써보세요.`);
      if (tw.eDays >= 4) pts.push("운동 빈도 훌륭합니다!");
      else pts.push(`운동 ${tw.eDays}회 → 주 4회 이상 목표로!`);
      if (lw.n > 0) {
        const pd = tw.avgP - lw.avgP;
        if (pd > 10) pts.push(`단백질 지난 주 대비 +${pd}g 향상!`);
        else if (pd < -10) pts.push(`단백질 지난 주 대비 ${pd}g 감소.`);
      }
      coaching = showFinal ? pts.join(" ") : "중간 점검: " + pts.slice(0, 2).join(" ");
    }

    return { tw, lw, tg: grade(tw), lg: grade(lw), isComplete, dayIdx, showMid, showFinal, coaching, weekLabel: thisWeekDates[0].slice(5) + " ~ " + thisWeekDates[6].slice(5) };
  }, [allDays, targets, targetsByMode, mode, getWeekDates, weekOffset, appAdjust, tdeeHistory, dayTargetsProp]);

  // ═══ 최근 8주 등급 트렌드 (점 인디케이터용) ═══
  const weekHistory = useMemo(() => {
    const todayStr = today();
    const todayDow = new Date(todayStr + "T12:00:00").getDay();
    const dayIdx = todayDow === 0 ? 6 : todayDow - 1;
    const grade = (w) => weekGrade(w, "#252525");

    return Array.from({ length: 8 }, (_, i) => {
      const offset = i - 7; // -7 ~ 0
      const dates = getWeekDates(todayStr, offset);
      let pDays = 0, dDays = 0, eDays = 0, n = 0, nMeal = 0;
      dates.forEach(ds => {
        // 오늘은 미완성이므로 grade 계산에서 제외 (방어적 — UI는 isInProgress로 가려져 있지만 grade 객체 정확도 확보)
        if (!isCompletedDay(ds)) return;
        const dd = allDays[ds];
        if (!dd || ((!dd.meals || !dd.meals.length) && (!dd.exercises || !dd.exercises.length))) return;
        const a = aggregateDay(dd);
        const dM = effectiveDayMode(dd, a.ex, dd.mode || "cut");
        n++;
        if ((dd.meals || []).length) nMeal++;
        if (Math.round(a.p) >= dayTargets(dM, ds).p) pDays++; // 그 날짜 목표(코드 검수 #10)
        // 운동만 한 날(섭취 0)은 칼로리 달성으로 세지 않는다 — 주간 푸시(App weekReport)와 같은 규칙(#133 검수 1)
        if (a.k > 0 && isCalOk(a.k, a.ex, dayTargetK(dM, ds), dM)) dDays++;
        if ((dd.exercises || []).length > 0) eDays++;
      });
      const isCurrent = offset === 0;
      const isInProgress = isCurrent; // 이번 주는 항상 진행 중 (월요일에 자동으로 지난 주로 밀려남)
      const g = grade({ n, nMeal, pDays, dDays, eDays });
      return { offset, grade: g, hasData: n > 0, isInProgress, dateRange: dates[0].slice(5) + "~" + dates[6].slice(5) };
    });
  }, [allDays, targets, targetsByMode, mode, getWeekDates, appAdjust, tdeeHistory, dayTargetsProp]);

  // ═══ 맨 위 성적 도장용 — 지난 주(월~일) 하루하루. 주간 성적표와 같은 analyzeWeek ═══
  const heroWeek = useMemo(() => analyzeWeek(getWeekDates(today(), -1)),
    [allDays, targets, targetsByMode, mode, getWeekDates, appAdjust, tdeeHistory, dayTargetsProp]); // weeklyReport와 같은 의존 목록

  // ═══ 패턴 분석 (Phase 3++) ═══
  const [analysisPeriodIdx, setAnalysisPeriodIdx] = useState(1); // 0:2주, 1:1개월, 2:3개월, 3:6개월
  const [analysisCategory, setAnalysisCategory] = useState("compare"); // compare / food / exercise / formula
  const periodOptions = [
    { idx: 0, label: "2주", days: 14, hint: "빠른 변화 감지" },
    { idx: 1, label: "1개월", days: 30, hint: "노이즈 적정 · 추천" },
    { idx: 2, label: "3개월", days: 90, hint: "트렌드 명확" },
    { idx: 3, label: "6개월", days: 180, hint: "장기 패턴" },
  ];

  const insightOpen = statsTab === "insight";
  const patternAnalysis = useMemo(() => {
    if (!insightOpen) return null; // 인사이트 탭을 열 때만 계산(코드 검수 — 통계 숨은 계산)
    if (bodyLog.length < 4) return null;
    const period = periodOptions[analysisPeriodIdx];
    const sorted = [...bodyLog].sort((a, b) => a.date.localeCompare(b.date));
    const todayStr = today();

    // 분석 기간으로 데이터 자르기
    const startDate = (() => {
      const d = new Date(todayStr + "T12:00:00");
      d.setDate(d.getDate() - period.days);
      return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    })();
    const periodBody = sorted.filter(b => b.date >= startDate);
    if (periodBody.length < 3) return null;

    // 주 단위로 그룹화 (월~일 기준)
    const weekGroups = {};
    periodBody.forEach(b => {
      const d = new Date(b.date + "T12:00:00");
      const day = d.getDay();
      const diff = day === 0 ? -6 : 1 - day;
      const monday = new Date(d); monday.setDate(d.getDate() + diff);
      const wkKey = monday.getFullYear() + "-" + String(monday.getMonth() + 1).padStart(2, "0") + "-" + String(monday.getDate()).padStart(2, "0");
      if (!weekGroups[wkKey]) weekGroups[wkKey] = { startDate: wkKey, body: [], dates: [] };
      weekGroups[wkKey].body.push(b);
      weekGroups[wkKey].dates.push(b.date);
    });

    // 주별 변화량 + 식단/운동 집계
    const weeks = Object.values(weekGroups).map(w => {
      const sortedB = [...w.body].sort((a, b) => a.date.localeCompare(b.date));
      const startW = sortedB[0], endW = sortedB[sortedB.length - 1];
      const fatDelta = endW.fatPct - startW.fatPct;
      const muscleDelta = endW.muscle - startW.muscle;

      // 그 주의 식단/운동 데이터 수집
      const weekStartD = new Date(w.startDate + "T12:00:00");
      const foods = {}, exercises = {};
      let totP = 0, dayCount = 0, lateCount = 0;
      for (let i = 0; i < 7; i++) {
        const d = new Date(weekStartD); d.setDate(d.getDate() + i);
        const ds = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
        // 오늘은 미완성이므로 패턴 분석(잘 빠진 주 vs 정체된 주 비교)에서 제외
        if (!isCompletedDay(ds)) continue;
        const dd = allDays[ds];
        if (!dd) continue;
        if ((dd.meals || []).length > 0) {
          dayCount++;
          (dd.meals || []).forEach(m => {
            foods[m.n] = (foods[m.n] || 0) + 1;
            totP += (m.p || 0) * (m.serving || 1);
            if ((m.hour || 0) >= 22) lateCount++;
          });
        }
        (dd.exercises || []).forEach(e => {
          exercises[e.n] = (exercises[e.n] || 0) + 1;
        });
      }
      return {
        weekStart: w.startDate, fatDelta, muscleDelta,
        foods, exercises,
        avgP: dayCount > 0 ? Math.round(totP / dayCount) : 0,
        exerciseCount: Object.values(exercises).reduce((s, v) => s + v, 0),
        lateCount,
        dayCount
      };
    }).filter(w => w.dayCount >= 3);

    if (weeks.length < 2) return null;

    // 잘 빠진 주 vs 정체된 주 분리
    const sortedByFat = [...weeks].sort((a, b) => a.fatDelta - b.fatDelta);
    const goodWeeks = sortedByFat.slice(0, Math.max(1, Math.floor(weeks.length / 3)));
    const badWeeks = sortedByFat.slice(-Math.max(1, Math.floor(weeks.length / 3)));

    // 음식 효과 랭킹 (잘 빠진 주에 더 많이 등장한 음식)
    const foodEffect = {};
    goodWeeks.forEach(w => Object.entries(w.foods).forEach(([n, c]) => {
      foodEffect[n] = foodEffect[n] || { good: 0, bad: 0 };
      foodEffect[n].good += c;
    }));
    badWeeks.forEach(w => Object.entries(w.foods).forEach(([n, c]) => {
      foodEffect[n] = foodEffect[n] || { good: 0, bad: 0 };
      foodEffect[n].bad += c;
    }));
    const goodFoods = Object.entries(foodEffect)
      .filter(([, v]) => v.good >= 3 && v.good > v.bad)
      .map(([n, v]) => ({ name: n, score: v.good - v.bad, count: v.good }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);
    const badFoods = Object.entries(foodEffect)
      .filter(([, v]) => v.bad >= 3 && v.bad > v.good)
      .map(([n, v]) => ({ name: n, score: v.bad - v.good, count: v.bad }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

    // 운동 효과 (골격근 증가와 상관관계)
    const sortedByMuscle = [...weeks].sort((a, b) => b.muscleDelta - a.muscleDelta);
    const muscleGoodWeeks = sortedByMuscle.slice(0, Math.max(1, Math.floor(weeks.length / 3)));
    const exerciseEffect = {};
    muscleGoodWeeks.forEach(w => Object.entries(w.exercises).forEach(([n, c]) => {
      exerciseEffect[n] = (exerciseEffect[n] || 0) + c;
    }));
    const goodExercises = Object.entries(exerciseEffect)
      .map(([n, c]) => ({ name: n, count: c, weeklyAvg: Math.round(c / muscleGoodWeeks.length * 10) / 10 }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    // 황금 공식 도출
    const avgP_good = goodWeeks.reduce((s, w) => s + w.avgP, 0) / goodWeeks.length;
    const avgEx_good = goodWeeks.reduce((s, w) => s + w.exerciseCount, 0) / goodWeeks.length;
    const avgLate_good = goodWeeks.reduce((s, w) => s + w.lateCount, 0) / goodWeeks.length;
    const avgP_bad = badWeeks.reduce((s, w) => s + w.avgP, 0) / badWeeks.length;
    const avgEx_bad = badWeeks.reduce((s, w) => s + w.exerciseCount, 0) / badWeeks.length;
    const avgLate_bad = badWeeks.reduce((s, w) => s + w.lateCount, 0) / badWeeks.length;

    return {
      period,
      bestWeek: goodWeeks[0],
      worstWeek: badWeeks[badWeeks.length - 1],
      goodFoods, badFoods, goodExercises,
      formula: {
        protein: Math.round(avgP_good),
        exercise: Math.round(avgEx_good * 10) / 10,
        lateAvoid: Math.round(avgLate_good * 10) / 10,
        topFood: goodFoods[0]?.name || "",
        topExercise: goodExercises[0]?.name || "",
      },
      diff: {
        proteinDelta: Math.round(avgP_good - avgP_bad),
        exerciseDelta: Math.round((avgEx_good - avgEx_bad) * 10) / 10,
        lateDelta: Math.round((avgLate_good - avgLate_bad) * 10) / 10,
      },
      weekCount: weeks.length,
      goodCount: goodWeeks.length,
      badCount: badWeeks.length,
    };
  }, [bodyLog, allDays, analysisPeriodIdx, insightOpen]);

  // ═══ 인사이트 데이터 ═══
  const insights = useMemo(() => {
    if (!insightOpen) return null; // 위와 같음
    // 1. 황금 패턴: 체지방 감소 기간의 공통 행동
    let golden = null;
    if (bodyLog.length >= 4) {
      const sorted = [...bodyLog].sort((a, b) => a.date.localeCompare(b.date));
      const good = [], bad = [];
      for (let i = 1; i < sorted.length; i++) {
        const prev = sorted[i - 1], curr = sorted[i];
        // 오늘 체성분을 측정한 경우 curr.date===오늘 → today partial 데이터가 평균을 왜곡하므로 제외
        const entries = Object.entries(allDays).filter(([d]) => d >= prev.date && d <= curr.date && isCompletedDay(d));
        if (entries.length < 3) continue;
        let tP = 0, tK = 0, tTk = 0, eD = 0, latD = 0, mD = 0;
        // 섭취·야식 비율은 식단을 적은 날만(코드 검수 #11). 운동 빈도는 예전처럼 전체 날
        entries.forEach(([ds, data]) => { const a = aggregateDay(data); if ((data.meals || []).length) { mD++; tP += a.p; tK += a.k; tTk += dayTargetK(effectiveDayMode(data, a.ex, data.mode || "cut"), ds); if ((data.meals || []).some(m => (m.hour || 0) >= 22)) latD++; } if ((data.exercises || []).length > 0) eD++; });
        const d = entries.length;
        // 식단이 없는 구간도 운동 빈도에는 넣는다 — 예전에는 구간을 통째로 건너뛰었다(#133 검수 4).
        // 섭취 값은 비워 두고(null) 아래 평균에서 뺀다.
        const p = mD
          ? { avgP: Math.round(tP / mD), avgK: Math.round(tK / mD), avgTk: Math.round(tTk / mD), weeklyEx: Math.round(eD / d * 7 * 10) / 10, lateRate: Math.round(latD / mD * 100) }
          : { avgP: null, avgK: null, avgTk: null, weeklyEx: Math.round(eD / d * 7 * 10) / 10, lateRate: null };
        if (curr.fatPct < prev.fatPct) good.push(p); else if (curr.fatPct > prev.fatPct) bad.push(p);
      }
      if (good.length >= 2) {
        // 섭취 값은 식단이 있는 구간끼리만 평균(없으면 null)
        const meanOf = (f, digits = 0) => {
          const xs = good.map((p) => p[f]).filter((v) => v !== null && v !== undefined);
          if (!xs.length) return null;
          const m = xs.reduce((a, b) => a + b, 0) / xs.length;
          return digits ? Math.round(m * 10 ** digits) / 10 ** digits : Math.round(m);
        };
        const avg = { avgP: meanOf("avgP"), avgK: meanOf("avgK"), avgTk: meanOf("avgTk"), weeklyEx: meanOf("weeklyEx", 1), lateRate: meanOf("lateRate") };
        const pats = [];
        if (avg.avgP !== null && avg.avgP >= targets.p * 0.9) pats.push(`단백질 ${avg.avgP}g+`);
        if (avg.weeklyEx >= 3.5) pats.push(`운동 주 ${Math.round(avg.weeklyEx)}회+`);
        if (avg.lateRate !== null && avg.lateRate < 15) pats.push("야식 없음");
        if (avg.avgK !== null && avg.avgK <= avg.avgTk * 1.05) pats.push(`칼로리 ${avg.avgK} 이하`);
        golden = { patterns: pats, good: avg, count: good.length, total: good.length + bad.length };
      }
    }

    // 2. 이상치 감지 (이번 주)
    // 오늘은 미완성 데이터(아침만 먹은 상태 등)이므로 이상치 검사에서 제외
    const anomalies = [];
    // 식단 이상치(단백질·칼로리)는 식단을 적은 날끼리만 비교한다 — 운동만 들어온 날이
    // "단백질 0g · 평소 대비 100% 부족"으로 잡히고 평소 평균도 낮아졌다(코드 검수 #11).
    // 운동 이상치는 예전처럼 완료된 모든 날 기준.
    const recentEntries = Object.entries(allDays).filter(([d]) => isCompletedDay(d)).sort(([a], [b]) => a.localeCompare(b));
    if (recentEntries.length >= 7) {
      const last14 = recentEntries.slice(-14);
      const hasMeal = (d) => !!(d && (d.meals || []).length);
      let sumP = 0, sumK = 0, sumEx = 0, cnt = 0, mCnt = 0;
      last14.forEach(([, d]) => { const a = aggregateDay(d); sumEx += a.ex; cnt++; if (hasMeal(d)) { sumP += a.p; sumK += a.k; mCnt++; } });
      const avgP = mCnt ? sumP / mCnt : 0, avgK = mCnt ? sumK / mCnt : 0, avgEx = cnt ? sumEx / cnt : 0;

      const last7 = recentEntries.slice(-7);
      last7.forEach(([date, d]) => {
        const a = aggregateDay(d);
        if (hasMeal(d) && avgP > 0 && a.p < avgP * 0.6) anomalies.push({ type: "warn", title: `${date.slice(5)} 단백질 ${Math.round(a.p)}g`, desc: `평소(${Math.round(avgP)}g) 대비 ${Math.round((1 - a.p / avgP) * 100)}% 부족` });
        if (hasMeal(d) && avgK > 0 && a.k > avgK * 1.4) anomalies.push({ type: "warn", title: `${date.slice(5)} 칼로리 ${Math.round(a.k)}kcal`, desc: `평소(${Math.round(avgK)}) 대비 ${Math.round((a.k / avgK - 1) * 100)}% 초과` });
        if (a.ex > 0 && avgEx > 0 && a.ex > avgEx * 1.5) anomalies.push({ type: "good", title: `${date.slice(5)} 운동 소모 ${Math.round(a.ex)}kcal`, desc: `평소(${Math.round(avgEx)}) 대비 ${Math.round((a.ex / avgEx - 1) * 100)}% 초과 달성!` });
      });
    }

    // 3. 상관관계 발견
    const correlations = [];
    if (bodyLog.length >= 4) {
      const sorted = [...bodyLog].sort((a, b) => a.date.localeCompare(b.date));
      let hiP = [], loP = [], exD = [], noExD = [], lateD = [], noLateD = [];
      for (let i = 1; i < sorted.length; i++) {
        const prev = sorted[i - 1], curr = sorted[i];
        const entries = Object.entries(allDays).filter(([d]) => d >= prev.date && d < curr.date);
        if (entries.length < 2) continue;
        let tP = 0, mCount = 0; let eCount = 0, lateCount = 0;
        // 단백질 평균은 식단을 적은 날만(#133 검수 2 — 운동만 한 날이 평균을 끌어내렸다)
        entries.forEach(([, d]) => { if ((d.meals || []).length) { tP += aggregateDay(d).p; mCount++; } if ((d.exercises || []).length > 0) eCount++; if ((d.meals || []).some(m => (m.hour || 0) >= 22)) lateCount++; });
        const avgP2 = mCount ? tP / mCount : 0;
        const dMuscle = curr.muscle - prev.muscle;
        const dWeight = curr.weight - prev.weight;
        // 식단이 하루도 없는 구간은 단백질 표본에서 뺀다 — 0g 으로 "부족"에 들어갔다(#133 재검수 2차 9)
        if (mCount > 0) { if (avgP2 >= targets.p) hiP.push(dMuscle); else loP.push(dMuscle); }
        if (eCount >= entries.length * 0.5) exD.push(dMuscle); else noExD.push(dMuscle);
        // 식단이 없는 구간은 '야식 없을 때' 표본에도 넣지 않는다(#133 재검수 3차 8)
        if (lateCount > 0) lateD.push(dWeight); else if (mCount > 0) noLateD.push(dWeight);
      }
      const avg = arr => arr.length ? Math.round(arr.reduce((s, v) => s + v, 0) / arr.length * 10) / 10 : 0;
      if (hiP.length >= 2 && loP.length >= 1) {
        const hi = avg(hiP), lo = avg(loP);
        correlations.push({ color: "#5a9e6f", title: `단백질 ${targets.p}g+ → 골격근 ${hi >= 0 ? "+" : ""}${hi}kg`, desc: `${hiP.length}회 관측 · 미달 시 ${lo >= 0 ? "+" : ""}${lo}kg` });
      }
      if (exD.length >= 2 && noExD.length >= 1) {
        const hi = avg(exD), lo = avg(noExD);
        correlations.push({ color: "#4a8fc9", title: `주 4회+ 운동 → 골격근 ${hi >= 0 ? "+" : ""}${hi}kg`, desc: `${exD.length}회 관측 · 미달 시 ${lo >= 0 ? "+" : ""}${lo}kg` });
      }
      if (lateD.length >= 2 && noLateD.length >= 1) {
        const la = avg(lateD), nla = avg(noLateD);
        if (la > nla + 0.1) correlations.push({ color: "#e05252", title: `야식(22시+) → 체중 ${la >= 0 ? "+" : ""}${la}kg`, desc: `${lateD.length}회 관측 · 야식 없을 때 ${nla >= 0 ? "+" : ""}${nla}kg` });
      }
    }

    // 4. 우선순위 액션
    const actions = [];
    const { tw } = weeklyReport;
    if (tw.n > 0) {
      if (tw.avgP < targets.p) actions.push(`단백질 일평균 ${targets.p - tw.avgP}g 부족 → 매 끼 단백질 보충`);
      const wkendOver = tw.daily.filter((d, i) => i >= 5 && d.has && d.k > 0 && !d.dHit).length; // 재검수 2차 8
      if (wkendOver > 0) actions.push("주말 칼로리 초과 → 토요일 식단 미리 입력");
      if (tw.eDays < 4) actions.push(`운동 ${tw.eDays}회 → 주 4회 이상 목표`);
      const lateDays = tw.daily.filter(d => d.has && d.lateEat).length;
      if (lateDays > 0) actions.push(`야식 ${lateDays}회 감지 → 22시 이후 식사 줄이기`);
    }
    if (!actions.length) actions.push("데이터를 더 쌓으면 맞춤 액션이 생성됩니다");

    return { golden, anomalies: anomalies.slice(0, 4), correlations, actions };
  }, [allDays, bodyLog, targets, targetsByMode, weeklyReport, appAdjust, tdeeHistory, insightOpen, dayTargetsProp]);

  // 스파크라인 SVG 생성
  const sparklinePath = (entries, key, w = 60, h = 22) => {
    if (!entries || entries.length < 2) return { full: "", recent: "", lastX: 0, lastY: 0 };
    const vals = entries.map(e => e[key]);
    const min = Math.min(...vals), max = Math.max(...vals), range = max - min || 1;
    const pts = vals.map((v, i) => ({ x: Math.round(i / (vals.length - 1) * w), y: Math.round(2 + (h - 4) - ((v - min) / range) * (h - 4)) }));
    const full = pts.map(p => `${p.x},${p.y}`).join(" ");
    const half = Math.floor(pts.length / 2);
    const recent = pts.slice(half).map(p => `${p.x},${p.y}`).join(" ");
    const last = pts[pts.length - 1];
    return { full, recent, lastX: last.x, lastY: last.y };
  };

  // ── 화면 조각(R5 화면 다듬기) — 계산은 위 메모들 그대로, 여기서는 그리기만 ──
  const weekName = (off) => (off === 0 ? "이번 주" : off === -1 ? "지난 주" : `${Math.abs(off)}주 전`);
  const prevWeekName = (off) => (off === 0 ? "지난 주" : off === -1 ? "지지난 주" : `${Math.abs(off) + 1}주 전`);

  // 8주 점의 밝기 — 신호등 대신 금색 하나의 진하기로(A+·A·B+ 금색 · B·C+ 흐린 글자색 · 그 아래 채움색)
  const gradeTone = (letter) => (["A+", "A", "B+"].includes(letter) ? UI.gold : ["B", "C+"].includes(letter) ? UI.sub : UI.fill);

  // ── 주인공: 지난주 성적 도장 ──
  const heroGrade = weekHistory[6]?.grade || { letter: "—" };
  const heroHas = !!weekHistory[6]?.hasData;
  const heroStamp = (() => {
    const S = 208, r = 98, len = 2 * Math.PI * r, seg = len / 7;
    return (
      <div className="bp-rise" style={{ textAlign: "center", marginBottom: 32, ...rise(0) }}>
        <div role="img" aria-label={`지난 주 등급 ${heroHas ? heroGrade.letter : "기록 없음"}`} style={{ position: "relative", width: S, height: S, margin: "0 auto" }}>
          <svg width={S} height={S} aria-hidden="true" style={{ position: "absolute", inset: 0, transform: "rotate(-90deg)" }}>
            {heroWeek.daily.map((d, i) => {
              const ok = d.has && d.pHit && d.dHit;
              return <circle key={i} cx={S / 2} cy={S / 2} r={r} fill="none" stroke={ok ? UI.gold : UI.chip} strokeWidth="6" strokeLinecap="round"
                strokeDasharray={`${seg - 14} ${len - seg + 14}`} strokeDashoffset={-(i * seg + 7)} />;
            })}
          </svg>
          <span style={{ position: "absolute", inset: 28, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Stamp letter={heroHas ? heroGrade.letter : "—"} size={152} dim={!heroHas} />
          </span>
        </div>
        <div style={{ fontSize: UI.fs.lg - 1, fontWeight: 600, marginTop: 16 }}>
          지난 주 성적 <span style={{ color: heroHas ? UI.gold : UI.muted }}>{heroHas ? heroGrade.letter : "기록 없음"}</span>
          {heroHas && <span style={{ fontSize: UI.fs.sm, color: UI.muted, fontWeight: 400, ...NUM }}>{` · ${heroWeek.n}일 기록`}</span>}
        </div>
        <div style={{ fontSize: UI.fs.sm, color: UI.muted, marginTop: 4 }}>바깥 조각 7개 = 월~일, 금색은 단백질과 섭취를 둘 다 지킨 날</div>
        <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap", marginTop: 16 }}>
          <Chip background={UI.tile} color={UI.text} style={{ height: 36, padding: "0 14px", fontSize: UI.fs.md, ...NUM }}>{`이번 주 ${weeklyReport.dayIdx + 1}/7일째`}</Chip>
          <Chip background={UI.tile} color={UI.sub} style={{ height: 36, padding: "0 14px", fontSize: UI.fs.md }}>등급은 월요일 0시 공개</Chip>
        </div>
      </div>
    );
  })();

  // ── 기간별 체성분 변화 ──
  const summaryBanner = (
    <div style={{ marginBottom: 32 }}>
      <SectionHeader right={periodSummary ? `${periodSummary.dateLabel} · 측정 ${periodSummary.cnt}회` : null}>기간별 체성분 변화</SectionHeader>
      <Seg label="체성분 변화 기간" h={32} value={summaryPeriod} onPick={setSummaryPeriod} items={[["1w", "1주"], ["1m", "1개월"], ["3m", "3개월"], ["all", "전체"]]} />
      {periodSummary ? (<>
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          {[
            { label: "체중", delta: periodSummary.dW, unit: "kg", good: periodSummary.gW, key: "weight", from: periodSummary.from.weight, to: periodSummary.to.weight },
            { label: "체지방률", delta: periodSummary.dF, unit: "%p", good: periodSummary.gF, key: "fatPct", from: periodSummary.from.fatPct, to: periodSummary.to.fatPct },
            { label: "골격근", delta: periodSummary.dM, unit: "kg", good: periodSummary.gM, key: "muscle", from: periodSummary.from.muscle, to: periodSummary.to.muscle },
          ].map((x) => {
            const sp = sparklinePath(periodSummary.spark, x.key, 80, 28);
            const c = x.good && x.delta !== 0 ? UI.gold : UI.text;
            return (
              <Tile key={x.key} padding="16px 10px 12px" style={{ flex: 1, minWidth: 0, textAlign: "center" }}>
                <div style={{ fontSize: UI.fs.sm, color: UI.sub }}>{x.label}</div>
                <div style={{ fontSize: 22, fontWeight: 600, margin: "4px 0 6px", color: c, ...NUM }}>
                  {x.delta >= 0 ? "+" : ""}{x.delta}<span style={{ fontSize: UI.fs.xs, color: UI.muted, fontWeight: 400 }}>{x.unit}</span>
                </div>
                {sp.full && (
                  <svg width="100%" height="28" viewBox="0 0 80 28" preserveAspectRatio="none" aria-hidden="true" style={{ display: "block", overflow: "visible" }}>
                    <polyline points={sp.full} fill="none" stroke={UI.fill} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                    <polyline points={sp.recent} fill="none" stroke={c} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                  </svg>
                )}
                <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6, fontSize: UI.fs.xs, ...NUM }}>
                  <span style={{ color: UI.muted }}>{x.from}</span>
                  <span style={{ color: UI.text, fontWeight: 500 }}>{x.to}</span>
                </div>
              </Tile>
            );
          })}
        </div>
        <div style={{ fontSize: UI.fs.md, color: UI.sub, lineHeight: 1.7, margin: "12px 4px 0" }}>{periodSummary.status}</div>
      </>) : (
        <Tile style={{ marginTop: 12, textAlign: "center", padding: 24 }}>
          {bodyLog.length < 2
            ? <div style={{ fontSize: UI.fs.base, color: UI.sub, lineHeight: 1.6 }}>체성분 2회 이상 측정하면 변화가 표시됩니다<br/><span style={{ fontSize: UI.fs.sm, color: UI.muted, ...NUM }}>현재 {bodyLog.length}회 · {totalDays}일 기록</span></div>
            : <div style={{ fontSize: UI.fs.base, color: UI.sub }}>선택 기간에 측정 데이터가 부족합니다</div>
          }
        </Tile>
      )}
    </div>
  );

  // ── 주간 성적표: 핵심 지표 한 줄(요일 점 7개 + 이번/전주 개수) ──
  const MatrixRow = ({ label, field, thisDays, lastDays, thisN, lastN }) => {
    const delta = thisDays - lastDays;
    return (
      <div style={{ padding: "12px 0" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
          <span style={{ fontSize: UI.fs.md, color: UI.sub }}>{label}</span>
          <span style={{ fontSize: UI.fs.md, whiteSpace: "nowrap", ...NUM }}>
            <b style={{ fontWeight: 600 }}>{thisDays}/{thisN}</b>
            {lastN > 0 && delta !== 0 && <span style={{ fontSize: UI.fs.xs, marginLeft: 6, color: delta > 0 ? UI.gold : UI.muted }}>{delta > 0 ? "+" : "−"}{Math.abs(delta)}</span>}
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", marginTop: 8 }}>
          <span style={{ width: 52, fontSize: UI.fs.xs, color: UI.muted }}>{weekName(weekOffset)}</span>
          {weeklyReport.tw.daily.map((d, i) => {
            // 오늘 점은 미완성 — 점선 테두리로 "진행 중"
            // 섭취 줄에서 운동만 적은 날은 "기록 없음"으로 보인다(#133 Codex 4)
            const has = d.has && (field === "eHit" || d.hasMeal !== false);
            const st = d.isToday && has ? { border: `2px dashed ${UI.gold}` } : has ? (d[field] ? { background: UI.gold } : { border: `2px solid ${UI.fill}` }) : { border: `2px dashed ${UI.chip}` };
            return <span key={i} style={{ flex: 1, display: "flex", justifyContent: "center" }}><span style={{ width: 18, height: 18, borderRadius: 9, boxSizing: "border-box", ...st }} /></span>;
          })}
        </div>
        <div style={{ display: "flex", alignItems: "center", marginTop: 6 }}>
          <span style={{ width: 52, fontSize: UI.fs.xs, color: UI.muted }}>{prevWeekName(weekOffset)}</span>
          {weeklyReport.lw.daily.map((d, i) => {
            const has = d.has && (field === "eHit" || d.hasMeal !== false);
            return (
            <span key={i} style={{ flex: 1, display: "flex", justifyContent: "center" }}>
              <span style={{ width: 10, height: 10, borderRadius: 5, background: has ? (d[field] ? "rgba(212,175,55,0.5)" : UI.fill) : "transparent", border: has ? "none" : `1.5px dashed ${UI.chip}`, boxSizing: "border-box" }} />
            </span>
            );
          })}
        </div>
        <div style={{ textAlign: "right", fontSize: UI.fs.xs, color: UI.muted, marginTop: 4, ...NUM }}>{prevWeekName(weekOffset)} <span>{lastDays}/{lastN}</span></div>
      </div>
    );
  };

  const reportSection = (<>
    {/* 주차 고르기 — 화살표 + 최근 8주 점 */}
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <IconButton icon="left" label="이전 주" disabled={weekOffset <= -7} onClick={() => setWeekOffset(Math.max(-7, weekOffset - 1))} />
      <div style={{ flex: 1, minWidth: 0, textAlign: "center" }}>
        <div style={{ fontSize: UI.fs.base, fontWeight: 600, ...NUM }}>{weekName(weekOffset)} <span style={{ color: UI.muted, fontWeight: 400, fontSize: UI.fs.sm }}>{weeklyReport.weekLabel}</span></div>
        <div style={{ display: "flex", gap: 4, justifyContent: "center", marginTop: 6 }}>
          {weekHistory.map((w) => {
            const sel = w.offset === weekOffset;
            const bg = !w.hasData ? "transparent" : w.isInProgress ? UI.chip : gradeTone(w.grade.letter);
            return (
              <button key={w.offset} type="button" onClick={() => setWeekOffset(w.offset)} aria-pressed={sel}
                aria-label={`${w.dateRange} · ${w.isInProgress ? "진행 중" : w.grade.letter}`} title={`${w.dateRange} · ${w.isInProgress ? "진행 중" : w.grade.letter}`}
                style={{ flex: "0 1 28px", minWidth: 0, height: 28, padding: 0, border: "none", background: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <span data-week-dot style={weekDot}><span style={{ display: "block", width: "100%", height: "100%", borderRadius: "50%", boxSizing: "border-box", background: bg,
                  border: sel ? `2px solid ${UI.text}` : !w.hasData || w.isInProgress ? `1.5px dashed ${UI.fill}` : "none" }} /></span>
              </button>
            );
          })}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", maxWidth: 240, margin: "2px auto 0", fontSize: UI.fs.xs, color: UI.muted }}><span>7주 전</span><span>이번 주</span></div>
      </div>
      <IconButton icon="right" label="다음 주" disabled={weekOffset >= 0} onClick={() => setWeekOffset(Math.min(0, weekOffset + 1))} />
    </div>

    {/* 두 도장: 앞 주 확정 · 이 주(이번 주는 월요일 0시 공개) */}
    <Tile style={{ marginTop: 16, display: "flex", alignItems: "center", gap: 12 }}>
      <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
        <Stamp letter={weeklyReport.lw.n > 0 ? weeklyReport.lg.letter : "—"} size={56} dim={weeklyReport.lw.n === 0} />
        <span style={{ minWidth: 0 }}>
          <span style={{ fontSize: UI.fs.sm, color: UI.sub, display: "block" }}>{prevWeekName(weekOffset)}</span>
          <span style={{ fontSize: UI.fs.sm, ...NUM }}>{weeklyReport.lw.n > 0 ? `${weeklyReport.lw.n}일 기록` : "기록 없음"}</span>
        </span>
      </div>
      <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
        {weeklyReport.isComplete ? <Stamp letter={weeklyReport.tw.n > 0 ? weeklyReport.tg.letter : "—"} size={56} dim={weeklyReport.tw.n === 0} /> : <Stamp letter="?" size={56} dim />}
        <span style={{ minWidth: 0 }}>
          <span style={{ fontSize: UI.fs.sm, color: UI.sub, display: "block" }}>{weekName(weekOffset)}</span>
          <span style={{ fontSize: UI.fs.sm, ...NUM }}>
            {weekOffset === 0 && `진행 중 ${weeklyReport.dayIdx + 1}/7일`}
            {weeklyReport.isComplete && weeklyReport.tw.n > 0 && `완료 ${weeklyReport.tw.n}일`}
            {weeklyReport.isComplete && weeklyReport.tw.n === 0 && "기록 없음"}
          </span>
        </span>
      </div>
    </Tile>
    {weekOffset === 0 && <div style={{ textAlign: "center", marginTop: 8, fontSize: UI.fs.sm, color: UI.muted }}>이번 주 등급은 월요일 0시에 공개</div>}

    {/* 코칭 */}
    {weeklyReport.coaching && (
      <Tile style={{ marginTop: 12 }}>
        <div style={{ fontSize: UI.fs.sm, color: UI.gold, fontWeight: 600, marginBottom: 6 }}>{weekOffset === 0 ? (weeklyReport.showFinal ? "이번 주 코칭" : "중간 점검 코칭") : `${weekOffset === -1 ? "지난 주" : Math.abs(weekOffset) + "주 전"} 코칭`}</div>
        <div style={{ fontSize: UI.fs.base, color: UI.text, lineHeight: 1.7 }}>{weeklyReport.coaching}</div>
      </Tile>
    )}

    {/* 핵심 지표 달성률 */}
    <SectionHeader style={{ marginTop: 24 }} right={`${weekName(weekOffset)} · ${prevWeekName(weekOffset)} 비교`}>핵심 지표 달성률</SectionHeader>
    <Tile style={{ padding: "4px 20px 12px" }}>
      <div style={{ display: "flex", paddingLeft: 52, paddingTop: 12 }}>{["월", "화", "수", "목", "금", "토", "일"].map(l => <span key={l} style={{ flex: 1, textAlign: "center", fontSize: UI.fs.xs, color: UI.muted }}>{l}</span>)}</div>
      <MatrixRow label="단백질 목표 (그날 기준)" field="pHit" thisDays={weeklyReport.tw.pDays} lastDays={weeklyReport.lw.pDays} thisN={weeklyReport.tw.nMeal} lastN={weeklyReport.lw.nMeal} />
      <div style={{ height: 1, background: UI.line }} />
      <MatrixRow label={mode === "maintain" ? `섭취 목표 달성 (${targets.k}kcal + 운동100%)` : `섭취 목표 달성 (그날 기준${friend ? "" : ` · 휴식일 ${REST_K.toLocaleString()}`})`} field="dHit" thisDays={weeklyReport.tw.dDays} lastDays={weeklyReport.lw.dDays} thisN={weeklyReport.tw.nMeal} lastN={weeklyReport.lw.nMeal} />
      <div style={{ height: 1, background: UI.line }} />
      <MatrixRow label="운동 실행 (주 4회+ 목표)" field="eHit" thisDays={weeklyReport.tw.eDays} lastDays={weeklyReport.lw.eDays} thisN={weeklyReport.tw.n} lastN={weeklyReport.lw.n} />
      <div style={{ fontSize: UI.fs.xs, color: UI.muted, marginTop: 4 }}>금색 = 달성 · 빈 원 = 미달 · 점선 = 기록 없음·진행 중</div>
    </Tile>

    {/* 주간 평균 */}
    {weeklyReport.tw.n > 0 && (<>
      <SectionHeader style={{ marginTop: 24 }} right="하루 평균">주간 평균</SectionHeader>
      <div style={{ display: "flex", gap: 8 }}>
        {[
          { l: "단백질", v: weeklyReport.tw.avgP, u: "g", lv: weeklyReport.lw.avgP },
          { l: "칼로리", v: weeklyReport.tw.avgK, u: "kcal", lv: weeklyReport.lw.avgK },
          { l: "운동소모", v: weeklyReport.tw.avgEx, u: "kcal", lv: weeklyReport.lw.avgEx },
        ].map((x) => {
          const d = weeklyReport.lw.n > 0 ? x.v - x.lv : null;
          const good = d !== null && ((x.l === "칼로리" && d < 0) || (x.l !== "칼로리" && d > 0));
          return (
            <Tile key={x.l} style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: UI.fs.sm, color: UI.sub }}>{x.l}</div>
              <div style={{ fontSize: 18, fontWeight: 600, marginTop: 4, whiteSpace: "nowrap", ...NUM }}>{x.v.toLocaleString()}<span style={{ fontSize: UI.fs.xs, color: UI.muted, fontWeight: 400 }}> {x.u}</span></div>
              {d !== null && d !== 0 && <div style={{ fontSize: UI.fs.xs, marginTop: 4, color: good ? UI.gold : UI.muted, ...NUM }}>전주보다 {d > 0 ? "+" : "−"}{Math.abs(d).toLocaleString()}</div>}
            </Tile>
          );
        })}
      </div>
    </>)}

    {weeklyReport.tw.n === 0 && (
      <div style={{ textAlign: "center", padding: 32, color: UI.muted, fontSize: UI.fs.base }}>이번 주 기록이 아직 없습니다. 식단·운동을 기록해 보세요</div>
    )}
  </>);

  // ── 나의 인사이트 ──
  const numDot = (n, gold) => (
    <span style={{ width: 28, height: 28, borderRadius: 14, background: gold ? UI.gold : UI.chip, color: gold ? UI.bg : UI.text, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: UI.fs.md, fontWeight: 600, flexShrink: 0, ...NUM }}>{n}</span>
  );
  const rankRows = (items, valueOf) => items.map((it, i) => {
    const max = items[0].count || 1;
    return (
      <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 44, borderTop: i ? `1px solid ${UI.line}` : "none" }}>
        <span style={{ width: 20, fontSize: UI.fs.base, fontWeight: 600, color: i === 0 ? UI.gold : UI.muted, ...NUM }}>{i + 1}</span>
        <span style={{ flex: 1, fontSize: UI.fs.base, minWidth: 0 }}>{it.name}</span>
        <span style={{ width: 72, height: 8, borderRadius: 4, background: UI.chip, overflow: "hidden" }}><span style={{ display: "block", width: (it.count / max * 100) + "%", height: "100%", borderRadius: 4, background: i === 0 ? UI.gold : UI.fill }} /></span>
        <span style={{ width: 52, textAlign: "right", fontSize: UI.fs.sm, color: UI.sub, ...NUM }}>{valueOf(it)}</span>
      </div>
    );
  });
  const story = (n, title, body, last) => (
    <div style={{ display: "flex", gap: 12, paddingBottom: last ? 0 : 16 }}>
      {numDot(n)}
      <span style={{ flex: 1, minWidth: 0 }}><span style={{ fontSize: UI.fs.md, fontWeight: 600, display: "block", marginBottom: 4 }}>{title}</span><span style={{ fontSize: UI.fs.md, color: UI.sub, lineHeight: 1.6 }}>{body}</span></span>
    </div>
  );

  // 인사이트 탭을 열 때만 그린다 — 예전에는 안 보는 동안에도 아래 두 계산(패턴 분석·인사이트)이
  // 기록이 바뀔 때마다 돌았다(코드 검수 — 통계 숨은 계산).
  const insightSection = () => (<>
    {/* 분석 기간 — 버튼 4개(문서 §3-1: 슬라이더 대신) */}
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: UI.fs.sm, color: UI.sub, margin: "0 4px 8px" }}>
      <span>분석 기간</span>
      <span>{periodOptions[analysisPeriodIdx].hint}{patternAnalysis ? ` · ${patternAnalysis.weekCount}주 데이터 분석` : ""}</span>
    </div>
    <Seg label="분석 기간" h={32} value={analysisPeriodIdx} onPick={setAnalysisPeriodIdx} items={periodOptions.map(p => [p.idx, p.label])} />

    {patternAnalysis && (<>
      <SectionHeader style={{ marginTop: 24 }} right={`${patternAnalysis.period.label} 기준`}>패턴 분석</SectionHeader>
      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        {[{ k: "compare", l: "비교" }, { k: "food", l: "음식" }, { k: "exercise", l: "운동" }, { k: "formula", l: "공식" }].map(t => (
          <PillButton key={t.k} tone={analysisCategory === t.k ? "solid" : "soft"} size="sm" aria-pressed={analysisCategory === t.k} onClick={() => setAnalysisCategory(t.k)}
            style={{ flex: 1, height: 40, borderRadius: 20, color: analysisCategory === t.k ? UI.bg : UI.sub, fontWeight: analysisCategory === t.k ? 600 : 500 }}>{t.l}</PillButton>
        ))}
      </div>
      <Tile padding={20}>
        {analysisCategory === "compare" && (<>
          {story(1, "잘 빠진 주는?", <span style={{ display: "flex", gap: 8, marginTop: 4 }}>
            {[["최고", patternAnalysis.bestWeek, true], ["정체", patternAnalysis.worstWeek, false]].map(([l, w, best]) => (
              <span key={l} style={{ flex: 1, background: UI.chip, borderRadius: UI.radius.inner, padding: "10px 12px", display: "block", ...NUM }}>
                <span style={{ fontSize: UI.fs.xs, color: best ? UI.gold : UI.muted, display: "block" }}>{l}</span>
                <span style={{ fontSize: UI.fs.sm, color: UI.text, display: "block", marginTop: 2 }}>{w.weekStart.slice(5)} 주</span>
                <span style={{ fontSize: UI.fs.base, color: best ? UI.gold : UI.text, fontWeight: 600 }}>{w.fatDelta > 0 ? "+" : ""}{w.fatDelta.toFixed(1)}%</span>
              </span>
            ))}
          </span>)}
          {story(2, "식단 차이는?", <>
            {patternAnalysis.diff.proteinDelta > 0 ? `단백질 +${patternAnalysis.diff.proteinDelta}g/일 더 섭취` : `단백질 ${patternAnalysis.diff.proteinDelta}g/일 차이`}
            {patternAnalysis.diff.lateDelta < 0 && <><br />야식 {Math.abs(patternAnalysis.diff.lateDelta)}회/주 줄임</>}
          </>)}
          {story(3, "운동 차이는?", patternAnalysis.diff.exerciseDelta > 0 ? `운동 +${patternAnalysis.diff.exerciseDelta}회/주 더 실행` : `운동 ${patternAnalysis.diff.exerciseDelta}회/주 차이`)}
          <div style={{ borderRadius: 20, background: "rgba(212,175,55,0.1)", padding: 16, fontSize: UI.fs.base, lineHeight: 1.6 }}>
            <span style={{ color: UI.gold, fontWeight: 600 }}>핵심 포인트 </span>잘 빠진 주에는 단백질 평균 {patternAnalysis.formula.protein}g+, 운동 {patternAnalysis.formula.exercise}회/주를 유지했습니다.
          </div>
        </>)}

        {analysisCategory === "food" && (<>
          {patternAnalysis.goodFoods.length > 0 && (
            <div style={{ marginBottom: patternAnalysis.badFoods.length ? 16 : 0 }}>
              <div style={{ fontSize: UI.fs.md, fontWeight: 600, marginBottom: 4 }}>효과 있던 음식 TOP {patternAnalysis.goodFoods.length}</div>
              {rankRows(patternAnalysis.goodFoods, (f) => `${f.count}회`)}
            </div>
          )}
          {patternAnalysis.badFoods.length > 0 && (
            <div style={{ background: UI.chip, borderRadius: UI.radius.inner, padding: 16 }}>
              <div style={{ fontSize: UI.fs.md, color: UI.text, fontWeight: 600, marginBottom: 6 }}>주의 음식</div>
              <div style={{ fontSize: UI.fs.md, color: UI.sub, lineHeight: 1.7 }}>{patternAnalysis.badFoods.map(f => `${f.name} (${f.count}회)`).join(" · ")}</div>
              <div style={{ fontSize: UI.fs.xs, color: UI.muted, marginTop: 4 }}>정체된 주에 자주 등장한 음식</div>
            </div>
          )}
          {patternAnalysis.goodFoods.length === 0 && patternAnalysis.badFoods.length === 0 && (
            <div style={{ textAlign: "center", padding: 12, color: UI.muted, fontSize: UI.fs.md }}>분석할 음식 데이터가 부족합니다.</div>
          )}
        </>)}

        {analysisCategory === "exercise" && (patternAnalysis.goodExercises.length > 0 ? (<>
          <div style={{ fontSize: UI.fs.md, fontWeight: 600, marginBottom: 4 }}>골격근 증가에 효과적인 운동</div>
          {rankRows(patternAnalysis.goodExercises, (e) => `${e.weeklyAvg}회/주`)}
        </>) : (
          <div style={{ textAlign: "center", padding: 12, color: UI.muted, fontSize: UI.fs.md }}>분석할 운동 데이터가 부족합니다.</div>
        ))}

        {analysisCategory === "formula" && (<>
          <div style={{ fontSize: UI.fs.lg, color: UI.gold, fontWeight: 600, marginBottom: 8 }}>너의 황금 공식</div>
          {[
            ["단백질", `${patternAnalysis.formula.protein}g+/일`],
            ["운동", `${patternAnalysis.formula.exercise}회+/주`],
            ["야식", `${patternAnalysis.formula.lateAvoid.toFixed(1)}회/주 이하`],
            patternAnalysis.formula.topFood && ["추천 음식", patternAnalysis.formula.topFood],
            patternAnalysis.formula.topExercise && ["추천 운동", patternAnalysis.formula.topExercise],
          ].filter(Boolean).map(([l, v], i) => (
            <div key={l} style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 44, borderTop: i ? `1px solid ${UI.line}` : "none" }}>
              <span style={{ color: UI.gold, display: "flex" }}><Icon name="check" size={18} sw={2} /></span>
              <span style={{ flex: 1, fontSize: UI.fs.base, color: UI.sub }}>{l}</span>
              <span style={{ fontSize: UI.fs.base, fontWeight: 600, ...NUM }}>{v}</span>
            </div>
          ))}
          <div style={{ fontSize: UI.fs.xs, color: UI.muted, marginTop: 8, lineHeight: 1.5 }}>잘 빠진 주 {patternAnalysis.goodCount}개를 분석한 너만의 패턴입니다.</div>
        </>)}
      </Tile>
    </>)}

    {!patternAnalysis && (
      <Tile style={{ marginTop: 16, textAlign: "center", padding: 20 }}>
        <div style={{ fontSize: UI.fs.md, color: UI.sub, lineHeight: 1.6 }}>패턴 분석을 위해<br/>체성분 측정 4회 이상 + 식단/운동 데이터가 필요합니다.</div>
      </Tile>
    )}

    {/* 황금 패턴 */}
    {insights.golden && (<>
      <SectionHeader style={{ marginTop: 24 }} right={`전체 ${insights.golden.total}개 측정 기간 기반`}>당신의 황금 패턴</SectionHeader>
      <div style={{ fontSize: UI.fs.md, color: UI.sub, margin: "0 4px 8px" }}>체지방이 감소한 {insights.golden.count}개 기간의 공통점:</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {insights.golden.patterns.map((p, i) => (
          <Chip key={i} background={UI.tile} color={UI.text} style={{ height: 36, padding: "0 14px", fontSize: UI.fs.md }}>
            <span style={{ width: 8, height: 8, borderRadius: 4, background: UI.gold }} />{p}
          </Chip>
        ))}
      </div>
    </>)}

    {/* 이상치 감지 */}
    {insights.anomalies.length > 0 && (<>
      <SectionHeader style={{ marginTop: 24 }} right="평소와 크게 달랐던 날">최근 이상치 감지</SectionHeader>
      <Tile style={{ padding: "4px 20px" }}>
        {insights.anomalies.map((a, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 56, padding: "8px 0", borderTop: i ? `1px solid ${UI.line}` : "none" }}>
            <span style={{ width: 28, height: 28, borderRadius: 14, background: a.type === "warn" ? UI.chip : UI.gold, color: a.type === "warn" ? UI.warn : UI.bg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, fontSize: UI.fs.md, fontWeight: 700 }}>
              {a.type === "warn" ? "!" : <Icon name="check" size={16} sw={2.5} />}
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: UI.fs.base, ...NUM }}>{a.title}</div>
              <div style={{ fontSize: UI.fs.sm, color: UI.sub, marginTop: 2, ...NUM }}>{a.desc}</div>
            </div>
          </div>
        ))}
      </Tile>
    </>)}

    {/* 상관관계 발견 */}
    {insights.correlations.length > 0 && (<>
      <SectionHeader style={{ marginTop: 24 }} right="함께 움직인 것">상관관계 발견</SectionHeader>
      <Tile style={{ padding: "4px 20px" }}>
        {insights.correlations.map((c, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 56, padding: "8px 0", borderTop: i ? `1px solid ${UI.line}` : "none" }}>
            <span style={{ width: 10, height: 10, borderRadius: 5, background: i === 0 ? UI.gold : UI.fill, flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: UI.fs.base, ...NUM }}>{c.title}</div>
              <div style={{ fontSize: UI.fs.sm, color: UI.sub, marginTop: 2, ...NUM }}>{c.desc}</div>
            </div>
          </div>
        ))}
      </Tile>
    </>)}

    {/* 우선순위 액션 */}
    <SectionHeader style={{ marginTop: 24 }}>이번 주 우선순위 액션</SectionHeader>
    <Tile style={{ padding: "4px 20px" }}>
      {insights.actions.map((a, i) => (
        <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 52, padding: "6px 0", borderTop: i ? `1px solid ${UI.line}` : "none" }}>
          {numDot(i + 1, i === 0)}
          <span style={{ fontSize: UI.fs.base, lineHeight: 1.5 }}>{a}</span>
        </div>
      ))}
    </Tile>

    {/* 데이터 부족 안내 */}
    {!insights.golden && insights.anomalies.length === 0 && insights.correlations.length === 0 && (
      <div style={{ textAlign: "center", padding: 32, color: UI.muted, fontSize: UI.fs.md, lineHeight: 1.6 }}>체성분 측정 4회 이상 + 식단 기록 14일 이상이면<br/>의미 있는 인사이트가 생성됩니다.</div>
    )}
  </>);

  // ── 커뮤니티 ── (값·참고 데이터·문구는 그대로, 모양만)
  const communitySection = (() => {
    const thisWeekDates = getWeekDates(today(), 0);
    // 오늘은 미완성이므로 챌린지 달성률 계산에서 제외 (eHits 운동 챌린지도 동일)
    const pHits = thisWeekDates.filter(ds => {
      if (!isCompletedDay(ds)) return false;
      const dd = allDays[ds]; if (!dd || !dd.meals || !dd.meals.length) return false;
      const p = (dd.meals || []).reduce((s, ml) => s + ml.p * ml.serving, 0);
      return Math.round(p) >= dayTargets("cut", ds).p; // 그 날짜 목표 · 성적표와 같은 반올림(코드 검수 #10, #133 검수 3)
    }).length;
    const recorded = thisWeekDates.filter(ds => isCompletedDay(ds) && allDays[ds] && allDays[ds].meals && allDays[ds].meals.length > 0).length;
    const pct = recorded > 0 ? Math.round(pHits / recorded * 100) : 0;
    const eHits = thisWeekDates.filter(ds => {
      const dd = allDays[ds]; return dd && dd.exercises && dd.exercises.length > 0;
    }).length;
    const ePct = Math.round(Math.min(eHits / 4, 1) * 100);
    const board = [
      { name: "GymHero", pct: 100 },
      { name: "FitTracker", pct: 86 },
      { name: "HealthyDan", pct: 83 },
      { name: user?.name ? `나 (${user.name})` : "나", pct, me: true }, // #22 — 이름 고정 대신 프로필 이름
    ].sort((a, b) => b.pct - a.pct);

    // 나의 위치 (벤치마크) — 참고 데이터·구간 규칙 그대로
    let bench = null;
    if (latest) {
      const wt = latest.weight || (friend ? user.startWeight : 75);
      const refData = wt < 70 ? { label: "남성 60~70kg", avgFat: 21.5, avgMuscle: 30.2, avgP: 110, topExercises: ["런닝", "벤치프레스", "스쿼트", "풀업", "사이클"] }
        : wt < 80 ? { label: "남성 70~80kg", avgFat: 23.4, avgMuscle: 33.5, avgP: 128, topExercises: ["벤치프레스", "스쿼트", "데드리프트", "런닝", "랫풀다운"] }
        : { label: "남성 80~90kg", avgFat: 25.1, avgMuscle: 35.8, avgP: 142, topExercises: ["스쿼트", "벤치프레스", "데드리프트", "레그프레스", "런닝"] };
      const fatPct = latest.fatPct || 22;
      const fatRank = fatPct <= 15 ? "상위 10%" : fatPct <= 18 ? "상위 20%" : fatPct <= 22 ? "상위 35%" : fatPct <= 25 ? "상위 50%" : "하위 40%";
      const fatPos = Math.max(5, Math.min(95, 100 - ((fatPct - 10) / 25 * 100)));
      const weekP = (() => {
        // 오늘은 미완성이므로 평균에서 제외 → 완성된 최근 7일만
        // 식단을 적은 날만(#133 검수 2)
        const last7 = Object.entries(allDays).filter(([d, dd]) => isCompletedDay(d) && dd && (dd.meals || []).length).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 7);
        if (last7.length === 0) return 0;
        const total = last7.reduce((s, [, d]) => s + (d.meals || []).reduce((ms, ml) => ms + ml.p * ml.serving, 0), 0);
        return Math.round(total / last7.length);
      })();
      const pRank = weekP >= 180 ? "상위 10%" : weekP >= 150 ? "상위 25%" : weekP >= 120 ? "상위 40%" : weekP >= 90 ? "상위 60%" : "하위 30%";
      const pPos = Math.max(5, Math.min(95, (weekP - 60) / 160 * 100));
      bench = { refData, rows: [
        { l: "체지방률", v: `${fatPct}%`, rank: fatRank, pos: fatPos, band: [15, 35], ends: ["30%", "10%"], mid: "적정 15~22%", avg: `평균 ${refData.avgFat}%` },
        { l: "일평균 단백질", v: `${weekP}g`, rank: pRank, pos: pPos, band: [30, 30], ends: ["60g", "220g"], mid: "권장 120~180g", avg: `평균 ${refData.avgP}g` },
      ] };
    }

    return (<>
      <Tile padding={20}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: UI.fs.lg, fontWeight: 600 }}>이번 주 단백질 챌린지</div>
            <div style={{ fontSize: UI.fs.sm, color: UI.sub, marginTop: 4 }}>매일 단백질 {targets.p}g 이상 달성하기</div>
          </div>
          <Chip color={UI.bg} background={UI.gold}>참여 중</Chip>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 16, fontSize: UI.fs.sm, ...NUM }}>
          <span style={{ color: UI.sub }}>나의 달성률</span>
          <span style={{ color: pct >= 70 ? UI.gold : UI.text, fontWeight: 600 }}>{pct}% ({pHits}/{recorded}일)</span>
        </div>
        <div style={{ height: 12, background: UI.chip, borderRadius: 6, overflow: "hidden", marginTop: 8 }}><div style={{ width: pct + "%", height: "100%", background: UI.gold, borderRadius: 6, transition: `width 300ms ${UI.ease}` }} /></div>
        <div style={{ fontSize: UI.fs.sm, color: UI.sub, margin: "16px 0 4px" }}>리더보드 · 예시</div>
        {board.map((u, i) => (
          <div key={u.name} style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 44, ...NUM }}>
            {numDot(i + 1, i === 0)}
            <span style={{ flex: 1, minWidth: 0, fontSize: UI.fs.base, fontWeight: u.me ? 600 : 400, color: u.me ? UI.gold : UI.text }}>{u.name}</span>
            <span style={{ width: 80, height: 8, borderRadius: 4, background: UI.chip, overflow: "hidden" }}><span style={{ display: "block", width: `${u.pct}%`, height: "100%", borderRadius: 4, background: u.me ? UI.gold : UI.fill }} /></span>
            <span style={{ width: 40, textAlign: "right", fontSize: UI.fs.md }}>{u.pct}%</span>
          </div>
        ))}
      </Tile>

      <Tile padding={20} style={{ marginTop: 12, display: "flex", alignItems: "center", gap: 16 }}>
        <Ring value={eHits} max={4} size={72} stroke={8} color={ePct >= 75 ? UI.gold : UI.text} overColor={UI.gold} label={`운동 ${eHits}/4회`}>
          <span style={{ fontSize: 18, fontWeight: 600, ...NUM }}>{eHits}</span><span style={{ fontSize: UI.fs.xs, color: UI.muted }}>/ 4회</span>
        </Ring>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: UI.fs.lg, fontWeight: 600 }}>운동 습관 챌린지</span>
            <Chip>참여 중</Chip>
          </div>
          <div style={{ fontSize: UI.fs.sm, color: UI.sub, marginTop: 4 }}>이번 주 운동 4회 이상 실행</div>
          <div style={{ fontSize: UI.fs.sm, color: ePct >= 75 ? UI.gold : UI.text, marginTop: 4, ...NUM }}>{`진행률 ${eHits}/4회 (${ePct}%)`}</div>
        </div>
      </Tile>

      {bench && (<>
        <SectionHeader style={{ marginTop: 24 }} right={`${bench.refData.label} 기준 · 표준 참고 데이터`}>나의 위치</SectionHeader>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {bench.rows.map((r) => (
            <Tile key={r.l} padding={20}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, ...NUM }}>
                <span style={{ fontSize: UI.fs.md, color: UI.sub }}>{r.l}</span>
                <span><b style={{ fontSize: UI.fs.xl, fontWeight: 600 }}>{r.v}</b><span style={{ fontSize: UI.fs.sm, color: UI.gold }}> · {r.rank}</span></span>
              </div>
              <div style={{ position: "relative", height: 16, borderRadius: 8, background: UI.chip, marginTop: 16 }}>
                <span style={{ position: "absolute", left: `${r.band[0]}%`, width: `${r.band[1]}%`, height: "100%", borderRadius: 8, background: UI.fill }} />
                <span style={{ position: "absolute", top: -2, left: `${r.pos}%`, width: 20, height: 20, marginLeft: -10, borderRadius: 10, background: UI.gold, border: `3px solid ${UI.tile}`, boxSizing: "border-box", transition: `left 300ms ${UI.ease}` }} />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: UI.fs.xs, color: UI.muted, marginTop: 8, ...NUM }}><span>{r.ends[0]}</span><span style={{ color: UI.sub }}>{r.mid}</span><span>{r.ends[1]}</span></div>
              <div style={{ fontSize: UI.fs.xs, color: UI.muted, marginTop: 4, ...NUM }}>{r.avg} · 금색 점 = 나 · 밝은 칸 = {r.mid.split(" ")[0]}</div>
            </Tile>
          ))}
        </div>
        <SectionHeader style={{ marginTop: 24 }} right={bench.refData.label}>인기 운동 TOP 5</SectionHeader>
        <Tile style={{ padding: "4px 20px" }}>
          {bench.refData.topExercises.map((ex, i) => {
            const pcts = [78, 72, 65, 58, 45];
            return (
              <div key={ex} style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 48, borderTop: i ? `1px solid ${UI.line}` : "none" }}>
                <span style={{ width: 20, fontSize: UI.fs.base, fontWeight: 600, color: i === 0 ? UI.gold : UI.muted, ...NUM }}>{i + 1}</span>
                <span style={{ flex: 1, fontSize: UI.fs.base }}>{ex}</span>
                <span style={{ width: 80, height: 8, borderRadius: 4, background: UI.chip, overflow: "hidden" }}><span style={{ display: "block", width: pcts[i] + "%", height: "100%", borderRadius: 4, background: UI.fill }} /></span>
                <span style={{ width: 36, textAlign: "right", fontSize: UI.fs.sm, color: UI.sub, ...NUM }}>{pcts[i]}%</span>
              </div>
            );
          })}
        </Tile>
      </>)}

      {!latest && (
        <div style={{ textAlign: "center", padding: 32, color: UI.muted, fontSize: UI.fs.md, lineHeight: 1.6 }}>체성분 기록이 있으면<br/>나의 위치를 확인할 수 있습니다.</div>
      )}

      <div style={{ textAlign: "center", fontSize: UI.fs.xs, color: UI.muted, marginTop: 16, lineHeight: 1.6 }}>벤치마크는 성인 남성 표준 참고 데이터 기준입니다(성별 설정이 아직 없어요).<br/>챌린지 리더보드는 데모 데이터입니다.</div>
    </>);
  })();

  // 하위 탭 바 + 선택된 하위 탭 (주간 성적표 / 나의 인사이트 / 커뮤니티)
  const subTabsSection = (
    <>
      <div style={{ marginBottom: 20 }}>
        <Seg label="통계 보기" value={statsTab} onPick={setStatsTab} items={[["report", "주간 성적표"], ["insight", "나의 인사이트"], ...(noCommunity ? [] : [["community", "커뮤니티"]])]} />
      </div>
      {statsTab === "report" && reportSection}
      {statsTab === "insight" && insightSection()}
      {statsTab === "community" && communitySection}
    </>
  );

  // 가로: 2컬럼(왼쪽 도장·체성분 변화 / 오른쪽 하위 탭 전체) · 세로: 도장 → 체성분 변화 → 하위 탭
  // ⚠️ 트리 구조는 두 방향에서 동일 — 회전 시 자식 리마운트(상태 초기화)를 막기 위해
  //    방향별 트리 스왑 대신 컨테이너 스타일만 분기한다 (BodyTab과 동일 원칙).
  return (
    <div style={landscape ? { display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 24, alignItems: "start" } : undefined}>
      <div>{heroStamp}{summaryBanner}</div>
      <div>{subTabsSection}</div>
    </div>
  );
}
