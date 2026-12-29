// 친구용 목표 계산 — 새로 가입하는 사람의 하루 목표(4걸음 b, 2026-12).
//
// utils.js 의 calcTargets(×1.05 · −175 · 2.2g · 0.6g · 쉬는 날 1,675)는 운영자 한 사람의 실측값이라 다른 사람에게
// 맞지 않는다. 여기는 성별을 넣은 표준 공식이다. 운영자와, 표시(plan)가 없는 옛 프로필은 이 파일을 쓰지 않는다.
//
//   기초대사량 = 10×체중 + 6.25×키 − 5×나이 + (남 5 · 여 −161)      (Mifflin-St Jeor)
//   운동 뺀 하루 소모 = 기초대사량 × 1.4 (+ 적응형 보정)
//   감량 = 하루 소모 − 300, 기초대사량보다 낮으면 기초대사량 · 유지 = 하루 소모 그대로
//   단백질 1.6g/kg · 지방 0.8g/kg · 탄수화물은 나머지(0 아래로 안 내림)
//   쉬는 날(rest) = 감량 목표 그대로. 운동한 만큼 더 먹기만 0 이 된다(utils.MODE_FEEDBACK.rest)

export const FRIEND_ACTIVITY = 1.4;
export const FRIEND_DEFICIT = 300;
export const FRIEND_PROTEIN = 1.6;
export const FRIEND_FAT = 0.8;
const SEX_TERM = { m: 5, f: -161 };

// 받는 범위. 성인용 공식이라 19세 미만은 받지 않는다.
export const LIMITS = {
  height: { min: 100, max: 230 },
  age: { min: 19, max: 100 },
  startWeight: { min: 30, max: 250 },
};
const within = (key, v) => typeof v === "number" && v >= LIMITS[key].min && v <= LIMITS[key].max;
const isSex = (v) => v === "f" || v === "m";

/* 프로필이 어느 계산을 쓰는가.
     "legacy" 운영자이거나 표시가 하나도 없는 프로필 → utils.js 그대로
     "std"    표시가 온전한 친구 → 이 파일
     "broken" 표시가 있는데 값이 깨졌다 → 남의 숫자로 계산하지 않고 가입 화면에서 다시 묻는다 */
export function planState(profile, isOwner = false) {
  if (isOwner || !profile || typeof profile !== "object") return "legacy";
  if (["plan", "sex", "startWeight"].every((k) => profile[k] === undefined)) return "legacy";
  const ok = profile.plan === "std" && isSex(profile.sex)
    && ["height", "age", "startWeight"].every((k) => within(k, profile[k]));
  return ok ? "std" : "broken";
}
// 앱 안의 user(프로필 + isOwner)가 친구 계산을 쓰는가
export const isFriendPlan = (user) => planState(user, !!user?.isOwner) === "std";

export function friendBmr(weight, { height, age, sex }) {
  return 10 * weight + 6.25 * height - 5 * age + SEX_TERM[sex];
}

export function friendTargets(weight, profile, mode = "cut", adjust = 0) {
  const bmr = friendBmr(weight, profile);
  const spend = bmr * FRIEND_ACTIVITY + adjust;
  const k = mode === "maintain" ? Math.round(spend) : Math.max(Math.round(spend - FRIEND_DEFICIT), Math.round(bmr));
  const p = Math.round(weight * FRIEND_PROTEIN);
  const f = Math.round(weight * FRIEND_FAT);
  const c = Math.max(0, Math.round((k - p * 4 - f * 9) / 4));
  return { p, c, f, k, weight: Math.round(weight * 10) / 10 };
}

// makeDayTargets 에 끼우는 계산 함수. 친구가 아니면 null(= utils.js 의 기본 계산)
export const friendCalc = (user) => (isFriendPlan(user) ? (weight, mode, adjust) => friendTargets(weight, user, mode, adjust) : null);

/* ── 가입 화면 ── */
const blank = (v) => v === undefined || v === null || String(v).trim() === "";
const round1 = (n) => Math.round(n * 10) / 10;

/* 적은 글자 → 저장할 값. 미리 보기와 저장이 같은 값을 쓰도록 한 곳에서 바꾼다.
   problem: 시작할 수 없는 까닭 한 줄(다 됐으면 null) · bad: 범위를 벗어난 칸 이름들 */
export function readSetup({ name, sex, height, age, startWeight }) {
  const value = {
    sex: isSex(sex) ? sex : null,
    height: blank(height) ? null : round1(Number(height)),
    age: blank(age) ? null : Math.floor(Number(age)),
    startWeight: blank(startWeight) ? null : round1(Number(startWeight)),
  };
  const numeric = ["height", "age", "startWeight"];
  const bad = numeric.filter((k) => value[k] !== null && !within(k, value[k]));
  const missing = [!value.sex && "성별", value.height === null && "키", value.age === null && "나이", value.startWeight === null && "지금 체중"].filter(Boolean);
  const reason = {
    height: "키는 100~230cm 사이로 적어 주세요",
    age: value.age !== null && value.age < LIMITS.age.min ? "성인용 계산이라 19세부터 쓸 수 있어요" : "나이는 19~100세 사이로 적어 주세요",
    startWeight: "체중은 30~250kg 사이로 적어 주세요",
  };
  const named = !blank(name);
  const problem = bad.length ? reason[bad[0]]
    : !named || missing.length ? `아직 안 적은 칸: ${[!named && "이름", ...missing].filter(Boolean).join(" · ")}`
    : null;
  return { value, bad, missing, problem, ready: !bad.length && !missing.length };
}

/* 백업의 프로필을 되돌릴 때 — 친구의 계산 표시가 없거나 깨진 백업이면 지금 값을 지킨다.
   그대로 넣으면 운영자용 숫자로 조용히 바뀐다. 운영자와 옛 프로필은 백업 그대로(예전과 같음). */
export function restoreProfile(current, restored, isOwner = false) {
  const next = pickRestored(current, restored, isOwner);
  // 동의 기록은 백업이 아니라 지금 계정의 것이다 — 옛 백업을 넣었다고 다시 묻거나, 남의 동의가 들어오지 않게(4걸음 d)
  if (isOwner || !current?.consent || next === current) return next;
  return { ...next, consent: current.consent };
}
function pickRestored(current, restored, isOwner) {
  const now = planState(current, isOwner), next = planState(restored, isOwner);
  if (next === "broken" && now !== "std") return current;
  if (now !== "std" || next === "std") return restored;
  const { plan, sex, height, age, startWeight } = current;
  return { ...restored, plan, sex, height, age, startWeight };
}
