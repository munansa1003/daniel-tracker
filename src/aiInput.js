// AI 분석 글 길이 안내(화면 전용) — 감사 #124 F7.
// 서버(api/_lib/ai-input.js 의 MAX_QUERY_LEN)는 앞뒤 공백을 뺀 글이 500자를 넘으면 "입력이 너무 길어요"로 거절한다.
// 화면은 그 한도를 넘었을 때만 칸 아래에 한 줄로 미리 알려 준다. 평소 입력(수십 자)에는 아무것도 안 보인다.
// 서버 숫자와 같은지는 시험(ai-input-hint.test.js)이 지킨다.
export const AI_QUERY_MAX = 500;

export function aiQueryHint(text) {
  const n = typeof text === "string" ? text.trim().length : 0;
  if (n <= AI_QUERY_MAX) return "";
  return `AI 분석은 ${AI_QUERY_MAX}자까지예요 (지금 ${n.toLocaleString()}자)`;
}

// 체성분 AI 코칭 실패 안내 한 줄 — 감사 #124 F8.
// 400 = 서버 입력 검사에 걸림(체성분 칸에 숫자가 아닌 값 — 손으로 고친 백업을 불러온 경우 등).
// 그 밖(한도·서버 오류)은 서버가 준 짧은 문구 + 다시 해 보라는 말. 서버 원문(raw)은 이미 응답에 없다.
export function coachErrorText(status, error) {
  if (status === 400) return "체성분 기록에 숫자가 아닌 값이 있어 분석할 수 없어요. 최근 기록을 확인해 주세요.";
  const msg = typeof error === "string" && error.trim() ? error.trim().slice(0, 60) : "분석 실패";
  return `${msg} — 잠시 뒤 다시 해 주세요.`;
}
