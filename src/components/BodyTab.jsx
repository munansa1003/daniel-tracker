import { useState, useMemo, useEffect, useRef } from "react";
import store, { getCurrentUserId } from "../store.js";
import { postAI } from "../aiApi.js";
import { isCompletedDay, today } from "../utils.js";
import { bodyMetrics } from "../bodyMetrics.js";
import { isFriendPlan, friendBmr } from "../friendTargets.js";
import { checkSmmLbm, sampleTimeLabel, isEveningSample } from "../bodyDraft.js";
import { useLongPress } from "../hooks/useLongPress.js";
import { useOrientation } from "../hooks/useOrientation.js";
import { LongPressActionBar } from "./LongPressActionBar.jsx";
import { ProgressPhotos } from "./ProgressPhotos.jsx";
import { BodyTrendChart } from "./BodyTrendChart.jsx";
import { rollingAverage, changeSince, changeLabel, lastWindowCount } from "../bodyTrend.js";
import { UI, NUM } from "../theme.jsx";
import { Icon } from "./ui/Icon.jsx";
import { Tile } from "./ui/Tile.jsx";
import { PillButton, Chip } from "./ui/Pill.jsx";
import { SectionHeader } from "./ui/SectionHeader.jsx";
import { Sheet } from "./ui/Sheet.jsx";
import { FIELD, IconButton, FieldLabel } from "./ui/Field.jsx";
import { coachErrorText } from "../aiInput.js";
import { buildBodyEntry } from "../recordSafety.js";

const HISTORY_PAGE = 30; // 체성분 기록 목록을 펼칠 때 한 번에 더 보이는 개수(코드 검수 #13)

export function BodyTab({ bodyLog, addBody, date, onEditBody, onDeleteBody, user, goals, onSaveGoals, allDays, bodyDrafts = {}, onConfirmDraft, onDiscardDraft }) {
  const [w, setW] = useState("");
  const [m, setM] = useState("");
  const [fp, setFp] = useState("");
  const [sc, setSc] = useState("");
  const [showForm, setShowForm] = useState(false);
  // 보는 날짜가 바뀌면(자정 넘김 자동 이동 포함) 열어 둔 입력·수정 창을 닫는다 — 그대로 두면 연 날의 값이
  // 새 날에 저장되고, 빈 칸은 새 날에 기존 값이 없어 0이 됐다(교차 검수 #131 재검수 10·13).
  const formDateRef = useRef(date);
  useEffect(() => {
    if (formDateRef.current === date) return;
    formDateRef.current = date;
    setShowForm(false); setEditDate(null);
    setW(""); setM(""); setFp(""); setSc("");
  }, [date]);
  const [draftIn, setDraftIn] = useState({}); // 초안별 확정 입력 {date: {m, sc}} — 프리필 주입 없음(열린 폼 덮어쓰기 금지)
  // 고치는 기록은 **날짜**로 기억한다 — 예전에는 목록 위치(번호)로 기억해, 고치는 사이 새 기록이 동기화되면
  // 번호가 밀려 다른 날짜 기록을 덮었다(#133 교차 검수 9)
  const [editDate, setEditDate] = useState(null);
  // 고치던 기록이 동기화로 지워지면 창이 말없이 닫혔다 — 알리고 닫는다(#133 재검수 2차 10)
  useEffect(() => {
    if (editDate === null || bodyLog.some(b => b.date === editDate)) return;
    setEditDate(null);
    try { window.alert?.("고치던 기록이 다른 기기에서 지워졌어요. 다시 확인해 주세요."); } catch { /* 알림 창 없음 */ }
  }, [bodyLog, editDate]);
  const [ew, setEw] = useState("");
  const [em, setEm] = useState("");
  const [efp, setEfp] = useState("");
  const [esc, setEsc] = useState("");
  const _cachedCoach = useMemo(() => {
    try { const uid = getCurrentUserId(); return JSON.parse(localStorage.getItem("dt_" + uid + "_body-coaching") || "null"); } catch { return null; }
  }, []);
  const [coaching, setCoaching] = useState(_cachedCoach?.text || "");
  const [coachDate, setCoachDate] = useState(_cachedCoach?.latestDate || "");
  const [coachLoading, setCoachLoading] = useState(false);
  // 코칭 요청이 실패했을 때 한 줄 안내(예전에는 아무 말 없이 버튼만 다시 보였다 — 감사 #124 F8)
  const [coachError, setCoachError] = useState("");
  const [showCoachToast, setShowCoachToast] = useState(false);
  const [toastChanges, setToastChanges] = useState(null);
  const [chartTab, setChartTab] = useState("weight");
  const [chartPeriod, setChartPeriod] = useState(30); // 7 | 30 | 90 | 9999(전체) — 날짜(일) 기준
  const [showAllHistory, setShowAllHistory] = useState(false);
  // 펼쳤을 때 보이는 개수 — 30건씩 늘린다. 예전에는 "전체 보기"가 30건에서 멈춰 그보다 옛 기록은
  // 이 목록에서 고치거나 지울 수 없었다(코드 검수 #13).
  const [histLimit, setHistLimit] = useState(HISTORY_PAGE);
  const lpBody = useLongPress(400);
  const landscape = useOrientation();

  // 변화 감지 시 토스트 표시 (자동 AI 호출 대신)
  const checkAndShowToast = (newBodyLog) => {
    if (newBodyLog.length < 10) return;
    const sorted = [...newBodyLog].sort((a, b) => a.date.localeCompare(b.date));
    const recent7 = sorted.slice(-7);
    const prev7 = sorted.slice(-14, -7);
    if (prev7.length < 5 || recent7.length < 5) return;

    const avg = (arr, key) => arr.reduce((s, v) => s + (v[key] || 0), 0) / arr.length;
    const rW = avg(recent7, "weight"), pW = avg(prev7, "weight");
    const rM = avg(recent7, "muscle"), pM = avg(prev7, "muscle");
    const rF = avg(recent7, "fatPct"), pF = avg(prev7, "fatPct");

    const dW = Math.round((rW - pW) * 10) / 10;
    const dM = Math.round((rM - pM) * 10) / 10;
    const dF = Math.round((rF - pF) * 10) / 10;

    const thresholds = { weight: 0.5, muscle: 0.3, fatPct: 0.7 };
    const changes = [];
    if (Math.abs(dW) >= thresholds.weight) changes.push({ label: "체중", val: dW, unit: "kg" });
    if (Math.abs(dM) >= thresholds.muscle) changes.push({ label: "골격근", val: dM, unit: "kg" });
    if (Math.abs(dF) >= thresholds.fatPct) changes.push({ label: "체지방률", val: dF, unit: "%" });

    if (changes.length > 0) {
      setToastChanges(changes);
      setShowCoachToast(true);
    }
  };

  const existing = bodyLog.find(b => b.date === date);
  const latest = bodyLog[bodyLog.length - 1];
  const prev = bodyLog.length >= 2 ? bodyLog[bodyLog.length - 2] : null;
  const ht = user?.height || 175;
  const age = user?.age || 35;

  // 체성분 파생 지표 — 순수 함수로 추출됨(bodyMetrics.js), 골든셋이 값을 고정
  const { bmi, bmr: maleBmr, fatMass, leanMass, weightAdj, stdWeight, stdMuscle, stdFatPct, dW, dM, dF, dS } =
    bodyMetrics(latest, prev, { height: ht, age });
  // bodyMetrics 의 기초대사는 남성용 식이다 — 친구는 목표 계산과 같은(성별을 넣은) 값을 보여 준다
  const bmr = latest && isFriendPlan(user) ? Math.round(friendBmr(latest.weight, user)) : maleBmr;

  // 차트 데이터 — 기간(일) 기준 필터 + 날짜 비례 X축(ts: epoch ms)
  const chartData = useMemo(() => {
    let rows = bodyLog;
    if (chartPeriod < 9999 && bodyLog.length > 0) {
      const lastDate = bodyLog[bodyLog.length - 1].date;
      const from = new Date(lastDate);
      from.setDate(from.getDate() - chartPeriod);
      const fromStr = from.toISOString().slice(0, 10);
      rows = bodyLog.filter(b => b.date >= fromStr);
    }
    return rows.map(b => ({
      d: b.date.slice(5),
      ts: new Date(b.date).getTime(),
      weight: b.weight,
      muscle: b.muscle,
      fatPct: b.fatPct,
      score: b.score || 0
    }));
  }, [bodyLog, chartPeriod]);

  const chartConfig = {
    weight: { key: "weight", label: "체중", unit: "kg", target: goals?.weight },
    muscle: { key: "muscle", label: "골격근", unit: "kg", target: goals?.muscle },
    fatPct: { key: "fatPct", label: "체지방", unit: "%", target: goals?.fatPct }
  };
  const cc = chartConfig[chartTab];

  const chartStats = useMemo(() => {
    if (chartData.length === 0) return null;
    const vals = chartData.map(d => d[cc.key]).filter(v => v > 0);
    if (vals.length === 0) return null;
    return { max: Math.max(...vals), min: Math.min(...vals), avg: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length * 10) / 10 };
  }, [chartData, cc.key]);

  // 측정 사이 식단/운동 요약
  // 오늘 체성분을 측정한 경우(latest.date===오늘) 오늘 partial 데이터가 평균을 왜곡하므로 제외
  // 이 요약은 AI 체성분 코칭 API 입력으로도 사용되므로 정확도/비용 모두 영향
  const periodSummary = useMemo(() => {
    if (!prev || !latest || !allDays) return null;
    const entries = Object.entries(allDays).filter(([d]) => d > prev.date && d <= latest.date && isCompletedDay(d));
    if (entries.length === 0) return null;
    let totalP = 0, totalK = 0, totalEx = 0, exDays = 0, mealDays = 0;
    entries.forEach(([, d]) => {
      // 식단을 안 적은 날(운동만 들어온 날)은 섭취 평균에서 뺀다 — 0kcal 로 들어가 평균을 끌어내리고
      // AI 코칭에도 그 값이 갔다(코드 검수 #11). 운동 평균은 예전처럼 전체 날 기준.
      if ((d.meals || []).length) mealDays++;
      (d.meals || []).forEach(ml => { totalP += ml.p * ml.serving; totalK += ml.k * ml.serving; });
      const dayEx = (d.exercises || []).reduce((s, e) => s + (e.kcal || 0), 0);
      totalEx += dayEx; if (dayEx > 0) exDays++;
    });
    const days = entries.length;
    return { days, mealDays, avgP: mealDays ? Math.round(totalP / mealDays) : 0, avgK: mealDays ? Math.round(totalK / mealDays) : 0, totalSessions: exDays, avgBurn: Math.round(totalEx / days), weeklyEx: Math.round(exDays / (days / 7) * 10) / 10 };
  }, [prev, latest, allDays]);

  const fetchCoaching = async (current, previous) => {
    const uid = getCurrentUserId();
    setCoachLoading(true); setCoaching(""); setCoachError("");
    try {
      const res = await postAI("/api/analyze-body", {
          current: { weight: current.weight, muscle: current.muscle, fatPct: current.fatPct, score: current.score },
          previous: previous ? { date: previous.date, weight: previous.weight, muscle: previous.muscle, fatPct: previous.fatPct } : null,
          dietSummary: periodSummary && periodSummary.mealDays ? { avgP: periodSummary.avgP, avgK: periodSummary.avgK, days: periodSummary.mealDays } : null,
          exerciseSummary: periodSummary ? { totalSessions: periodSummary.totalSessions, avgBurn: periodSummary.avgBurn } : null,
          goals: goals ? { weight: goals.weight, fatPct: goals.fatPct, muscle: goals.muscle } : null
      });
      const data = await res.json();
      if (data.success && data.coaching) {
        setCoaching(data.coaching);
        const latestDate = current.date || date;
        setCoachDate(latestDate);
        // 캐시 저장 (Firestore + localStorage)
        // 답을 기다리는 사이 계정이 바뀌었으면 새 계정에 적지 않는다
        (store.forUser ? store.forUser(uid) : store).set("body-coaching", { text: data.coaching, latestDate, savedAt: new Date().toISOString() });
      } else {
        setCoachError(coachErrorText(res.status, data.error));
      }
    } catch { setCoachError("네트워크 오류 — 온라인 상태를 확인하세요"); }
    setCoachLoading(false);
  };

  const handleSave = () => {
    if (!w) return;
    const entry = buildBodyEntry(date, bodyLog.find(b => b.date === date), w, m, fp, sc); // 빈 칸 = 그날 값 유지(코드 검수 #3)
    const newLog = [...bodyLog.filter(b => b.date !== date), entry].sort((a, b) => a.date.localeCompare(b.date));
    addBody(w, m, fp, sc);
    setW(""); setM(""); setFp(""); setSc(""); setShowForm(false);
    // 저장 후 변화 감지 → 토스트 표시
    setTimeout(() => checkAndShowToast(newLog), 300);
  };

  const startEdit = (idx) => {
    const b = bodyLog[bodyLog.length - 1 - idx];
    if (!b) return;
    setEditDate(b.date); setEw(String(b.weight)); setEm(String(b.muscle)); setEfp(String(b.fatPct)); setEsc(String(b.score || ""));
  };
  const saveEdit = () => {
    const realIdx = bodyLog.findIndex(b => b.date === editDate);
    if (realIdx < 0) { alert("고치던 기록이 다른 기기에서 지워졌어요. 다시 확인해 주세요."); setEditDate(null); return; }
    if (onEditBody && ew) onEditBody(realIdx, { weight: parseFloat(ew), muscle: parseFloat(em) || 0, fatPct: parseFloat(efp) || 0, score: parseInt(esc) || 0 });
    setEditDate(null);
  };
  // 삭제 — 꾹 누르기 액션바와 수정 폼 양쪽에서 부른다. displayIdx는 최신순 표시 인덱스라
  // 실제 인덱스로 되돌린다(displayHistory가 slice(-N).reverse()이므로 length-1-i로 일대일).
  // 수정 폼에서 부른 경우 삭제 후 그 인덱스가 다른 기록을 가리키므로 폼을 반드시 닫는다.
  // 자동 확정분을 지워도 클라우드가 되살리지 않는다(접수 도장 import:body-seen이 영구).
  const handleDelete = (displayIdx) => {
    const realIdx = bodyLog.length - 1 - displayIdx;
    const b = bodyLog[realIdx];
    if (!onDeleteBody || !b) return;
    if (!confirm(`${b.date} 체성분 기록(${b.weight}kg)을 삭제할까요?\n되돌릴 수 없습니다.`)) return;
    setEditDate(null);
    onDeleteBody(realIdx);
  };
  // 수정 창의 삭제 — 날짜로 찾는다(#133 검수 9)
  const handleDeleteDate = (d) => {
    const realIdx = bodyLog.findIndex(b => b.date === d);
    if (realIdx >= 0) handleDelete(bodyLog.length - 1 - realIdx);
  };


  const chgSign = (v) => v > 0 ? "+" + v : String(v);
  // 운영자가 아닌 계정은 목표를 스스로 정할 때까지 비워 둔다. 처음 누르면 지금 잰 값에서 한 칸 움직인다
  const isGuest = user?.isOwner === false;
  const goalUnset = (key) => isGuest && !(goals?.[key] > 0);
  const adjustGoal = (key, delta, start = 0) => { if (onSaveGoals && goals) { const v = Math.round(((goals[key] || start) + delta) * 10) / 10; if (v > 0) onSaveGoals({ ...goals, [key]: v }); } };

  const displayHistory = showAllHistory ? bodyLog.slice(-histLimit).reverse() : bodyLog.slice(-3).reverse();
  const moreHistory = showAllHistory ? Math.max(0, bodyLog.length - histLimit) : 0;

  // ── 완성 대기 초안 (인바디 자동 수신) ──
  // 선택 날짜와 무관하게 전부 노출 — 과거 초안이 비가시로 적체되지 않게. 확정된 날짜는
  // 병합 스윕 이전이라도 표시하지 않는다(이중 방어). 확정은 골격근 필수 — muscle:0 유입 차단.
  const pendingDrafts = useMemo(() =>
    Object.entries(bodyDrafts || {})
      .filter(([d]) => !bodyLog.some(b => b.date === d))
      .sort((a, b) => b[0].localeCompare(a[0])),
    [bodyDrafts, bodyLog]);

  // ── 7일 평균선(화면 표시용, bodyTrend.js) — 저장 값·bodyMetrics와 무관 ──
  const avgs = useMemo(() => rollingAverage(bodyLog, cc.key), [bodyLog, cc.key]);
  const lastAvg = avgs.length ? avgs[avgs.length - 1] : null;
  const avgCount = useMemo(() => lastWindowCount(bodyLog, cc.key), [bodyLog, cc.key]);
  const wkSince = changeSince(bodyLog, avgs);
  const wkChange = wkSince ? wkSince.diff : null;
  const wkLabel = wkSince ? changeLabel(wkSince.gap) : "지난주";
  const goodDir = chartTab === "muscle" ? 1 : -1; // 체중·체지방은 내려가는 쪽, 골격근은 올라가는 쪽이 목표 방향
  const wkGood = wkChange != null && wkChange !== 0 && Math.sign(wkChange) === goodDir;

  const warnBox = { background: "rgba(229,72,77,0.10)", borderRadius: UI.radius.inner, padding: "8px 12px", margin: "8px 0", fontSize: UI.fs.sm, color: UI.warn, lineHeight: 1.5 };
  const cellLabel = { fontSize: UI.fs.xs, color: UI.sub, margin: "0 4px 6px" };

  const draftCards = pendingDrafts.length > 0 && (
    <div>
      {pendingDrafts.map(([d, df]) => {
        const cur = draftIn[d] || { m: "", sc: "" };
        const setCur = (patch) => setDraftIn(prev => ({ ...prev, [d]: { ...cur, ...patch } }));
        const guard = checkSmmLbm(parseFloat(cur.m), df.lbm);
        const canConfirm = parseFloat(cur.m) > 0 && df.weight > 0;
        const evening = isEveningSample(df.sampleTs);
        return (
          <div key={d} style={{ border: `1.5px solid ${UI.gold}`, borderRadius: UI.radius.tile, padding: 20, marginBottom: 16 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <Chip color={UI.bg} background={UI.gold}>자동 수신</Chip>
              <span style={{ fontSize: UI.fs.sm, color: UI.sub, ...NUM }}>{d}</span>
              {/* 어느 시각 측정이 채택됐는지 — 확정 전에 판단할 수 있어야 한다(감사 R-03) */}
              {sampleTimeLabel(df.sampleTs) && (
                <span style={{ fontSize: UI.fs.sm, color: evening ? UI.warn : UI.sub, ...NUM }}>
                  {sampleTimeLabel(df.sampleTs)} 측정{evening ? " · 오후" : ""}
                </span>
              )}
            </div>
            <div style={{ fontSize: UI.fs.base, marginTop: 12, ...NUM }}>
              체중 <b>{df.weight > 0 ? df.weight : "—"}</b>kg · 체지방률 <b>{df.fatPct > 0 ? df.fatPct : "—"}</b>%
              {df.lbm > 0 && <span style={{ fontSize: UI.fs.sm, color: UI.muted }}> · 제지방 {df.lbm}kg</span>}
            </div>
            {df.muscle > 0 ? (
              // 클라우드 직수신으로 골격근까지 왔지만 LBM 비율 가드에 걸려 자동 확정이 보류된 초안 —
              // 수신값을 보여주고 사용자가 검토 후 입력·확정한다(가드는 차단이 아니라 승격 조건)
              <div style={warnBox}>
                수신된 골격근 {df.muscle}kg{df.score > 0 ? ` · 점수 ${df.score}` : ""} — 제지방 대비 비율이 평소 범위 밖이라 자동 확정 보류. 값을 확인하고 아래에 입력해 확정하세요
              </div>
            ) : (
              <div style={{ fontSize: UI.fs.sm, color: UI.muted, margin: "4px 0 12px" }}>체중·체지방률 자동 수신됨 — 골격근·점수 입력하면 확정</div>
            )}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <input type="number" inputMode="decimal" step="0.1" placeholder="골격근량 (kg)" aria-label="골격근량 (kg)" value={cur.m} onChange={e => setCur({ m: e.target.value })} style={{ ...FIELD, height: 44, fontSize: UI.fs.base, padding: "0 16px" }} />
              <input type="number" inputMode="numeric" step="1" placeholder="인바디 점수" aria-label="인바디 점수" value={cur.sc} onChange={e => setCur({ sc: e.target.value })} style={{ ...FIELD, height: 44, fontSize: UI.fs.base, padding: "0 16px" }} />
            </div>
            {guard.warn && (
              <div style={warnBox}>
                골격근/제지방 비율 {guard.ratio} — 보통 0.53~0.61 범위입니다. 입력값을 확인하세요 (저장은 가능)
              </div>
            )}
            {!(df.weight > 0) && (
              <div style={{ fontSize: UI.fs.sm, color: UI.warn, marginTop: 8 }}>체중이 없는 초안 — 아래 수동 기록을 사용하세요</div>
            )}
            {/* 버리기 — 확정 말고는 초안을 치울 방법이 없어 잘못 도착한 측정(옷 입고 잰 값 등)이
                30일 보존 기한까지 카드에 남던 구멍을 막는다. bodylog는 건드리지 않는다. */}
            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <PillButton tone="soft" style={{ flex: 1, color: UI.sub }}
                onClick={() => { if (onDiscardDraft && confirm(`${d} 자동 수신 초안을 버릴까요?\n같은 측정은 다시 도착하지 않습니다.`)) { onDiscardDraft(d); setDraftIn(prev => { const n = { ...prev }; delete n[d]; return n; }); } }}>
                버리기
              </PillButton>
              <PillButton tone="gold" disabled={!canConfirm} style={{ flex: 2, opacity: canConfirm ? 1 : 0.4, cursor: canConfirm ? "pointer" : "not-allowed" }}
                onClick={() => { if (canConfirm && onConfirmDraft) { onConfirmDraft(d, cur.m, cur.sc); setDraftIn(prev => { const n = { ...prev }; delete n[d]; return n; }); } }}>
                확정 (잠금)
              </PillButton>
            </div>
          </div>
        );
      })}
    </div>
  );

  // ── 측정 적기(시트) ──
  // 기록이 0건이면 시작 버튼, 있으면 주인공 아래 "오늘 측정 적기"(이미 있으면 "다시 적기")
  const startButton = !showForm && !latest && (
    <PillButton tone="gold" onClick={() => setShowForm(true)} style={{ width: "100%", marginBottom: 16 }}>
      <Icon name="plus" sw={2} />체성분 기록 시작
    </PillButton>
  );

  const formCard = (
    <Sheet open={showForm} onClose={() => setShowForm(false)} title="체성분 기록">
      <div style={{ fontSize: UI.fs.sm, color: UI.sub, margin: "-8px 4px 8px", ...NUM }}>{date}</div>
      {existing && <div style={{ background: UI.chip, borderRadius: UI.radius.inner, padding: "10px 14px", fontSize: UI.fs.sm, color: UI.sub, ...NUM }}>기존: {existing.weight}kg · {existing.muscle}kg · {existing.fatPct}% · {existing.score || "-"}점<br />체중은 꼭 적어 주세요. 나머지 비운 칸은 기존 값 그대로 둬요</div>}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 8 }}>
        {[["체중 (kg)", w, setW, "0.1", existing?.weight], ["골격근량 (kg)", m, setM, "0.1", existing?.muscle], ["체지방률 (%)", fp, setFp, "0.1", existing?.fatPct], ["인바디 점수", sc, setSc, "1", existing?.score]].map(([l, v, set, step, keep]) => (
          <div key={l}>
            <FieldLabel style={{ margin: "12px 4px 6px" }}>{l}</FieldLabel>
            <input type="number" inputMode="decimal" step={step} placeholder={keep ? String(keep) : "0"} aria-label={l} value={v} onChange={e => set(e.target.value)} style={{ ...FIELD, textAlign: "center", fontSize: 18, ...NUM }} />
          </div>
        ))}
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 24 }}>
        <PillButton tone="soft" onClick={() => setShowForm(false)} style={{ flex: 1, color: UI.sub }}>취소</PillButton>
        <PillButton tone="gold" onClick={handleSave} disabled={!w} style={{ flex: 2, opacity: w ? 1 : 0.4, cursor: w ? "pointer" : "not-allowed" }}>저장</PillButton>
      </div>
    </Sheet>
  );

  // 변화 감지 알림 → 코칭
  const toastCard = showCoachToast && toastChanges && (
    <Tile style={{ marginBottom: 16, display: "flex", alignItems: "center", gap: 12 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: UI.fs.md, color: UI.gold, fontWeight: 600 }}>유의미한 변화 감지!</div>
        <div style={{ fontSize: UI.fs.sm, color: UI.sub, marginTop: 4, ...NUM }}>{toastChanges.map(c => `${c.label} ${c.val > 0 ? "+" : ""}${c.val}${c.unit}`).join(", ")} (7일 기준)</div>
      </div>
      {!isGuest && <PillButton tone="gold" size="sm" onClick={() => { if (latest) { fetchCoaching(latest, prev); setShowCoachToast(false); } }}>코칭 받기</PillButton>}
      <PillButton tone="ghost" size="sm" onClick={() => setShowCoachToast(false)}>닫기</PillButton>
    </Tile>
  );

  // ── 주인공: 7일 평균 큰 숫자 + 굵은 금색 평균선 ──
  const metrics = [
    { key: "weight", label: "체중", unit: "kg", d: dW },
    { key: "muscle", label: "골격근", unit: "kg", d: dM },
    { key: "fatPct", label: "체지방", unit: "%", d: dF },
  ];
  const segWrap = { display: "flex", gap: 4, background: UI.chip, borderRadius: 26, padding: 4 };
  const segBtn = (on, h) => ({ flex: 1, minHeight: h, borderRadius: h / 2, borderTop: "none", borderRight: "none", borderBottom: "none", borderLeft: "none", fontFamily: "inherit", cursor: "pointer", background: on ? UI.text : "transparent", color: on ? UI.bg : UI.sub, ...NUM });
  const heroValue = lastAvg != null ? lastAvg.toFixed(1) : (latest && latest[cc.key] > 0 ? latest[cc.key] : "—");
  const summaryCard = latest && (
    <div style={{ marginBottom: 24 }}>
      {/* 지표 고르기 — 각 칸에 최신 측정값과 직전 측정 대비 변화 */}
      <div style={segWrap} role="group" aria-label="지표">
        {metrics.map((it) => {
          const on = chartTab === it.key;
          return (
            <button key={it.key} type="button" aria-pressed={on} onClick={() => setChartTab(it.key)} style={{ ...segBtn(on, 52), padding: "6px 4px" }}>
              <div style={{ fontSize: UI.fs.md, fontWeight: 600 }}>{it.label}</div>
              <div style={{ fontSize: UI.fs.xs, marginTop: 2, opacity: 0.8 }}>{latest[it.key]}{it.unit}{it.d !== null && it.d !== 0 ? ` · ${chgSign(it.d)}` : ""}</div>
            </button>
          );
        })}
      </div>
      <div style={{ textAlign: "center", margin: "24px 0 8px" }}>
        <div style={{ fontSize: UI.fs.sm, color: UI.muted }}>{/* 몇 번을 평균했는지 함께 — 1건이면 평균이 아니라 그 측정값(감사 #116 F3) */}{lastAvg != null && avgCount >= 2 ? `7일 평균 · ${avgCount}회` : "최근 측정"}</div>
        <div style={{ fontSize: UI.fs.mega, fontWeight: 400, letterSpacing: "-0.04em", lineHeight: 1.05, ...NUM }}>
          {heroValue}<span style={{ fontSize: 18, color: UI.muted, letterSpacing: 0 }}> {cc.unit}</span>
        </div>
        <div style={{ display: "flex", justifyContent: "center", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
          <Chip background={UI.tile} color={UI.text} style={{ height: 36, padding: "0 14px", fontSize: UI.fs.md, ...NUM }}>
            {latest.date === today() ? "오늘" : latest.date.slice(5).replace("-", ".")} 측정 {latest[cc.key] > 0 ? latest[cc.key] : "—"}{cc.unit}
          </Chip>
          {wkChange != null && (
            <Chip background={wkGood ? UI.gold : UI.tile} color={wkGood ? UI.bg : UI.text} style={{ height: 36, padding: "0 14px", fontSize: UI.fs.md, fontWeight: 600, ...NUM }}>
              {wkChange === 0 ? `${wkLabel}${wkLabel === "지난주" ? "와" : "과"} 같음` : `${wkLabel}보다 ${wkChange > 0 ? "+" : "−"}${Math.abs(wkChange)}${cc.unit}`}
            </Chip>
          )}
        </div>
      </div>
      {bodyLog.length >= 2 && (
        <>
          {/* 그림은 폭에 비례해 커지므로 가로 화면에서는 폭을 묶어 높이가 과하지 않게 한다 */}
          <div style={{ margin: "16px auto 12px", maxWidth: landscape ? 520 : undefined }}>
            <BodyTrendChart log={bodyLog} avgs={avgs} metricKey={cc.key} period={chartPeriod} goal={cc.target} unit={cc.unit} label={cc.label} height={170} />
          </div>
          {/* 기간 선택 */}
          <div style={segWrap} role="group" aria-label="기간">
            {[{ v: 7, l: "1주" }, { v: 30, l: "1개월" }, { v: 90, l: "3개월" }, { v: 9999, l: "전체" }].map(p => (
              <button key={p.v} type="button" aria-pressed={chartPeriod === p.v} onClick={() => setChartPeriod(p.v)} style={{ ...segBtn(chartPeriod === p.v, 32), fontSize: UI.fs.sm, fontWeight: 500 }}>{p.l}</button>
            ))}
          </div>
          <div style={{ fontSize: UI.fs.xs, color: UI.muted, marginTop: 12, textAlign: "center", lineHeight: 1.7, ...NUM }}>
            <div><span style={{ color: UI.gold }}>굵은 선</span> 7일 평균 · 작은 점 그날 측정값</div>
            {chartStats && <div>최고 {chartStats.max} · 최저 {chartStats.min} · 평균 {chartStats.avg}{cc.unit}</div>}
          </div>
        </>
      )}
      {/* 오늘 측정 적기 — 오늘 기록이 이미 있으면 다시 적기(덮어쓰기) */}
      {!showForm && (
        <PillButton tone={existing ? "soft" : "gold"} onClick={() => setShowForm(true)} style={{ width: "100%", marginTop: 20 }}>
          <Icon name={existing ? "pencil" : "plus"} sw={2} />{existing ? `${date} 기록 다시 적기` : `${date} 체성분 기록`}
        </PillButton>
      )}
      {/* 파생 지표 — 값은 bodyMetrics.js(골든셋 고정) 그대로 */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center", marginTop: 16 }}>
        {[
          ["점수", `${latest.score || "—"}점`, dS !== null && dS !== 0 ? chgSign(dS) : null],
          ["BMI", bmi],
          ["기초대사", bmr.toLocaleString()],
          ["체지방량", `${fatMass}kg`],
          ["제지방량", `${leanMass}kg`],
          ["체중 조절", `${weightAdj > 0 ? "+" : ""}${weightAdj}kg`],
        ].map(([l, v, extra]) => (
          <Chip key={l} background={UI.tile} color={UI.sub} style={{ height: 36, padding: "0 14px", ...NUM }}>
            {l} <b style={{ color: l === "점수" ? UI.gold : UI.text, fontWeight: 600 }}>{v}</b>{extra && <span style={{ color: UI.muted }}>{extra}</span>}
          </Chip>
        ))}
      </div>
      <div style={{ fontSize: UI.fs.xs, color: UI.muted, textAlign: "center", marginTop: 8, ...NUM }}>{latest.date} 측정 기준 · 변화는 직전 측정 대비</div>
    </div>
  );

  // 목표 설정 + 구간 막대
  const goalCard = latest && goals && (
    <div style={{ marginBottom: 24 }}>
      <SectionHeader right="− + 로 목표 바꾸기">목표 설정</SectionHeader>
      <Tile style={{ padding: "4px 20px" }}>
        {[
          { key: "weight", label: "체중", unit: "kg", step: 0.5, min: 55, max: 100, zones: [{ to: 40, label: "정상" }, { to: 75, label: "과체중" }, { to: 100, label: "비만" }], dir: "down" },
          { key: "fatPct", label: "체지방", unit: "%", step: 0.5, min: 5, max: 35, zones: [{ to: 45, label: "적정" }, { to: 70, label: "경계" }, { to: 100, label: "과다" }], dir: "down" },
          { key: "muscle", label: "골격근", unit: "kg", step: 0.5, min: 25, max: 45, zones: [{ to: 30, label: "부족" }, { to: 55, label: "보통" }, { to: 100, label: "우수" }], dir: "up" }
        ].map((g, gi) => {
          const cur = latest[g.key] || 0;
          const tgt = goals[g.key] || 0;
          const unset = goalUnset(g.key);
          const start = unset ? cur || g.min : 0;
          const pctPos = (v) => Math.min(Math.max(((v - g.min) / (g.max - g.min)) * 100, 2), 98);
          const gap = g.dir === "down" ? Math.round((cur - tgt) * 10) / 10 : Math.round((tgt - cur) * 10) / 10;
          const reached = gap <= 0;
          // 좋은 구간일수록 밝은 칸 — 신호등 색 대신 한 가지 색의 밝기로
          const shades = g.dir === "up" ? ["#2c2925", "#39352f", UI.fill] : [UI.fill, "#39352f", "#2c2925"];
          let from = 0;
          return (
            <div key={g.key} style={{ padding: "16px 0", borderTop: gi ? `1px solid ${UI.line}` : "none" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <span style={NUM}>
                  <span style={{ fontSize: UI.fs.md, color: UI.sub }}>{g.label} </span>
                  <span style={{ fontSize: UI.fs.xl, fontWeight: 600 }}>{cur}</span>
                  <span style={{ fontSize: UI.fs.sm, color: UI.muted }}>{g.unit}</span>
                </span>
                <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: UI.fs.sm, color: UI.sub }}>
                  <IconButton icon="minus" label={`${g.label} 목표 낮추기`} size={36} onClick={() => adjustGoal(g.key, -g.step, start)} />
                  <span style={{ textAlign: "center", minWidth: 52, ...NUM }}>목표 <b style={{ color: UI.text, fontWeight: 600 }}>{unset ? "—" : tgt}</b></span>
                  <IconButton icon="plus" label={`${g.label} 목표 높이기`} size={36} onClick={() => adjustGoal(g.key, g.step, start)} />
                </span>
              </div>
              <div style={{ position: "relative", height: 16, marginTop: 12 }}>
                <div style={{ display: "flex", gap: 3, height: 16 }}>
                  {g.zones.map((z, zi) => { const wd = z.to - from; from = z.to; return <span key={zi} style={{ flex: wd, borderRadius: 8, background: shades[zi] }} />; })}
                </div>
                {!unset && <span style={{ position: "absolute", top: -4, left: `${pctPos(tgt)}%`, width: 3, height: 24, marginLeft: -1.5, borderRadius: 2, background: UI.text }} />}
                <span style={{ position: "absolute", top: -2, left: `${pctPos(cur)}%`, width: 20, height: 20, marginLeft: -10, borderRadius: 10, background: UI.gold, border: `3px solid ${UI.tile}`, boxSizing: "border-box" }} />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: UI.fs.xs, color: UI.muted, marginTop: 8 }}>
                <span>{g.zones.map(z => z.label).join(" · ")}</span>
                <span style={{ color: reached && !unset ? UI.gold : UI.sub, fontWeight: 500, ...NUM }}>
                  {unset ? "목표를 정해 주세요" : reached ? "✓ 달성!" : `${g.dir === "down" ? "-" : "+"}${gap}${g.unit} 남음`}
                </span>
              </div>
            </div>
          );
        })}
      </Tile>
    </div>
  );

  // AI 코칭 — 운영자에게만(요금이 운영자에게 나간다)
  const coachCard = latest && !isGuest && (
    <div style={{ marginBottom: 24 }}>
      <SectionHeader right={coachDate ? `${coachDate} 기준` : null}>AI 코칭</SectionHeader>
      <Tile padding={20}>
        {coachLoading
          ? <div style={{ fontSize: UI.fs.base, color: UI.muted }}>분석 중...</div>
          : coaching
            ? <>
                <div style={{ fontSize: UI.fs.base, color: UI.sub, lineHeight: 1.7 }}>{coaching}</div>
                <PillButton tone="ghost" size="sm" onClick={() => { if (latest) fetchCoaching(latest, prev); }} style={{ marginTop: 12, paddingLeft: 0 }}>다시 분석</PillButton>
              </>
            : <PillButton tone="soft" onClick={() => { if (latest) fetchCoaching(latest, prev); }} style={{ width: "100%", color: UI.gold }}>AI 체성분 분석</PillButton>
        }
        {!coachLoading && coachError && <div role="status" data-coach-error style={{ fontSize: UI.fs.sm, color: UI.warn, marginTop: 8, lineHeight: 1.5 }}>{coachError}</div>}
      </Tile>
    </div>
  );

  // 측정 사이 식단/운동 요약
  const periodCard = latest && periodSummary && (
    <div style={{ marginBottom: 24 }}>
      <SectionHeader>{`측정 사이 요약 (${periodSummary.days}일${periodSummary.mealDays < periodSummary.days ? ` · 식단 ${periodSummary.mealDays}일 평균` : ""})`}</SectionHeader>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        {[
          ["평균 단백질", periodSummary.avgP, "g/일"],
          ["평균 섭취", periodSummary.avgK.toLocaleString(), "kcal"],
          ["운동 빈도", `주 ${periodSummary.weeklyEx}`, "회"],
          ["일평균 소모", periodSummary.avgBurn, "kcal"],
        ].map(([l, v, u]) => (
          <Tile key={l}>
            <div style={{ fontSize: UI.fs.sm, color: UI.sub }}>{l}</div>
            <div style={{ fontSize: UI.fs.xl, fontWeight: 600, marginTop: 4, ...NUM }}>{v}<span style={{ fontSize: UI.fs.sm, color: UI.muted, fontWeight: 400 }}> {u}</span></div>
          </Tile>
        ))}
      </div>
    </div>
  );

  // 진행 사진 타임라인 (접힘, 펼칠 때 로드)
  const photosCard = <div style={{ marginBottom: 24 }}><ProgressPhotos date={date} bodyLog={bodyLog} /></div>;

  // 기록 고치기(시트) — 히스토리 줄을 누르면 열린다
  const editRow = editDate !== null ? (displayHistory.find(b => b.date === editDate) || bodyLog.find(b => b.date === editDate) || null) : null;
  const editGuard = editRow ? checkSmmLbm(parseFloat(em), editRow.lbm) : { warn: false };
  const editSheet = (
    <Sheet open={!!editRow} onClose={() => setEditDate(null)} title={editRow ? `${editRow.date} 수정` : ""}>
      {editRow && <>
        {sampleTimeLabel(editRow.sampleTs) && <div style={{ fontSize: UI.fs.sm, color: UI.sub, margin: "-8px 4px 4px", ...NUM }}>측정 시각 {sampleTimeLabel(editRow.sampleTs)}</div>}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          {[["체중", ew, setEw, "0.1"], ["골격근량", em, setEm, "0.1"], ["체지방률", efp, setEfp, "0.1"], ["점수", esc, setEsc, "1"]].map(([l, v, set, step]) => (
            <div key={l}>
              <FieldLabel style={{ margin: "12px 4px 6px" }}>{l}</FieldLabel>
              <input type="number" inputMode="decimal" step={step} placeholder="0" aria-label={l} value={v} onChange={e => set(e.target.value)} style={{ ...FIELD, textAlign: "center", fontSize: 18, ...NUM }} />
            </div>
          ))}
        </div>
        {/* LBM 오타 가드 — 자동 수신 레코드(lbm 보유)만 발동, 경고 전용(1.3) */}
        {editGuard.warn && <div style={warnBox}>골격근/제지방 비율 {editGuard.ratio} — 보통 0.53~0.61. 입력값을 확인하세요 (저장은 가능)</div>}
        {/* 삭제는 식사(EditMealForm)·운동(ExerciseSheet) 수정 창과 같은 자리.
            꾹 누르기 액션바에만 있으면 탭→수정 경로로 들어온 사용자가 영영 못 찾는다(실사용 신고). */}
        <div style={{ display: "flex", gap: 8, marginTop: 24 }}>
          <PillButton tone="soft" onClick={() => handleDeleteDate(editDate)} style={{ color: UI.warn }}>삭제</PillButton>
          <PillButton tone="soft" onClick={() => setEditDate(null)} style={{ flex: 1, color: UI.sub }}>취소</PillButton>
          <PillButton tone="gold" onClick={saveEdit} style={{ flex: 2 }}>저장</PillButton>
        </div>
      </>}
    </Sheet>
  );

  // 히스토리 (3건 + 전체보기)
  const historyCard = (
    <div>
      {/* 안내는 실제 도달 경로를 그대로 적는다 */}
      <SectionHeader right={bodyLog.length > 0 ? "탭하면 수정·삭제" : null}>{`기록 히스토리 (${bodyLog.length}건)`}</SectionHeader>
      <Tile style={{ padding: "4px 20px" }}>
        {bodyLog.length === 0 && <div style={{ fontSize: UI.fs.base, color: UI.muted, textAlign: "center", padding: 20 }}>체성분을 기록해보세요</div>}
        {displayHistory.map((b, i) => {
          const sel = lpBody.selectedIdx === i;
          const evening = isEveningSample(b.sampleTs);
          return (
            <div key={i} style={{ borderTop: i ? `1px solid ${UI.line}` : "none" }}>
              <div className={`dbp-lp-item ${sel ? "dbp-lp-selected" : ""}`} {...lpBody.bind(i)} onClick={() => { if (!lpBody.wasLongPress()) startEdit(i); }}
                style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 52, cursor: "pointer", borderRadius: sel ? 12 : 0, ...NUM }}>
                <span style={{ width: 44, fontSize: UI.fs.sm, color: UI.muted }}>{b.date.slice(5).replace("-", ".")}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: UI.fs.base }}>
                    {b.weight}kg · {b.muscle}kg · {b.fatPct}%
                    {b.source === "import" && <span title="자동 수신" style={{ fontSize: UI.fs.xs, color: UI.gold, marginLeft: 6 }}>🧬</span>}
                  </div>
                  {/* 측정 시각 — "하루 종일 최신 채택"이 된 뒤로는 그날 값이 아침 공복인지
                      저녁 비공복인지가 추세를 가른다. 저녁 값이 채택된 날은 눈에 띄게 표시한다
                      (2026-08 감사 R-03: 습관이 아침→저녁으로 한 번 바뀌면 적응형 보정이 400kcal대로 움직인다) */}
                  {sampleTimeLabel(b.sampleTs) && (
                    <div title={evening ? "오후 측정 — 공복이 아니면 추세가 흔들릴 수 있어요" : "측정 시각"} style={{ fontSize: UI.fs.xs, color: evening ? UI.warn : UI.muted, marginTop: 2 }}>
                      {sampleTimeLabel(b.sampleTs)} 측정{evening ? " · 오후" : ""}
                    </div>
                  )}
                </div>
                <span style={{ fontSize: UI.fs.md, color: UI.sub }}>{b.score || "—"}</span>
                <span style={{ color: UI.muted, display: "flex" }}><Icon name="right" size={16} /></span>
              </div>
              {sel && (
                <div style={{ marginBottom: 8 }}>
                  <LongPressActionBar onEdit={() => { lpBody.clear(); startEdit(i); }} onDelete={() => { lpBody.clear(); handleDelete(i); }} onCancel={lpBody.clear} />
                </div>
              )}
            </div>
          );
        })}
        {moreHistory > 0 && (
          <button type="button" onClick={() => setHistLimit(n => n + HISTORY_PAGE)}
            style={{ width: "100%", minHeight: UI.hit, background: "none", borderTop: `1px solid ${UI.line}`, borderRight: "none", borderBottom: "none", borderLeft: "none", color: UI.sub, fontSize: UI.fs.md, fontFamily: "inherit", cursor: "pointer" }}>
            {`${Math.min(HISTORY_PAGE, moreHistory)}건 더 보기 (남은 ${moreHistory}건)`}
          </button>
        )}
        {bodyLog.length > 3 && (
          <button type="button" onClick={() => { setShowAllHistory(!showAllHistory); setHistLimit(HISTORY_PAGE); setEditDate(null); lpBody.clear(); /* 길게 누르기 선택도 푼다(#133 검수 8) */ }}
            style={{ width: "100%", minHeight: UI.hit, background: "none", borderTop: `1px solid ${UI.line}`, borderRight: "none", borderBottom: "none", borderLeft: "none", color: UI.sub, fontSize: UI.fs.md, fontFamily: "inherit", cursor: "pointer" }}>
            {showAllHistory ? "접기" : `전체 보기 (${bodyLog.length}건)`}
          </button>
        )}
      </Tile>
    </div>
  );

  // 가로: 전폭(초안·시작·알림) → 전폭 주인공 → 2컬럼 [목표·AI코칭·진행사진 | 측정사이·히스토리]
  // ⚠️ 트리 구조(부모 체인)는 두 방향에서 동일하게 유지하고 CSS grid 배치로만 위치를 바꾼다.
  //    방향 분기로 트리를 통째로 스왑하면 회전 시 ProgressPhotos 등 자식 컴포넌트가
  //    리마운트되어 로컬 상태(펼침·뷰어·로드된 사진)가 초기화되기 때문. DOM 순서 = 세로 순서 고정.
  const cell = (col, row) => (landscape ? { gridColumn: col, gridRow: row } : undefined);
  return (
    <div style={landscape ? { display: "grid", gridTemplateColumns: "1fr 1fr", columnGap: 16, rowGap: 0, alignItems: "start" } : undefined}>
      <div style={cell("1 / -1", "1")}>
        {draftCards}
        {startButton}
        {toastCard}
      </div>
      <div style={cell("1 / -1", "2")}>{summaryCard}</div>
      <div style={cell("1", "3")}>{goalCard}</div>
      <div style={cell("1", "4")}>{coachCard}</div>
      <div style={cell("2", "3")}>{periodCard}</div>
      <div style={cell("1", "5")}>{photosCard}</div>
      <div style={cell("2", "4 / span 2")}>{historyCard}</div>
      {formCard}
      {editSheet}
    </div>
  );
}
