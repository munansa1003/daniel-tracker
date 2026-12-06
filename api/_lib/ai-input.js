// api/_lib/ai-input.js — AI 분석 API(analyze-*) 입력 검사. 보안 감사 2026-09 P0-2.
//
// 왜: 예전에는 빈 값만 걸렀다. 음식 이름 칸에 700KB 글을 넣으면 그대로 프롬프트가 되어
// 호출 1건이 정상의 약 200배 비용이 됐다(로그인 확인 P0-1을 켜도 로그인한 사람 1명이 같은 일을 할 수 있음).
// 여기서는 "정상 사용에는 절대 안 걸리는 넉넉한 상한"만 건다 — 앱이 보내는 값은 그대로 통과한다.
//
// 규칙 (숫자는 DECISIONS.md 에 이유와 함께 기록):
//   - 음식·운동 이름(query): 문자열, 앞뒤 공백을 뺀 길이 1~500자
//   - 사진(image): base64 문자열, 600만 자 이하(Vercel 본문 한도 4.5MB 보다 큼 — 사실상 형식 검사)
//   - 사진 형식(mediaType): 없으면 image/jpeg(예전과 같음), 있으면 jpeg·png·webp·gif 만
//   - 체성분 코칭(analyze-body): 프롬프트에 끼워 넣는 칸마다 숫자·빈 값·짧은 글(32자 이하)만
//     → 앱이 보내는 숫자·날짜는 프롬프트에 예전과 한 글자도 다르지 않게 들어간다.

export const MAX_QUERY_LEN = 500;
export const MAX_IMAGE_LEN = 6_000_000;
export const MAX_FIELD_STR = 32;
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

// 음식·운동 이름. 통과면 { ok: true, value: 앞뒤 공백 뺀 글 }, 아니면 { ok: false, error }.
export function checkQuery(query) {
  if (typeof query !== "string" || !query.trim()) {
    return { ok: false, error: "query is required" };
  }
  const value = query.trim();
  if (value.length > MAX_QUERY_LEN) {
    return { ok: false, error: `입력이 너무 길어요 (최대 ${MAX_QUERY_LEN}자)` };
  }
  return { ok: true, value };
}

// 사진. 통과면 { ok: true, mediaType }.
export function checkImage(image, mediaType) {
  if (typeof image !== "string" || !image) return { ok: false, error: "image must be a string" };
  if (image.length > MAX_IMAGE_LEN) return { ok: false, error: "사진이 너무 커요" };
  if (mediaType === undefined || mediaType === null || mediaType === "") {
    return { ok: true, mediaType: "image/jpeg" }; // 예전 기본값 그대로
  }
  if (!IMAGE_TYPES.includes(mediaType)) return { ok: false, error: "지원하지 않는 사진 형식이에요" };
  return { ok: true, mediaType };
}

// 프롬프트에 끼워 넣는 한 칸: 빈 값·유한한 숫자·짧은 글만.
function okField(v) {
  if (v === undefined || v === null) return true;
  if (typeof v === "number") return Number.isFinite(v);
  if (typeof v === "string") return v.length <= MAX_FIELD_STR;
  return false;
}

// 하위 묶음(current·previous·…): 없거나(null/undefined) 일반 객체. 끼워 넣는 칸만 검사한다.
function okGroup(obj, fields, required = false) {
  if (obj === undefined || obj === null || obj === false) return !required;
  if (typeof obj !== "object" || Array.isArray(obj)) return false;
  return fields.every(k => okField(obj[k]));
}

// analyze-body 본문에서 프롬프트에 들어가는 칸 전부.
export const BODY_FIELDS = {
  current: ["weight", "muscle", "fatPct", "score"],
  previous: ["date", "weight", "muscle", "fatPct"],
  dietSummary: ["avgP", "avgK", "days"],
  exerciseSummary: ["totalSessions", "avgBurn"],
  goals: ["weight", "fatPct", "muscle"],
};

export function checkBodyPayload(body) {
  const b = body || {};
  if (!b.current) return { ok: false, error: "current body data required" };
  for (const [group, fields] of Object.entries(BODY_FIELDS)) {
    if (!okGroup(b[group], fields, group === "current")) {
      return { ok: false, error: "잘못된 입력이에요" };
    }
  }
  return { ok: true };
}

// 서버 로그에 남길 AI 응답 앞부분(P1-17: 응답에는 싣지 않고 로그로만).
export function logSnippet(text, max = 500) {
  const s = String(text ?? "");
  return s.length > max ? `${s.slice(0, max)}…(+${s.length - max})` : s;
}
