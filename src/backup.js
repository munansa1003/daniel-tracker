// JSON 전체 백업/복원 — 순수 로직 (파일 I/O·store 접근은 App에서).
// CSV 내보내기는 사람이 보는 용도라 복원이 불가능했음. 이 모듈이 만드는 JSON은
// 앱의 저장 구조를 그대로 담아 통째로 되살릴 수 있는 유일한 복원 경로다.
export const BACKUP_APP = "daniel-tracker";
export const BACKUP_SCHEMA = 1;

const isDateStr = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

// 전체 백업 객체 생성 (exportedAt은 호출측에서 주입 — 테스트 결정성)
// bodyDrafts(체성분 완성 대기 초안)는 선택 필드 — 비어 있으면 키 자체를 생략해
// 기존 백업과 바이트 단위 동일 유지(구버전 앱은 미지 키를 무시하므로 하위 호환).
// goals에서 백업에 담으면 안 되는 것을 걷어낸다.
// shareLink({token, expiresAt})는 **로그인 없이 열리는 URL의 전체 권한**이다. goals를 통째로
// 담던 옛 동작에서는 백업 파일을 클라우드·메일로 옮기는 순간 살아 있는 토큰이 함께 나갔다
// (2026-08 감사 R-07). 링크는 앱에서 언제든 다시 발급하면 되므로 복원 대상이 아니다.
function sanitizeGoals(goals) {
  if (!goals || typeof goals !== "object") return {};
  const { shareLink, ...rest } = goals;
  return rest;
}

// 앱 안에서 굴러다니는 user 객체는 profile(name·height·age·targetFat)에 계정 식별자
// (uid·email·isOwner)를 얹은 파생값이다. 백업은 클라우드·메일로 옮겨지므로 계산에 쓰이지 않는
// 식별자가 실리면 안 된다 — 호출측이 실수로 user를 넘겨도 여기서 걷어낸다(감사 R-07·R-43).
const PROFILE_IDENTITY_KEYS = ["uid", "email", "isOwner"];
function sanitizeProfile(profile) {
  if (!profile || typeof profile !== "object" || Array.isArray(profile)) return null;
  const out = {};
  for (const k in profile) {
    if (!PROFILE_IDENTITY_KEYS.includes(k) && profile[k] !== undefined) out[k] = profile[k];
  }
  return Object.keys(out).length > 0 ? out : null;
}

// profile(키·나이)은 목표 계산의 입력이다 — 빠지면 복원 후 기본값(175cm/35세)으로 폴백해
// **목표 kcal이 조용히 달라진다**(2026-08 감사 R-43). 백업은 "통째로 되살리는 유일한 경로"이므로
// 계산 입력이 빠져 있으면 안 된다. 선택 필드로 추가해 구버전 백업도 그대로 복원된다.
export function buildBackup({ allDays, bodyLog, goals, customFoods, customExercises, bodyDrafts, profile }, exportedAt) {
  return {
    app: BACKUP_APP,
    schema: BACKUP_SCHEMA,
    exportedAt,
    data: {
      days: allDays || {},
      bodylog: bodyLog || [],
      goals: sanitizeGoals(goals),
      customFoods: customFoods || [],
      customExercises: customExercises || [],
      ...(bodyDrafts && Object.keys(bodyDrafts).length > 0 ? { bodyDrafts } : {}),
      ...(sanitizeProfile(profile) ? { profile: sanitizeProfile(profile) } : {}),
    },
  };
}

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
// 백업 파일 검증 — 복원해도 안전한 형태인지. { ok, error? }
export function validateBackup(obj) {
  if (!obj || typeof obj !== "object") return { ok: false, error: "JSON 형식이 아니에요" };
  if (obj.app !== BACKUP_APP) return { ok: false, error: "이 앱의 백업 파일이 아니에요" };
  if (obj.schema !== BACKUP_SCHEMA) return { ok: false, error: `지원하지 않는 백업 버전(${obj.schema})이에요` };
  const d = obj.data;
  if (!d || typeof d !== "object") return { ok: false, error: "데이터가 비어 있어요" };
  if (!d.days || typeof d.days !== "object" || Array.isArray(d.days)) return { ok: false, error: "일별 기록(days) 형식 오류" };
  for (const k in d.days) {
    if (!isDateStr(k)) return { ok: false, error: `날짜 키 오류: ${k}` };
    const day = d.days[k];
    if (!day || typeof day !== "object" || Array.isArray(day)) return { ok: false, error: `${k} 기록 형식 오류` };
    if (day.meals && !Array.isArray(day.meals)) return { ok: false, error: `${k} meals 형식 오류` };
    if (day.exercises && !Array.isArray(day.exercises)) return { ok: false, error: `${k} exercises 형식 오류` };
    // 빈 항목(null·숫자 등)이 섞이면 화면이 항목을 읽다 멈출 수 있다(#132 Codex 5)
    if ((day.meals || []).some((m) => !isObj(m))) return { ok: false, error: `${k} 식단 항목 형식 오류` };
    if ((day.exercises || []).some((x) => !isObj(x))) return { ok: false, error: `${k} 운동 항목 형식 오류` };
  }
  if (!Array.isArray(d.bodylog)) return { ok: false, error: "체성분(bodylog) 형식 오류" };
  for (const b of d.bodylog) {
    if (!b || !isDateStr(b.date) || typeof b.weight !== "number") return { ok: false, error: "체성분 항목 형식 오류" };
  }
  if (d.bodyDrafts !== undefined) {
    if (!d.bodyDrafts || typeof d.bodyDrafts !== "object" || Array.isArray(d.bodyDrafts)) return { ok: false, error: "체성분 초안(bodyDrafts) 형식 오류" };
    for (const k in d.bodyDrafts) {
      if (!isDateStr(k)) return { ok: false, error: `체성분 초안 날짜 키 오류: ${k}` };
      if (!isObj(d.bodyDrafts[k])) return { ok: false, error: `체성분 초안 항목 형식 오류: ${k}` };
    }
  }
  if (d.profile !== undefined && (!d.profile || typeof d.profile !== "object" || Array.isArray(d.profile))) {
    return { ok: false, error: "프로필(profile) 형식 오류" };
  }
  if (!d.goals || typeof d.goals !== "object" || Array.isArray(d.goals)) return { ok: false, error: "목표(goals) 형식 오류" };
  // 건강 이벤트가 목록이 아니면 검사를 통과한 뒤 홈 화면이 멈추고 다시 켜도 반복됐다(#132 Codex 최종 4)
  if (d.goals.healthEvents !== undefined && (!Array.isArray(d.goals.healthEvents) || d.goals.healthEvents.some((ev) => !isObj(ev)))) return { ok: false, error: "건강 이벤트(healthEvents) 형식 오류" };
  // 이름(n)이 글자가 아니면 음식·운동 검색이 멈춘다(#132 Codex 2차 6)
  const badItem = (x) => !isObj(x) || typeof x.n !== "string";
  if (d.customFoods && (!Array.isArray(d.customFoods) || d.customFoods.some(badItem))) return { ok: false, error: "직접 추가 음식 형식 오류" };
  if (d.customExercises && (!Array.isArray(d.customExercises) || d.customExercises.some(badItem))) return { ok: false, error: "직접 추가 운동 형식 오류" };
  return { ok: true };
}

// 확인 다이얼로그용 요약 — 건수 + 기간
export function summarizeBackup(obj) {
  const d = obj?.data || {};
  const dayKeys = Object.keys(d.days || {}).sort();
  return {
    exportedAt: obj?.exportedAt || null,
    days: dayKeys.length,
    firstDay: dayKeys[0] || null,
    lastDay: dayKeys[dayKeys.length - 1] || null,
    bodyLog: (d.bodylog || []).length,
    customFoods: (d.customFoods || []).length,
    customExercises: (d.customExercises || []).length,
  };
}
