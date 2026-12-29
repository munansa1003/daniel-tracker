// 클로드 분석용 패키지 생성(순수) — CSV 원자료 대신 "지시문 + 맥락(목표·규칙·컨디션) + 집계"를
// 한 덩어리 마크다운으로 만들어, claude.ai에 붙여넣자마자 매달 같은 품질의 분석이 시작되게 한다.
// UI(복사/공유/저장)는 App 쪽 — 이 모듈은 문자열만 만든다(테스트 대상).
//
// 내결함성: 예상 밖 데이터(shape 오염)로 한 섹션이 죽어도 문서 전체가 비지 않도록
// 섹션별로 격리하고 "[생성 실패: 섹션명 — 원인]" 마커를 남긴다(일별 요약은 날짜 단위 격리).
// 실사용에서 "특정 날짜 이후 포함 시 빈 결과" 신고가 있었음 — 침묵 실패 금지 원칙.
import { aggregateDay, isCalOk, adjustForDate, exFeedback, effectiveDayMode, isRestStamp, REST_K } from "./utils.js";
import { isFriendPlan } from "./friendTargets.js";
import { dateInEvent, typeMeta } from "./healthEvents.js";
import { sampleTimeLabel, isEveningSample, earliestRuleApplies, EARLIEST_RULE_FROM } from "./bodyDraft.js";
import { fatMassOf } from "./bodyMetrics.js";
import { bodySummary, pickMorningDaily, fmtSigned, countNote } from "./bodySummary.js";
import { rollingAverage } from "./bodyTrend.js";
import { paceParts, hrText, kmText, kmShort, PARTS, readParts, readLifts, partsText, liftText } from "./exerciseDetail.js";

/* 유입 출처 표기 (2026-08 감사 R-04).
   체성분 레코드는 실제로 출처를 들고 있는데(auto·sampleTs·source) 이 문서에는 하나도
   실리지 않아, 다음 시즌 분석이 자동 측정과 손입력을 구분할 근거가 없었다. 백업은
   무손실인데 분석 계약만 전손이던 비대칭을 없앤다.
     auto:true            → 클라우드가 4종 실측으로 자동 확정한 값
     source:"import" 만   → 자동 수신분을 사용자가 확정·편집한 값(그 뒤로는 잠금)
     둘 다 없음           → 손입력 (표기 없음 — 과거 데이터 출력이 그대로 유지된다) */
const bodyProvenance = (b) => (b && b.auto ? " [자동확정]" : b && b.source === "import" ? " [자동수신]" : "");
const hasAutoBody = (list) => (list || []).some((b) => b && (b.auto || b.source === "import"));
// "그날 가장 이른 측정" 규칙(bodyDraft.EARLIEST_RULE_FROM~)이 적용되는 날의 기록이 이 글 기간에 있는가.
// 있을 때만 새 규칙 문구를 싣는다 — 그 전 기간만 다루는 글은 예전 문구 그대로(바이트 동일).
const hasEarliestRuleBody = (list) => (list || []).some((b) => b && earliestRuleApplies(b.date));
// "2026-12-08" → "2026-12-07" (새 규칙 시작 전날 — 예전 규칙 구간의 끝)
const dayBefore = (ds) => {
  const d = new Date(ds + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

export const EXPORT_VERSION = "v2.2";
// v2.2 (2026-12): 체성분 요약을 맨 앞에 · 일별 줄은 최근 4주만(그 전은 주간 요약) · 맨 앞 구성 안내 + 맨 끝 표시.
// 이유: 웹 리더(Claude WebFetch)가 앞 ~36,000자에서 잘라, 맨 끝 체성분 기록을 못 읽었다(2026-11-29 실측).
export const RECENT_DAYS = 28;
export const END_MARKER = "— 여기가 끝 (Body Plan 공유 글 끝) —";
const MS_DAY = 86400000;
const toDate = (ds) => new Date(ds + "T12:00:00");
const fmt = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
export const shiftDays = (ds, n) => { const d = toDate(ds); d.setDate(d.getDate() + n); return fmt(d); };
const errMsg = (e) => (e && e.message) || String(e);

export const PERIODS = [
  { key: "2w", label: "격주", days: 14 },
  { key: "1m", label: "1개월", days: 30 },
  { key: "3m", label: "3개월", days: 91 },
  { key: "all", label: "전체" },
  { key: "custom", label: "직접" },
];

// 기간 키 → {start, end}. all은 첫 기록일부터, custom은 호출측 지정.
export function resolvePeriod(periodKey, todayStr, allDays, custom) {
  if (periodKey === "custom" && custom?.start && custom?.end) {
    return custom.end < custom.start ? { start: custom.end, end: custom.start } : { ...custom };
  }
  if (periodKey === "all") {
    const first = Object.keys(allDays || {}).sort()[0] || todayStr;
    return { start: first, end: todayStr };
  }
  const p = PERIODS.find((x) => x.key === periodKey) || PERIODS[2];
  return { start: shiftDays(todayStr, -(p.days - 1)), end: todayStr };
}

// 기간 메타(패널 미리보기용): 기록일·체중·컨디션 건수 + 대략 크기
export function packageMeta(pkg, { allDays, bodyLog, healthEvents }, { start, end }) {
  const days = Object.keys(allDays || {}).filter((d) => d >= start && d <= end && (allDays[d]?.meals?.length || allDays[d]?.exercises?.length)).length;
  const weighs = (bodyLog || []).filter((b) => b && typeof b.date === "string" && b.date >= start && b.date <= end).length;
  const inRange = (healthEvents || []).filter((ev) => ev && typeof ev.start === "string" && ev.start <= end && (ev.end || end) >= start);
  // 사용자가 직접 쓴 문장(라벨·메모)이 몇 건이나 실리는지 — 공유 링크 경고를 구체적으로 쓰기 위해.
  // 컨디션은 부상·질병·복약처럼 민감한 내용이 적히는 칸이다.
  const condNotes = inRange.filter((ev) => (ev.label && String(ev.label).trim()) || (ev.note && String(ev.note).trim())).length;
  return { days, weighs, conds: inRange.length, condNotes, kb: Math.max(1, Math.round(pkg.length / 1024)) };
}

// 공유 링크 발급 직전에 보여줄 경고 — 감사 R-22.
// 링크는 **로그인 없이 열리는 URL**이고 패키지에는 컨디션 메모 같은 자유 서술이 그대로 실린다.
// 기존 안내는 "공유 시점 스냅샷이 저장됩니다"뿐이라, 무엇이 누구에게 보이는지가 빠져 있었다.
export function sharePrivacyNotice(meta) {
  const n = (meta && meta.condNotes) || 0;
  const base = "이 URL을 가진 사람은 누구나 로그인 없이 내용을 볼 수 있어요.";
  return n > 0
    ? `${base} 직접 쓴 컨디션 메모 ${n}건(부상·질병 등)도 그대로 실립니다.`
    : `${base} 기간 내 기록·체중·집계가 그대로 실립니다.`;
}

// 운동 유형 분류(키워드) — 종목↔체성분 연결 분석용. 미분류는 '기타'로 정직하게.
// 코어를 하체보다 먼저 검사(예: '행잉 레그 레이즈'는 코어).
const EX_CATS = [
  ["유산소", ["걷", "러닝", "런닝", "달리", "조깅", "자전거", "사이클", "수영", "축구", "풋살", "등산", "계단", "줄넘기", "인터벌", "유산소", "테니스", "배드민턴", "농구", "하이킹", "트레드밀"]],
  ["코어", ["코어", "플랭크", "복근", "크런치", "싯업", "레그 레이즈", "레그레이즈"]],
  ["하체", ["스쿼트", "런지", "레그", "데드리프트", "카프", "힙"]],
  ["상체", ["벤치", "푸시업", "팔굽", "풀업", "턱걸이", "로우", "숄더", "프레스", "이/삼두", "이두", "삼두", "컬", "랫", "델트", "체스트", "딥스"]],
  // 워치 자동 수신은 근력 세션을 "근력 운동" 한 덩어리로 보낸다 — 부위 정보가 없다.
  // 이 줄이 없던 동안 그 덩어리가 전부 '기타'로 떨어져, 주간 구성비 표가 상체/하체/코어
  // 0%를 출력했다("상·하체를 전혀 안 함"으로 읽힘 — 2026-08 감사 R-05).
  // **반드시 부위 키워드보다 뒤에 둔다**: "하체 근력"처럼 부위가 적힌 수동 기록은
  // 계속 그 부위로 잡히고, 부위를 알 수 없는 덩어리만 여기로 온다.
  ["근력", ["근력"]],
];
export function exCategory(name) {
  for (const [cat, kws] of EX_CATS) if (kws.some((k) => (name || "").includes(k))) return cat;
  return "기타";
}
// 근력 계열인지 — 부위가 적힌 이름(상체·하체·코어)도 근력이다
export const isStrength = (name) => ["근력", "상체", "하체", "코어"].includes(exCategory(name));

// 워치가 잰 값과 적은 부위·종목 — 있을 때만 " (5.12km, 6:05/km, 심박 148)", " (가슴·팔, 벤치프레스 60kg 10회 3세트, 심박 118)". 하나도 없으면 빈 글자라 옛 기록의 줄은 그대로다.
const detailNote = (e) => {
  const bits = [kmText(e) && `${Math.round(e.km * 100) / 100}km`, paceParts(e)?.short, partsText(e, "·"), ...readLifts(e).map((l) => liftText(l, " ")), hrText(e) && `심박 ${hrText(e)}`].filter(Boolean);
  return bits.length ? ` (${bits.join(", ")})` : "";
};

// opts.detail: true=정밀 상세본(끼니별 식단·운동 세션 포함), false=코치 요약본(기본 — 문서 비대화 방지)
export function buildAnalysisPackage(state, { start, end }, todayStr, opts = {}) {
  const detail = !!opts.detail;
  const L = [];
  // 섹션 격리 — 한 섹션의 예외가 문서 전체를 비우지 못하게. 실패는 마커로 가시화.
  const safe = (name, fn) => {
    try { fn(); }
    catch (e) { L.push(`[생성 실패: ${name} — ${errMsg(e)}]`); L.push(""); }
  };
  let recordedCount = 0;

  try {
    const { allDays = {}, bodyLog = [], goals = {}, user = {}, mode = "cut", targets = {}, targetsByMode = {}, dayTargets, appAdjust = 0, tdeeHistory = [], healthEvents = [] } = state || {};
    // 그 날짜 기준 목표 K. 앱이 만든 단일 출처(utils.makeDayTargets)를 받으면 그것을 쓰고,
    // 없으면 기존 산식으로 폴백한다(공유 뷰 샘플 등 옛 호출부 호환 — 감사 R-10).
    // 휴식일(rest)은 고정 프리셋 — 적응형 보정 무관하게 항상 1,675.
    // 친구 계산은 휴식일도 고정값이 아니라 평소 감량 목표라, 아래 줄에서 함께 구한다.
    const friend = isFriendPlan(user);
    const dayTargetK = (m, ds) => m === "rest" && !friend ? REST_K
      : dayTargets ? dayTargets(m, ds).k
      : ((targetsByMode[m] || targetsByMode.cut || targets).k || 0) - appAdjust + adjustForDate(tdeeHistory, ds);

    const totalDays = Math.round((toDate(end) - toDate(start)) / MS_DAY) + 1;
    const periodLabel = totalDays <= 15 ? "격주" : totalDays <= 32 ? "1개월" : totalDays <= 95 ? "3개월" : `${totalDays}일`;

    // 기간 내 수집 — shape 오염(문자열 아닌 date, null start 등)은 여기서 걸러 하류 예외를 줄인다
    const recorded = Object.keys(allDays).filter((d) => d >= start && d <= end)
      .filter((d) => (allDays[d]?.meals?.length || allDays[d]?.exercises?.length)).sort();
    recordedCount = recorded.length;
    const weighs = bodyLog.filter((b) => b && typeof b.date === "string" && b.date >= start && b.date <= end && b.weight > 0);
    const events = (healthEvents || []).filter((ev) => ev && typeof ev.start === "string" && ev.start <= end && (ev.end || end) >= start);

    // 최근 4주 경계 — 일별(상세) 줄은 이 날부터만, 그 전은 주간 요약으로 줄인다.
    const recentStart = shiftDays(end, -(RECENT_DAYS - 1)) > start ? shiftDays(end, -(RECENT_DAYS - 1)) : start;
    const olderDays = recorded.filter((d) => d < recentStart);

    L.push(`# Body Plan 분석 요청 (${start} ~ ${end}, ${periodLabel})`);
    // 구성 안내 — 글이 길면 웹 리더가 중간에서 자른다(Claude 웹 ~36,000자). 맨 끝 표시가
    // 안 보이면 잘린 것이라고 AI가 스스로 알 수 있게, 그리고 중요한 것부터 읽게 맨 앞에 순서를 적는다.
    // 실제로 실리는 절만 나열한다(감사 #122 F8 — 없는 컨디션·주간 요약을 안내하던 문제).
    const parts = ["체성분 요약", "프로필·규칙"];
    if (events.length) parts.push("컨디션");
    parts.push(olderDays.length ? "최근 4주 일별" : "일별");
    if (olderDays.length) parts.push("그 이전 주간 요약");
    parts.push("설정 이력·월별·운동·음식 집계", "체성분 전체 기록");
    L.push(`이 글의 구성: ${parts.join(" → ")} → 맨 끝 "${END_MARKER}". 이 끝 줄이 안 보이면 글이 잘린 것이니 잘렸다고 먼저 말해줘.`);
    L.push("");
    L.push("너는 나의 영양·운동 코치다. 아래 실측 데이터를 근거로 분석해줘.");
    L.push("1) 체성분(체지방량·골격근)과 체중 추세, 변곡점  2) 칼로리·단백질 준수율과 결과의 연결");
    L.push("3) 정체/급변 구간 원인 가설  4) 다음 2주 실행 조언 2~3개(구체적으로)");
    L.push("수치는 아래 데이터만 근거로 하고, 추측은 추측이라고 표시해줘.");
    L.push("");

    // 체성분 요약 — 맨 앞. 체중 하루 값보다 체성분 7일 평균과 주간 기울기가 진짜 지표다.
    // 앱 저장소(bodylog)는 하루 1건이다 — 같은 날 다시 재면 마지막 측정이 그날 값이 된다
    // (bodyDraft.js 잠금·갱신 규칙. 2026-12-08~ 날짜는 반대로 가장 이른 측정이 그날 값 —
    //  그 날의 기록이 기간에 있으면 문구도 그렇게 바뀐다). 그래서 "아침 값 고르기"는 실제 데이터에서는 거의 일어나지
    // 않는다(백업 병합 등으로 같은 날 2건이 생길 때만). 문구도 그 사실대로 적는다(감사 #122 F1).
    // 오후 측정은 고르지 않고 "(오후)"로 드러낸다.
    // 맨 뒤 "체성분 기록"은 지금처럼 모든 측정을 그대로 싣는다(원자료 보존).
    safe("체성분 요약", () => {
      L.push("## 체성분 요약 (먼저 읽을 것)");
      const sm = bodySummary(weighs, end, RECENT_DAYS, start);
      if (!sm) {
        L.push("(기간 내 측정 없음 — 측정 공백은 통제 공백이다. 추세 판단 불가)");
        L.push("");
        return;
      }
      // 소수 첫째 자리로 고정해 표기(74 → 74.0) — 열 맞춤과 "정수로 잰 값" 오해 방지
      const f1 = (v) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v.toFixed(1) : "—");
      const kg = (v) => (f1(v) === "—" ? "—" : `${f1(v)}kg`);
      const pct = (v) => (f1(v) === "—" ? "—" : `${f1(v)}%`);
      const b = sm.latest;
      const t = sampleTimeLabel(b.sampleTs);
      if (hasEarliestRuleBody(weighs)) {
        L.push(`(기준: 하루 1건 — 앱은 ${EARLIEST_RULE_FROM}부터 같은 날 여러 번 재면 가장 이른 측정을 그날 값으로 저장한다(아침에 재고 저녁에 또 재도 아침 값, 오후에만 잰 날은 그 값). 그 전 날은 마지막 측정이 그날 값(아침에 재고 저녁에 또 재면 저녁 값). 오후에 잰 값에는 \"(오후)\" 표시 · 7일 평균 = 그날 포함 앞 7일 측정값 평균 · 기울기 = 마지막 측정 앞 4주 측정의 직선 추세)`);
      } else {
        L.push("(기준: 하루 1건 — 앱은 같은 날 다시 재면 마지막 측정을 그날 값으로 저장한다(아침에 재고 저녁에 또 재면 저녁 값). 오후에 잰 값에는 \"(오후)\" 표시 · 7일 평균 = 그날 포함 앞 7일 측정값 평균 · 기울기 = 마지막 측정 앞 4주 측정의 직선 추세)");
      }
      const last = [`체중 ${kg(b.weight)}`];
      if (b.muscle > 0) last.push(`골격근 ${kg(b.muscle)}`);
      if (b.fatPct > 0) last.push(`체지방 ${pct(b.fatPct)} = ${kg(b.fatMass)}`);
      const lastEvening = isEveningSample(b.sampleTs) ? " (오후 측정 — 비공복이라 높게 나올 수 있음)" : "";
      L.push(`- 최근 측정: ${b.date}${t ? ` ${t}` : ""} · ${last.join(" · ")}${lastEvening}${sm.daysSinceLast > 0 ? ` (기간 끝 ${end}보다 ${sm.daysSinceLast}일 전)` : ""}`);
      L.push(`- 7일 평균(${b.date.slice(5)} 기준, 측정 ${sm.avgCount}건${countNote(sm.avgCount, sm.avgCountBy)}): 체중 ${kg(sm.avg7.weight)} · 골격근 ${kg(sm.avg7.muscle)} · 체지방률 ${pct(sm.avg7.fatPct)} · 체지방량 ${kg(sm.avg7.fatMass)}`);
      const ch = sm.change.weight || sm.change.fatMass || sm.change.muscle;
      if (ch) {
        const d = (c) => (c ? fmtSigned(c.diff) : "—");
        L.push(`- 7일 평균 변화(${ch.gap}일 전 측정과 비교${ch.gap > 13 ? " — 측정 공백 있음" : ""}): 체중 ${d(sm.change.weight)} · 골격근 ${d(sm.change.muscle)} · 체지방량 ${d(sm.change.fatMass)} (kg)`);
      } else {
        L.push("- 7일 평균 변화: 비교할 7일 이전 측정 없음");
      }
      const s = sm.slope;
      if (s.weight !== null || s.fatMass !== null || s.muscle !== null) {
        L.push(`- 주간 기울기(마지막 측정 앞 4주, 측정 ${sm.slopeCount}건${countNote(sm.slopeCount, sm.slopeCountBy)}, kg/주): 체중 ${fmtSigned(s.weight, 2)} · 골격근 ${fmtSigned(s.muscle, 2)} · 체지방량 ${fmtSigned(s.fatMass, 2)}`);
      } else {
        L.push("- 주간 기울기: 마지막 측정 앞 4주 측정이 부족(4건·14일 미만)해 계산하지 않음");
      }
      const gapLines = sm.gaps.slice(-5).map((g) => `${g.from.slice(2)}~${g.to.slice(2)} (${g.days}일)`);
      const more = sm.gaps.length > 5 ? ` 외 ${sm.gaps.length - 5}건` : "";
      L.push(`- 측정 공백(7일 이상 측정 없음): ${gapLines.length ? gapLines.join(" · ") + more : "없음"}${sm.daysSinceLast >= 7 ? ` · ⚠ 마지막 측정 뒤 ${sm.daysSinceLast}일째 측정 없음` : ""}`);
      if (sm.skipped > 0) {
        L.push(`- 형식이 깨진 기록 ${sm.skipped}건(날짜가 YYYY-MM-DD 아님·체중이 숫자 아님)은 요약 숫자에서 뺐다 — 맨 끝 "체성분 기록"에는 저장된 모양 그대로 있다`);
      }
      if (sm.dupDays > 0 || sm.eveningRecent > 0) {
        const notes = [];
        if (sm.dupDays > 0) notes.push(`기록에 같은 날 2건 이상인 날 ${sm.dupDays}일(백업 병합 등) → 요약은 그중 이른 측정`);
        if (sm.eveningRecent > 0) notes.push(`최근 4주 표에 오후 측정 ${sm.eveningRecent}건(비공복이라 높게 나올 수 있음, 줄 끝에 "(오후)")`);
        L.push(`- 측정 시각: ${notes.join(" · ")}`);
      }
      if (sm.recent.length) {
        L.push("");
        L.push(`### 최근 4주 인바디 (${recentStart.slice(5)}~${end.slice(5)}, 하루 1건 = 저장된 그날 값 · 오른쪽은 그날 기준 7일 평균)`);
        L.push("날짜   시각    체중  골격근  체지방%  체지방량 | 7일평균 체중  골격근  체지방량");
        const num = (v, w) => f1(v).padStart(w);
        for (const r of sm.recent) {
          const tm = sampleTimeLabel(r.sampleTs);
          L.push(`${r.date.slice(5)}  ${(tm || "--:--").padEnd(5)}   ${num(r.weight, 5)}  ${num(r.muscle, 5)}  ${num(r.fatPct, 6)}  ${num(r.fatMass, 7)}  | ${num(r.avgWeight, 11)}  ${num(r.avgMuscle, 6)}  ${num(r.avgFatMass, 7)}${bodyProvenance(r)}${r.evening ? " (오후)" : ""}`);
        }
      }
      L.push("");
    });

    // 프로필·규칙
    safe("내 프로필·규칙", () => {
      L.push("## 내 프로필·규칙 (앱 자동 첨부)");
      const lastW = weighs.length ? weighs[weighs.length - 1].weight : (bodyLog.length ? bodyLog[bodyLog.length - 1]?.weight : null);
      const deltaW = weighs.length >= 2 ? Math.round((weighs[weighs.length - 1].weight - weighs[0].weight) * 10) / 10 : null;
      L.push(`- 키 ${user.height || "?"}cm · 나이 ${user.age || "?"}${friend ? ` · ${user.sex === "f" ? "여성" : "남성"}` : ""}${lastW ? ` · 현재 ${lastW}kg` : ""}${deltaW !== null ? ` (기간 ${deltaW > 0 ? "+" : ""}${deltaW}kg)` : ""}${friend && !lastW ? ` · 가입 때 적은 체중 ${user.startWeight}kg` : ""}`);
      L.push(`- 모드: ${mode === "maintain" ? "유지(maintain)" : "감량(cut)"} · 목표 ${targets.k?.toLocaleString() || "?"}kcal · P${targets.p || "?"} C${targets.c || "?"} F${targets.f || "?"}`);
      L.push(`- 적응형 보정: ${appAdjust !== 0 ? `${appAdjust > 0 ? "+" : ""}${appAdjust}kcal 적용 중 (실측 TDEE 역산 기반)` : "없음(공식 그대로)"}`);
      L.push(`- 규칙: 운동 소모의 ${mode === "maintain" ? "100%" : "50%"}를 잔여칼로리에 반영 · ${user.isOwner === false ? "그만큼 그날 탄수화물 목표가 늘어남" : "운동일 탄수 보너스"}`);
      // 휴식일 규칙 줄은 기간 내 휴식일이 실제로 있을 때만 — 도장 없는 과거 데이터의
      // 내보내기 결과가 기능 도입 전과 바이트 단위로 동일하게 유지된다(R4 회귀 보장).
      if (recorded.some((d) => isRestStamp(allDays[d]))) {
        L.push(`- 휴식일(😴 표시): ${friend ? "평소 감량 목표 그대로" : "목표 1,675kcal 고정"} · 운동 반영 없음 (운동 300kcal 초과 기록 시 훈련일 기준으로 자동 복귀)`);
      }
      // 측정 규칙 — 시즌 1(아침 공복 1회 고정)과 시즌 2(하루 종일 최신 채택)는 다른 규칙이다.
      // 이 줄이 없으면 두 시즌의 체중 추세를 같은 기준으로 읽어 분석이 조용히 틀린다(감사 R-04·F③).
      // 자동 수신 레코드가 실제로 있는 기간에만 붙인다 — 손입력만 있던 과거 출력은 그대로.
      // 2026-12-08~ 시즌 3(그날 가장 이른 측정)이 기간에 있으면 구간을 나눠 적는다. 과거 구간 설명은 그대로.
      if (hasAutoBody(weighs) && hasEarliestRuleBody(weighs)) {
        L.push(`- 체성분 측정 규칙(${EARLIEST_RULE_FROM}~): 인바디 자동 수신 · **같은 날 여러 번 재면 가장 이른 측정(보통 아침)이 그 날 값** — 저녁에 다시 재도 안 바뀐다. 오후에만 잰 날은 그 값`);
        L.push(`  (2026-08-08~${dayBefore(EARLIEST_RULE_FROM)}에는 같은 날 여러 번 재면 마지막 측정이 그 날 값이었고, 그 전에는 오전 측정만 채택했다.`);
        L.push("   손으로 입력·고친 값은 자동 수신이 덮지 않는다. 아래 체성분 기록의 시각을 보고 아침 공복/저녁 비공복을 구분할 것 —");
        L.push("   저녁 측정이 섞이면 추세 기울기가 흔들려 유지칼로리 역산이 실제보다 낮게 나온다)");
      } else if (hasAutoBody(weighs)) {
        L.push("- 체성분 측정 규칙(2026-08-08~): 인바디 자동 수신 · **같은 날 여러 번 재면 마지막 측정이 그 날 값**");
        L.push("  (그 전에는 오전 측정만 채택했다. 아래 체성분 기록의 시각을 보고 아침 공복/저녁 비공복을 구분할 것 —");
        L.push("   저녁 측정이 섞이면 추세 기울기가 흔들려 유지칼로리 역산이 실제보다 낮게 나온다)");
      }
      L.push("- 아래 판정(✓/✗)은 그 날의 모드·보정 기준 적정 여부");
      L.push("");
    });

    // 컨디션
    safe("컨디션 이력", () => {
      if (!events.length) return;
      L.push("## 컨디션 이력 (분석 시 감안할 것)");
      for (const ev of [...events].sort((a, b) => a.start.localeCompare(b.start))) {
        const tm = typeMeta(ev.type);
        L.push(`- ${ev.start} ~ ${ev.end || "진행중"} ${ev.label || tm.name}(${tm.name})${ev.exclude ? " — 적응형 계산 제외 처리됨(이 기간 체중 급변은 비정상치)" : ""}${ev.note ? ` · ${ev.note}` : ""}`);
      }
      L.push("");
    });

    // 일별 판정 — 유효목표 병기 + 초과폭 + ≈ 플래그. 일별 줄(최근 4주)과 주간 요약(그 이전)이 같은 판정을 쓴다.
    // isCalOk와 동일 산식: round(섭취) ≤ 목표 + round(운동×반영률) — 표시값도 그 기준값 그대로
    const judgeDay = (ds) => {
      const day = allDays[ds];
      const a = aggregateDay(day);
      const dM = effectiveDayMode(day, a.ex, day.mode || "cut"); // 휴식일 도장(+운동 ≤300) → 고정 1,675
      const effTarget = dayTargetK(dM, ds) + Math.round(a.ex * exFeedback(dM));
      const judged = ds !== todayStr && a.k > 0;
      const ok = judged && isCalOk(a.k, a.ex, dayTargetK(dM, ds), dM);
      return { day, a, dM, effTarget, judged, ok };
    };

    // ④ 일별 요약 — 최근 4주만. 날짜 단위로 격리(오염된 하루가 뒤를 못 막게).
    // ≈ 비교는 기간 전체 기록일 순서로 계산한다(최근 4주 첫날도 그 전 기록일과 비교 — 옛 출력과 같은 줄).
    safe("일별 요약", () => {
      const recentCount = recorded.length - olderDays.length;
      const recentTotal = Math.round((toDate(end) - toDate(recentStart)) / MS_DAY) + 1;
      L.push(`## 일별 요약 — 최근 4주 ${recentStart.slice(5)}~${end.slice(5)} (기록 ${recentCount}일 / ${recentTotal}일 — 날짜 kcal P C F 운동 유효목표 판정)`);
      L.push("(유효목표 = 그날 목표kcal + 운동반영분 → ✓/✗의 기준값 · ✗(+N) = 초과폭 · ≈ = 직전 기록일과 총량 동일, 일괄 입력 가능성)");
      if (olderDays.length) L.push(`(그 이전 ${olderDays.length}일은 아래 '이전 기간 주간 요약'에 주 단위로 줄였다${detail ? " — 상세본이어도 끼니·운동 상세는 최근 4주만 싣는다" : ""})`);
      let prevSig = null;
      for (const ds of recorded) {
        try {
          const { day, a, effTarget, ok } = judgeDay(ds);
          let mark;
          if (ds === todayStr) mark = "(오늘, 진행중)";
          else if (a.k <= 0) mark = "(식단 기록 없음)";
          else if (ok) mark = "✓";
          else mark = `✗(+${Math.round(a.k) - effTarget})`;
          const sig = a.k > 0 ? `${Math.round(a.k)}|${Math.round(a.p)}|${Math.round(a.c)}|${Math.round(a.f)}` : null;
          const repeat = sig !== null && sig === prevSig;
          prevSig = sig;
          if (ds < recentStart) continue;
          const inEvent = events.find((ev) => dateInEvent(ds, ev));
          L.push(`${ds.slice(5)}  ${String(Math.round(a.k)).padStart(5)}  ${String(Math.round(a.p)).padStart(3)}  ${String(Math.round(a.c)).padStart(3)}  ${String(Math.round(a.f)).padStart(3)}  ${String(a.ex ? "-" + Math.round(a.ex) : "0").padStart(5)}  ${String(effTarget).padStart(5)}  ${mark}${isRestStamp(day) ? " 😴" : ""}${repeat ? " ≈" : ""}${inEvent ? ` [${inEvent.label || typeMeta(inEvent.type).name}]` : ""}`);
          if (detail) {
            // 정밀 상세본 — 무엇을 먹고 어떤 운동을 했는지(시간·수량·kcal). 구간 심층 분석용.
            const meals = [...(day.meals || [])].sort((x, y) => (x.hour || 0) - (y.hour || 0));
            if (meals.length) L.push(`      식단: ${meals.map((m) => `${String(m.hour || 0).padStart(2, "0")}시 ${m.n}${m.serving !== 1 ? `×${m.serving}` : ""} ${Math.round((m.k || 0) * (m.serving || 1))}`).join(" · ")}`);
            // ⌚ = 워치 자동 수신분. 손입력과 구분되지 않으면 "이 사람이 직접 적은 운동"과
            // "기계가 넣어준 운동"을 분석자가 같은 무게로 읽는다(감사 R-04).
            const exs = [...(day.exercises || [])].sort((x, y) => (x.hour || 0) - (y.hour || 0));
            if (exs.length) L.push(`      운동: ${exs.map((e) => `${String(e.hour || 0).padStart(2, "0")}시 ${e.source === "watch" ? "⌚" : ""}${e.n} ${e.duration || 0}분 ${Math.round(e.kcal || 0)}${detailNote(e)}`).join(" · ")}`);
          }
        } catch (e) {
          if (ds >= recentStart) L.push(`${ds.slice(5)}  [생성 실패: 이 날짜 데이터 — ${errMsg(e)}]`);
          prevSig = null;
        }
      }
    });

    // ⑤ 이전 기간 주간 요약 — 최근 4주보다 앞선 날은 하루씩 대신 주(월요일 시작) 단위 한 줄로.
    // 글 길이를 줄여 핵심(요약+최근 4주)이 웹 리더가 읽는 앞부분에 들어오게 하려는 것.
    // 끼니·운동 상세는 싣지 않는다(상세본이어도). 판정은 일별 줄과 같은 judgeDay.
    safe("이전 기간 주간 요약", () => {
      if (!olderDays.length) return;
      const mondayOf = (ds) => { const dow = toDate(ds).getDay(); return shiftDays(ds, dow === 0 ? -6 : 1 - dow); };
      const weeks = new Map();
      for (const ds of olderDays) {
        const wk = mondayOf(ds);
        if (!weeks.has(wk)) weeks.set(wk, []);
        weeks.get(wk).push(ds);
      }
      // 체성분 7일 평균(하루 1건) — 그 주 마지막 측정일 기준
      const { daily } = pickMorningDaily(weighs);
      const avgW = rollingAverage(daily, "weight");
      const avgF = rollingAverage(daily, "fatMass");
      L.push("");
      L.push(`## 이전 기간 주간 요약 (${olderDays[0]} ~ ${shiftDays(recentStart, -1)}, 주 = 월요일 시작)`);
      L.push("(평균은 식단 기록이 있는 날 기준 · 적정 = ✓일/판정일 · 최대초과 = 그 주 가장 큰 ✗ 초과폭 · 체성분 = 그 주 마지막 측정일의 7일 평균)");
      L.push("주(월)   기록  평균kcal  평균P  평균C  평균F  적정   최대초과  운동일  체중7일  체지방량7일  비고");
      for (const [wk, dates] of [...weeks.entries()].sort()) {
        try {
          let k = 0, p = 0, c = 0, f = 0, n = 0, ok = 0, judged = 0, exDays = 0, rest = 0, maxOver = 0;
          const tags = new Set();
          for (const ds of dates) {
            const r = judgeDay(ds);
            if (r.a.k > 0) { k += r.a.k; p += r.a.p; c += r.a.c; f += r.a.f; n++; }
            if (r.judged) {
              judged++;
              if (r.ok) ok++;
              else maxOver = Math.max(maxOver, Math.round(r.a.k) - r.effTarget);
            }
            if ((r.day.exercises || []).length) exDays++;
            if (isRestStamp(r.day)) rest++;
            const ev = events.find((e) => dateInEvent(ds, e));
            if (ev) tags.add(ev.label || typeMeta(ev.type).name);
          }
          const wkEnd = shiftDays(wk, 6);
          let bi = -1;
          for (let i = daily.length - 1; i >= 0; i--) { if (daily[i].date >= wk && daily[i].date <= wkEnd) { bi = i; break; } }
          const avg = (v) => String(n ? Math.round(v / n) : 0);
          const notes = [];
          // 기간 시작·최근 4주 경계에 걸려 7일이 다 안 되는 주(감사 #122 F10)
          const wkFrom = wk < start ? start : wk;
          const wkTo = wkEnd >= recentStart ? shiftDays(recentStart, -1) : wkEnd;
          const span = Math.round((toDate(wkTo) - toDate(wkFrom)) / MS_DAY) + 1;
          if (span < 7) notes.push(`부분 주(${span}일)`);
          if (rest) notes.push(`😴${rest}`);
          if (tags.size) notes.push(`[${[...tags].join(", ")}]`);
          L.push(`${wk.slice(2)}  ${String(dates.length).padStart(3)}  ${avg(k).padStart(7)}  ${avg(p).padStart(5)}  ${avg(c).padStart(5)}  ${avg(f).padStart(5)}  ${(ok + "/" + judged).padStart(5)}  ${(maxOver > 0 ? "+" + maxOver : "—").padStart(7)}  ${String(exDays).padStart(5)}  ${(bi >= 0 && avgW[bi] > 0 ? avgW[bi].toFixed(1) : "—").padStart(7)}  ${(bi >= 0 && avgF[bi] > 0 ? avgF[bi].toFixed(1) : "—").padStart(10)}  ${notes.join(" ")}`.trimEnd());
        } catch (e) {
          L.push(`${wk.slice(2)}  [생성 실패: 이 주 데이터 — ${errMsg(e)}]`);
        }
      }
      L.push("");
    });

    // 기록 공백(3일 이상 연속 무기록) — "공백 = 체중 증가" 패턴 감지용. 오늘은 진행중이라 제외.
    safe("기록 공백", () => {
      const gaps = [];
      const recSet = new Set(recorded);
      const gapEnd = end === todayStr ? shiftDays(todayStr, -1) : end;
      let gapStart = null;
      for (let ds = start; ds <= gapEnd; ds = shiftDays(ds, 1)) {
        if (!recSet.has(ds)) { if (!gapStart) gapStart = ds; }
        else if (gapStart) { gaps.push([gapStart, shiftDays(ds, -1)]); gapStart = null; }
      }
      if (gapStart) gaps.push([gapStart, gapEnd]);
      const bigGaps = gaps.map(([s, e]) => [s, e, Math.round((toDate(e) - toDate(s)) / MS_DAY) + 1]).filter(([, , n]) => n >= 3);
      if (bigGaps.length) L.push(`기록 공백: ${bigGaps.map(([s, e, n]) => `${s.slice(5)}~${e.slice(5)} (${n}일)`).join(" · ")}`);
      L.push("");
    });

    // 설정 변경 이력 — 변곡점(감량 속도 변화)의 원인 추적용.
    safe("설정 변경 이력", () => {
      const settingLines = [];
      const hist = [...(tdeeHistory || [])].filter((h) => h && typeof h.from === "string").sort((a, b) => a.from.localeCompare(b.from));
      let prevAdj = 0;
      for (const h of hist) {
        if (h.from <= end) settingLines.push(`- ${h.from} 적응형 보정 ${prevAdj}→${h.adjust || 0}kcal`);
        prevAdj = h.adjust || 0;
      }
      const modeName = (m) => (m === "maintain" ? "유지" : "감량");
      const modeFb = (m) => (m === "maintain" ? "100%" : "50%");
      let prevMode = null;
      for (const ds of recorded) {
        const m = allDays[ds].mode || "cut";
        if (prevMode !== null && m !== prevMode) {
          settingLines.push(`- ${ds} 모드 ${modeName(prevMode)}→${modeName(m)} (운동반영 ${modeFb(prevMode)}→${modeFb(m)})`);
        }
        prevMode = m;
      }
      if (settingLines.length) {
        L.push("## 설정 변경 이력");
        settingLines.sort((a, b) => a.slice(2, 12).localeCompare(b.slice(2, 12)));
        L.push(...settingLines);
        L.push("(목표 kcal·매크로 절대값은 월평균 체중에 따라 자동 산출 — 변경 이력으로 저장되지 않음)");
        L.push("");
      }
    });

    // 월별 집계
    safe("월별 집계", () => {
      const byMonth = new Map();
      for (const ds of recorded) {
        const m = ds.slice(0, 7);
        if (!byMonth.has(m)) byMonth.set(m, []);
        byMonth.get(m).push(ds);
      }
      if (byMonth.size <= 1) return;
      L.push("## 월별 집계");
      L.push("(평균 = 그달 식단을 적은 날로 나눈 값. 운동만 한 날은 운동 회수에만 셈)");
      L.push("월        평균kcal  평균P  평균C  평균F  적정일  운동회수  체중변화");
      for (const [m, dsList] of [...byMonth.entries()].sort()) {
        let k = 0, p = 0, c = 0, f = 0, ok = 0, judged = 0, exCnt = 0, mealDays = 0;
        for (const ds of dsList) {
          const a = aggregateDay(allDays[ds]);
          // 섭취 평균은 식단을 적은 날만 — 화면 통계와 같은 규칙(코드 검수 #11, #133 검수 2)
          if ((allDays[ds].meals || []).length) { k += a.k; p += a.p; c += a.c; f += a.f; mealDays++; }
          if ((allDays[ds].exercises || []).length) exCnt++;
          if (ds !== todayStr && a.k > 0) {
            judged++;
            const dM = effectiveDayMode(allDays[ds], a.ex, allDays[ds].mode || "cut");
            if (isCalOk(a.k, a.ex, dayTargetK(dM, ds), dM)) ok++;
          }
        }
        const mw = weighs.filter((b) => b.date.startsWith(m));
        const wd = mw.length >= 2 ? Math.round((mw[mw.length - 1].weight - mw[0].weight) * 10) / 10 : null;
        const n = mealDays || 1;
        L.push(`${m}   ${String(Math.round(k / n)).padStart(6)}  ${String(Math.round(p / n)).padStart(4)}  ${String(Math.round(c / n)).padStart(4)}  ${String(Math.round(f / n)).padStart(4)}  ${String(ok).padStart(3)}/${judged}  ${String(exCnt).padStart(5)}   ${wd === null ? "  —" : (wd > 0 ? "+" : "") + wd + "kg"}`);
      }
      L.push("");
    });

    // 운동 구성 (주간) — 유형 비중(kcal 기준 %)과 운동/휴식일. 구조 진단(편중·하체 빈도)용.
    safe("운동 구성", () => {
      const hasAnyEx = recorded.some((ds) => (allDays[ds].exercises || []).length);
      if (!hasAnyEx) return;
      const mondayOf = (ds) => { const dow = toDate(ds).getDay(); return shiftDays(ds, dow === 0 ? -6 : 1 - dow); };
      const weeks = new Map(); // 월요일 → 그 주에 속한 기간 내 날짜들
      for (let ds = start; ds <= end; ds = shiftDays(ds, 1)) {
        const wk = mondayOf(ds);
        if (!weeks.has(wk)) weeks.set(wk, []);
        weeks.get(wk).push(ds);
      }
      L.push("## 운동 구성 (주간)");
      L.push("주(월요일)   유산소  근력  상체  하체  코어  기타(%) | 주간 총kcal | 운동일·휴식일");
      let strengthTotal = 0, anyParts = false;
      for (const [wk, dates] of [...weeks.entries()].sort()) {
        const cats = { 유산소: 0, 근력: 0, 상체: 0, 하체: 0, 코어: 0, 기타: 0 };
        const partN = {};   // 부위마다 그 주에 적은 횟수(운동 한 건에 한 번)
        let exDays = 0;
        for (const ds of dates) {
          const exs = allDays[ds]?.exercises || [];
          if (exs.length) exDays++;
          for (const e of exs) {
            cats[exCategory(e.n)] += e.kcal || 0;
            for (const p of readParts(e)) partN[p] = (partN[p] || 0) + 1;
          }
        }
        strengthTotal += cats.근력;
        const partLine = PARTS.filter((p) => partN[p]).map((p) => p + partN[p]).join("·");
        if (partLine) anyParts = true;
        const total = Object.values(cats).reduce((s, v) => s + v, 0);
        const pct = (v) => String(total > 0 ? Math.round((v / total) * 100) : 0).padStart(4);
        // 총kcal 병기 — "하체 21%가 몇 kcal 규모인지" 볼륨 감각까지 (분석 클로드 제안)
        L.push(`${wk.slice(5).replace("-", "/")}주    ${pct(cats.유산소)}  ${pct(cats.근력)}  ${pct(cats.상체)}  ${pct(cats.하체)}  ${pct(cats.코어)}  ${pct(cats.기타)}   | 총 ${String(Math.round(total).toLocaleString()).padStart(6)}kcal | 운동 ${exDays}일 · 휴식 ${dates.length - exDays}일${partLine ? ` | 부위 ${partLine}` : ""}`);
      }
      // 근력이 실제로 잡힌 기간에만 한계를 밝힌다 — 이 각주가 없으면 상체/하체/코어 0%를
      // "그 부위를 안 했다"로 읽는다. 수동 기록만 있던 과거 기간의 출력은 그대로 유지된다.
      // 부위를 적은 기간에는 "부위 정보가 없다"는 말이 틀리므로 바꿔 적는다.
      if (anyParts) {
        L.push("(근력 = 워치 자동 수신 세션 한 덩어리 — 비중(%)은 상체/하체/코어로 나누지 않고, 부위는 적은 기록만 줄 끝에 횟수로 센다(운동 한 건에 한 번).");
        L.push(" 상체·하체·코어 비중은 운동 이름에 부위가 드러난 기록만 반영되므로, 근력 비중이 크면 부위 구성비는 참고용이다)");
      } else if (strengthTotal > 0) {
        L.push("(근력 = 워치 자동 수신 세션 한 덩어리 — 부위 정보가 없어 상체/하체/코어로 나뉘지 않는다.");
        L.push(" 상체·하체·코어 비중은 부위명이 적힌 기록만 반영되므로, 근력 비중이 크면 부위 구성비는 참고용이다)");
      }
      L.push("");
    });

    // 빈도 집계 — 반복 패턴(주식·루틴)을 클로드가 바로 보게
    safe("빈도 집계", () => {
      const foodFreq = new Map(), exFreq = new Map();
      for (const ds of recorded) {
        for (const m of (Array.isArray(allDays[ds].meals) ? allDays[ds].meals : [])) {
          const f = foodFreq.get(m.n) || { n: 0, k: 0 };
          f.n++; f.k += (m.k || 0) * (m.serving || 1);
          foodFreq.set(m.n, f);
        }
        for (const e of (Array.isArray(allDays[ds].exercises) ? allDays[ds].exercises : [])) {
          const x = exFreq.get(e.n) || { n: 0, min: 0, k: 0, km: 0, kmN: 0 };
          if (kmText(e)) { x.km += e.km; x.kmN++; }
          x.n++; x.min += e.duration || 0; x.k += e.kcal || 0;
          exFreq.set(e.n, x);
        }
      }
      if (foodFreq.size) {
        const top = [...foodFreq.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 15);
        L.push(`## 자주 먹은 음식 TOP ${top.length}`);
        L.push(top.map(([name, f]) => `${name} ${f.n}회`).join(" · "));
        L.push("");
      }
      if (exFreq.size) {
        L.push("## 운동 종목별 집계");
        for (const [name, x] of [...exFreq.entries()].sort((a, b) => b[1].n - a[1].n)) {
          // 일부에만 거리가 있으면(기능 전 기록·손 입력) 몇 번의 합인지 밝힌다
          const dist = x.kmN ? ` · 거리 ${kmShort(x.km)}${x.kmN < x.n ? `(${x.n}회 중 ${x.kmN}회)` : ""}` : "";
          L.push(`- ${name}: ${x.n}회 · 총 ${x.min}분 · ${Math.round(x.k).toLocaleString()}kcal${dist}`);
        }
        L.push("");
      }
    });

    // 체성분 — 체중만이 아니라 골격근·체지방률·체지방량(진짜 지표)까지
    safe("체성분 기록", () => {
      L.push(`## 체성분 기록 (${weighs.length}건)`);
      if (weighs.length) {
        const fatKg = (b) => fatMassOf(b.weight, b.fatPct);   // 인라인 재구현 금지 — bodyMetrics 단일 출처(감사 R-33)
        const withComp = weighs.filter((b) => b.fatPct > 0);
        if (withComp.length >= 2) {
          const f0 = withComp[0], f1 = withComp[withComp.length - 1];
          const dFat = Math.round((fatKg(f1) - fatKg(f0)) * 10) / 10;
          const dMus = f0.muscle > 0 && f1.muscle > 0 ? Math.round((f1.muscle - f0.muscle) * 10) / 10 : null;
          L.push(`기간 변화: 체지방량 ${fatKg(f0)}→${fatKg(f1)}kg (${dFat > 0 ? "+" : ""}${dFat})${dMus !== null ? ` · 골격근 ${f0.muscle}→${f1.muscle}kg (${dMus > 0 ? "+" : ""}${dMus})` : ""}`);
        }
        for (const b of weighs) {
          // 측정 시각 병기 — 창이 해제된 뒤로는 "그날 값이 아침 공복인지 저녁인지"가
          // 추세 해석을 가른다. 시각이 없는 옛 레코드는 표기도 없어 출력이 그대로 유지된다.
          const t = sampleTimeLabel(b.sampleTs);
          const parts = [`${b.date.slice(5)}${t ? ` ${t}` : ""} ${b.weight}kg`];
          if (b.muscle > 0) parts.push(`골격근 ${b.muscle}kg`);
          if (b.fatPct > 0) parts.push(`체지방 ${b.fatPct}% = ${fatKg(b)}kg`);
          if (b.score > 0) parts.push(`점수 ${b.score}`);
          L.push(parts.join(" · ") + bodyProvenance(b));
        }
      } else {
        L.push("(기간 내 측정 없음)");
      }
      L.push("");
    });

    L.push("## 직접 추가 메모");
    L.push("(특별히 물어보고 싶은 것이 있으면 여기에 이어서 쓰세요)");
  } catch (e) {
    // 최후 방어 — 설정 단계 자체가 죽어도 빈 문자열은 절대 반환하지 않는다
    L.push(`[생성 실패: 전체 — ${errMsg(e)}]`);
  }

  // 생성 정보 — 어떤 버전·조건으로 만들어진 문서인지 자기식별(빈 파일/구버전 논쟁 종결용)
  L.push("");
  L.push("---");
  L.push(`(생성정보: 내보내기 ${EXPORT_VERSION} · 기준일 ${todayStr} · 기록 ${recordedCount}일 · ${detail ? "정밀 상세본" : "코치 요약본"})`);
  // 맨 끝 표시 — 이 줄이 보이면 글 전체를 읽은 것. 안 보이면 리더가 중간에서 자른 것이다.
  L.push(END_MARKER);
  return L.join("\n");
}
