// src/bodyDraft.js — 체성분 사서함 → "완성 대기 초안" 병합·잠금 (순수 로직).
//
// 운동의 importMerge.js와 같은 위치의 자매 모듈 — day 문서가 아니라 별도 저장 키
// "body-drafts"({ "YYYY-MM-DD": { weight, fatPct, lbm, sampleTs, receivedAt } })를 다룬다.
// bodylog·day 문서는 여기서 절대 쓰지 않는다: 초안이 bodylog 밖에 있는 것 자체가
// "muscle 미입력이 골격근 통계에 0으로 오염되면 안 된다"는 불변 조건의 구현이다.
//
// ⚠ 2026-12-08~ 날짜는 "그날 가장 이른 측정" 규칙(아래 EARLIEST_RULE_FROM)을 쓴다 — 이 머리말의
//   "마지막이 이긴다"는 그 전 날짜에만 해당한다.
// 잠금(집행 지점은 병합 계층 — 서버는 확정 여부를 모른다). 2026-08-08 개정:
//   확정 레코드를 두 종류로 가른다 —
//   · 사용자가 손댄 것(수동 입력 or 직접 편집 = auto 플래그 없음) → 항상 잠금. 자동이 못 덮는다.
//   · 자동 확정분(auto:true + sampleTs) → 같은 날 "더 최신 측정"이 오면 갱신 허용.
//   근거: 클라우드 직수신이 골격근·점수까지 자동 확정하므로 첫 측정이 즉시 잠기면 그날
//   재측정이 영영 반영되지 않는다(실사용 신고). "하루 종일 몇 번을 재든 마지막이 이긴다".
// 갱신(B2): 같은 날 더 최신 sampleTs 항목이 오면 존재하는 필드만 겹쳐 쓴다(부분 수신 B8 대응).
// 스윕: 호출 때마다 (a) 확정된 날짜의 잔존 초안 제거 — 다중 기기에서 낡은 초안이
//   flushPendingSync로 부활하는 유령을 재동기화 시점에 청소, (b) 보존 기한(30일) 지난
//   초안·항목은 착지 없이 정리 — 사서함·저장소 무한 적체 방지.
// 골격근 자동 기입 절대 금지: 이 모듈은 muscle을 만들지도, bodylog를 만들지도 않는다.
export const DRAFT_RETENTION_DAYS = 30;

// LBM 오타 가드 — 297일 실측 SMM/LBM ≈ 0.56~0.58(매우 안정). 경고 전용, 차단 아님.
// lbm이 없는 날은 가드 생략(warn:false, ratio:null).
export const SMM_LBM_MIN = 0.53;
export const SMM_LBM_MAX = 0.61;
export function checkSmmLbm(muscle, lbm) {
  if (!(muscle > 0) || !(lbm > 0)) return { ratio: null, warn: false };
  const ratio = Math.round((muscle / lbm) * 100) / 100;
  return { ratio, warn: ratio < SMM_LBM_MIN || ratio > SMM_LBM_MAX };
}

// 측정 시각 표기 (2026-08 감사 R-03·R-04).
// B1 완화로 "하루 종일 최신 채택"이 되면서 그날 값이 아침 공복인지 저녁 비공복인지가
// 추세 해석을 가른다(측정 습관이 아침→저녁으로 한 번 바뀌면 적응형 보정이 400kcal대로
// 움직인다 — 감사 F② 정량). 그런데 sampleTs는 저장만 되고 사람에게도 분석에도 안 보였다.
// EVENING_FROM_HOUR는 옛 아침 창(MORNING_END_HOUR=12)의 경계를 그대로 쓴다.
export const EVENING_FROM_HOUR = 12;
// ⚠️ 실행 환경 타임존(getHours)을 쓰면 안 된다. sampleTs는 유입 계층이 **고정 오프셋**
// (IMPORT_TZ_OFFSET, 기본 +09:00)으로 만든 값이고, 이 문자열은 브라우저뿐 아니라 공유
// 링크를 렌더하는 서버리스(UTC)에서도 만들어진다 — getHours를 쓰면 같은 측정이 기기에선
// 08:24, 서버에선 23:24로 보인다. 유입이 쓴 것과 같은 기준으로 되돌려야 시각이 일치한다.
// (해외 체류 중 측정은 KST 벽시계로 표기된다 — 유입 파이프라인 전체가 KST 기준이라
//  일관되며, 이 비대칭 자체는 감사 축 L의 별도 항목이다.)
export const SAMPLE_TZ_OFFSET_MIN = 540;
const sampleWallClock = (sampleTs) =>
  (Number.isFinite(sampleTs) ? new Date(sampleTs + SAMPLE_TZ_OFFSET_MIN * 60000) : null);
// "08:24" | null
export function sampleTimeLabel(sampleTs) {
  const d = sampleWallClock(sampleTs);
  if (!d || Number.isNaN(d.getTime())) return null;
  return String(d.getUTCHours()).padStart(2, "0") + ":" + String(d.getUTCMinutes()).padStart(2, "0");
}
// 오후 측정인가(= 옛 아침 창 규칙이었다면 제외됐을 값인가). 시각을 모르면 false.
export function isEveningSample(sampleTs) {
  const d = sampleWallClock(sampleTs);
  if (!d || Number.isNaN(d.getTime())) return false;
  return d.getUTCHours() >= EVENING_FROM_HOUR;
}

// ── "그날 가장 이른 측정" 규칙 (2026-12-07 사용자 결정, 시작일부터 적용) ──────────────
// 2026-08-08~ 규칙은 "같은 날 몇 번을 재든 마지막 측정이 이긴다"였다. 그래서 아침에 재고
// 저녁에 또 재면 비공복 저녁 값이 그날 값이 되어 추세에 섞였다. 시작일부터는 반대로:
//   · 같은 날 여러 번 → 가장 이른 측정(보통 아침)이 그날 값. 더 늦은 측정은 덮어쓰지 않는다
//     단 체중·체지방이 다 있는 온전한 측정이 반쪽 측정(체중만 등)보다 먼저다(감사 #126 F1)
//   · 시각 경계는 없다 — 자정 직후(00:30)에 잰 값도 그날 "가장 이른 측정"이다(감사 F11)
//   · 더 이른 측정이 나중에 도착 → 더 이른 쪽으로 바꾼다
//   · 오후 측정만 있는 날 → 그 값 그대로(날을 비우지 않는다)
//   · 사람이 손으로 입력·수정한 값(auto 없음) → 지금처럼 잠금(자동이 못 덮는다)
// 시작일 이전 날짜는 예전 규칙(마지막 측정)을 그대로 쓴다 — 이미 저장된 기록을 바꾸지 않는다.
// 시각 경계(예: 12시)는 두지 않는다 — "그날 가장 이른 측정"이 기준이다.
// ⚠ 서버 검문소(api/_lib/body-import-rules.js)에 같은 두 값이 있다 — 둘은 같아야 한다(시험으로 고정).
export const EARLIEST_RULE_FROM = "2026-12-08";
// 같은 측정을 두 경로가 따로 나른다: 애플 건강(HAE)은 분 단위로 잘라 초가 00, 인바디 클라우드는
// 초까지 있다(08:20:00 vs 08:20:33). 1분 안의 차이는 "같은 측정"으로 보고 합친다 — 그러지 않으면
// HAE 쪽이 몇십 초 "더 이르다"고 판정되어 클라우드가 나른 골격근·점수가 버려진다.
// 가장자리(감사 F7): 앱은 두 시각 차이가 1분 미만이면 같은 측정, 서버는 묶음 첫 샘플에서 1분 미만.
// 진짜 두 번 잰 것이 59초 차이면 같은 측정으로 합쳐질 수 있다(드묾).
export const SAME_MEASUREMENT_MS = 60000;
export const earliestRuleApplies = (date) => typeof date === "string" && date >= EARLIEST_RULE_FROM;
const isSameMeasurement = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) < SAME_MEASUREMENT_MS;
// 온전한 측정 = 체중·체지방이 다 있음(감사 #126 F1). 반쪽 측정(체중만 등)보다 우선한다.
const isCompleteMeasurement = (x) => !!x && x.weight > 0 && x.fatPct > 0;
const earlyTs = (x) => (x && Number.isFinite(x.sampleTs) ? x.sampleTs : Infinity);
// 서로 다른 두 측정 중 incoming이 cur를 대신해 그날 값이 되어야 하는가.
//   ① 온전한 측정이 반쪽 측정을 이긴다(시각과 무관 — 06:20 체중만 → 06:23 온전한 측정이면 06:23)
//   ② 둘 다 온전하거나 둘 다 반쪽이면 더 이른 쪽. 시각 없는 쪽은 "가장 늦음"으로 친다.
// 같은 날·같은 측정(1분 안) 판정은 호출하는 쪽이 먼저 한다. 기기 간 합치기(store.js)도 이 함수를 쓴다.
export function prefersMeasurement(incoming, cur) {
  const ci = isCompleteMeasurement(incoming), cc = isCompleteMeasurement(cur);
  if (ci !== cc) return ci;
  return earlyTs(incoming) < earlyTs(cur);
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
// muscle·score는 인바디 클라우드 직수신 전용 필드 — HAE(애플 건강) 경로에는 존재하지 않는다.
// 여기 담기는 muscle은 추정치가 아니라 인바디가 측정한 실측 SMM(금지사항의 '추정 기입'과 무관).
const FIELDS = ["weight", "fatPct", "lbm", "muscle", "score"];

function retentionCutoff(todayStr) {
  const d = new Date(todayStr + "T12:00:00");
  d.setDate(d.getDate() - DRAFT_RETENTION_DAYS);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

// drafts: 현재 초안 맵, bodyLog: 확정 레코드 배열, entries: 사서함 pull 결과.
// 반환: { drafts, ackKeys, changed } — drafts는 새 맵(입력 불변), ackKeys는 사서함에서
// 지워도 되는 field 키 전부(이번 착지 + 잠금 폐기 + 기한 초과 + 구조적 쓰레기).
// 그날 확정 레코드에 막혀 이 측정(sampleTs)이 착지 불가인가.
//   레코드 없음 → 착지 가능 / 수동·편집(auto 없음)·구자동(sampleTs 없음) → 잠금 /
//   자동 확정분: 시작일 이전 날짜는 도착이 더 최신이면 갱신 허용(예전 규칙),
//   시작일부터는 도착이 "다른 측정"이고 prefersMeasurement로 이길 때만 갱신 허용
//   (같은 측정·더 늦은 측정·온전한 기록 앞의 반쪽 측정은 잠금). incoming은 도착한 항목·초안.
function lockedAgainst(rec, sampleTs, date, incoming) {
  if (!rec) return false;
  if (!rec.auto || !Number.isFinite(rec.sampleTs)) return true;
  if (earliestRuleApplies(date || rec.date)) {
    if (!Number.isFinite(sampleTs) || isSameMeasurement(sampleTs, rec.sampleTs)) return true;
    return !prefersMeasurement({ ...(incoming || {}), sampleTs }, rec);
  }
  return !(Number.isFinite(sampleTs) && sampleTs > rec.sampleTs);
}

/* discarded: 사용자가 "버리기"로 명시 폐기한 항목의 식별자 집합(`${date}|${sampleTs}`).
   폐기해도 그 항목의 ack 요청이 실패하면 사서함에 남아 다음 pull에서 다시 내려왔고,
   잠글 확정 레코드가 없으니 그대로 재착지했다 — 버린 초안이 되살아나는 경로였다
   (2026-08 감사 R-27). 날짜가 아니라 **측정 단위**로 기억하므로, 같은 날 다시 재면
   새 sampleTs라 정상적으로 들어온다. */
export function mergeBodyDrafts(drafts, bodyLog, entries, { todayStr = "", discarded = new Set() } = {}) {
  const next = { ...(drafts || {}) };
  const ackKeys = [];
  let changed = false;
  // 확정 레코드를 날짜별 Map으로 — auto/sampleTs를 봐야 갱신 가능/잠금을 가른다.
  const confirmed = new Map();
  for (const b of bodyLog || []) if (b && b.date) confirmed.set(b.date, b);
  const cutoff = todayStr ? retentionCutoff(todayStr) : "";

  // 스윕 — 잠긴 날짜의 잔존 초안(유령) 제거 + 기한 지난 초안 정리. 자동 확정 날짜의 초안은
  // 갱신 흐름(autoConfirmDrafts)이 소비하므로 남긴다(단 도착이 더 최신일 때만 초안이 존재).
  for (const date of Object.keys(next)) {
    const ts = next[date] && next[date].sampleTs;
    if ((cutoff && date < cutoff) || lockedAgainst(confirmed.get(date), ts, date, next[date])) { delete next[date]; changed = true; }
  }

  for (const entry of entries || []) {
    if (!entry || typeof entry.key !== "string" || !entry.key) continue; // key 없으면 ack 대상 특정 불가
    if (!DATE_RE.test(entry.date || "") || !Number.isFinite(entry.sampleTs)) {
      ackKeys.push(entry.key); // 우리 사서함의 구조적 쓰레기 — 잔류시키지 않는다
      continue;
    }
    const hasField = FIELDS.some((f) => Number.isFinite(entry[f]) && entry[f] > 0);
    if (!hasField) { ackKeys.push(entry.key); continue; }

    // 사용자가 버린 측정은 다시 착지시키지 않는다(ack만 해서 사서함에서 치운다)
    if (discarded.has(`${entry.date}|${entry.sampleTs}`)) { ackKeys.push(entry.key); continue; }

    // 잠금(세분화): 사용자 확정분은 폐기, 자동 확정분은 더 최신일 때만 착지. 기한 밖은 정리.
    if ((cutoff && entry.date < cutoff) || lockedAgainst(confirmed.get(entry.date), entry.sampleTs, entry.date, entry)) { ackKeys.push(entry.key); continue; }

    const cur = next[entry.date];
    if (earliestRuleApplies(entry.date)) {
      // 시작일부터 — 그날 가장 이른 측정이 초안이 된다.
      const curTs = cur && Number.isFinite(cur.sampleTs) ? cur.sampleTs : null;
      if (cur && (curTs === null || isSameMeasurement(entry.sampleTs, curTs))) {
        // 같은 측정(HAE·클라우드가 따로 나름) → 필드를 합친다. 시각은 둘 중 이른 쪽.
        // (시각 없는 초안은 원래 생기지 않지만, 생겨도 값을 지우지 않고 겹쳐 쓴다)
        const merged = { ...cur };
        for (const f of FIELDS) if (Number.isFinite(entry[f]) && entry[f] > 0) merged[f] = entry[f];
        merged.sampleTs = curTs === null ? entry.sampleTs : Math.min(entry.sampleTs, curTs);
        if (entry.receivedAt) merged.receivedAt = entry.receivedAt;
        next[entry.date] = merged;
        changed = true;
      } else if (!cur || prefersMeasurement(entry, cur)) {
        // 첫 측정이거나 이기는 측정(온전한 측정 우선, 같으면 더 이른 쪽) → 그 측정으로 바꾼다.
        // 다른 측정의 필드는 섞지 않는다(아침 체중에 저녁 골격근이 붙어 자동 확정되는 것을 막는다 — DECISIONS.md).
        const fresh = {};
        for (const f of FIELDS) if (Number.isFinite(entry[f]) && entry[f] > 0) fresh[f] = entry[f];
        fresh.sampleTs = entry.sampleTs;
        if (entry.receivedAt) fresh.receivedAt = entry.receivedAt;
        next[entry.date] = fresh;
        changed = true;
      }
      // 지는 측정(더 늦은 측정, 온전한 초안 앞의 반쪽 측정)은 착지 없이 소비 — ack만(덮어쓰지 않는다)
      ackKeys.push(entry.key);
      continue;
    }
    if (!cur || entry.sampleTs >= (cur.sampleTs || 0)) {
      const merged = { ...(cur || {}) };
      for (const f of FIELDS) if (Number.isFinite(entry[f]) && entry[f] > 0) merged[f] = entry[f];
      merged.sampleTs = Math.max(entry.sampleTs, (cur && cur.sampleTs) || 0);
      if (entry.receivedAt) merged.receivedAt = entry.receivedAt;
      next[entry.date] = merged;
      changed = true;
    }
    // 더 오래된 항목(이미 최신 초안이 있음)은 착지 없이 소비 — ack만
    ackKeys.push(entry.key);
  }

  return { drafts: next, ackKeys, changed };
}

// 초안 + 사용자 입력(골격근·점수) → 확정 bodylog 레코드.
// muscle이 유효(>0)하지 않으면 null — 골격근 없는 원탭 확정으로 muscle:0이 bodylog에
// 유입되는 것을 계약으로 차단한다(불변 조건). lbm·source는 부가 필드(⌚ 배지·수정 폼 가드용).
export function draftToRecord(date, draft, muscle, score) {
  const m = parseFloat(muscle);
  if (!draft || !(draft.weight > 0) || !DATE_RE.test(date || "") || !(m > 0)) return null;
  return {
    date,
    weight: draft.weight,
    muscle: m,
    fatPct: draft.fatPct > 0 ? draft.fatPct : 0,
    score: parseInt(score) || 0,
    ...(draft.lbm > 0 ? { lbm: draft.lbm } : {}),
    // sampleTs — 이 레코드가 어느 측정 시각의 것인지. 자동 확정분의 "더 최신이면 갱신" 판별에 쓴다.
    ...(Number.isFinite(draft.sampleTs) ? { sampleTs: draft.sampleTs } : {}),
    source: "import",
  };
}

// ── 자동 확정 (A안 스펙 개정 — 2026-08-07 사용자 승인) ──────────────
// 클라우드 직수신으로 4종(체중·체지방률·골격근·점수)이 전부 "실측"으로 도착한 초안은
/* "마지막으로 몸을 잰 날" — 확정 기록과 미확정 초안 중 더 최근 날짜(감사 R-21).
   체중 리마인더가 bodyLog만 보던 탓에, 측정은 매일 들어오는데 자동 확정만 막힌 상황
   (LBM 가드 보류·클라우드 장애로 초안만 쌓이는 경우)에서 "체중을 재세요" 독촉이 계속됐다.
   사용자는 실제로 쟀다 — 틀린 독촉은 알림 전체의 신뢰를 깎는다. 잰 사실은 초안에도 있다. */
export function lastMeasuredDate(bodyLog, bodyDrafts) {
  let last = null;
  for (const b of Array.isArray(bodyLog) ? bodyLog : []) {
    if (b && typeof b.date === "string" && (!last || b.date > last)) last = b.date;
  }
  for (const date of Object.keys(bodyDrafts || {})) {
    // 값이 하나도 없는 빈 껍데기는 "쟀다"로 치지 않는다
    const d = bodyDrafts[date];
    if (!d || !(d.weight > 0 || d.muscle > 0 || d.fatPct > 0)) continue;
    if (typeof date === "string" && (!last || date > last)) last = date;
  }
  return last;
}

// 사용자 입력 없이 확정한다. 단 전부 통과해야 한다:
//   ① muscle·weight 실측 존재  ② 잠금 아님(그 날짜 레코드 없음 — 이중 방어)
//   ③ LBM 오타 가드(0.53~0.61) 통과 — 비율 이상이면 자동 확정을 "보류"하고 초안으로
//     남긴다(카드에서 사용자가 검토 후 수동 확정) — 가드가 차단이 아니라 자동화의
//     승격 조건으로 동작한다. score는 선택(없으면 0 — 기존 수동 스키마와 동일).
// 반환: { drafts, bodyLog, confirmed, changed } — 입력 불변, 호출측(App)이 저장을 수행.
export function autoConfirmDrafts(drafts, bodyLog) {
  const nextDrafts = { ...(drafts || {}) };
  let log = Array.isArray(bodyLog) ? [...bodyLog] : [];
  const confirmed = [];
  const byDate = new Map();
  for (const b of log) if (b && b.date) byDate.set(b.date, b);

  for (const [date, draft] of Object.entries(nextDrafts)) {
    if (!draft || !(draft.muscle > 0) || !(draft.weight > 0)) continue;
    if (checkSmmLbm(draft.muscle, draft.lbm).warn) continue;
    const existing = byDate.get(date);
    // 그날 레코드가 있으면 — 자동 확정분이고 이 초안이 더 최신일 때만 갱신(교체). 사용자
    // 확정·편집분(auto 없음)이나 구자동(sampleTs 없음)은 잠금이라 그대로 둔다.
    if (existing && lockedAgainst(existing, draft.sampleTs, date, draft)) continue;
    const rec = draftToRecord(date, draft, draft.muscle, draft.score);
    if (!rec) continue;
    const autoRec = { ...rec, auto: true };
    log = [...log.filter((b) => b && b.date !== date), autoRec];
    byDate.set(date, autoRec);
    delete nextDrafts[date];
    confirmed.push(date);
  }
  log.sort((a, b) => a.date.localeCompare(b.date));
  return { drafts: nextDrafts, bodyLog: log, confirmed, changed: confirmed.length > 0 };
}
