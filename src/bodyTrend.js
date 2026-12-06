// 체성분 7일 평균선 — 화면 표시용 계산(문서 unslop-audit §3-1, D8 다음 줄).
// 저장 값·bodyMetrics.js·골든셋과 무관하다. 그날 하루 값보다 흐름을 보여 주려고 화면에서만 계산한다.
//
// 규칙: 각 측정일 d에 대해 "d를 포함해 앞 7일(d-6 ~ d) 안에 있는 측정값"의 평균.
//       0 이하·숫자가 아닌 값(골격근 미입력 0 등)은 빼고 평균한다. 남는 값이 없으면 null.

const DAY = 86400000;
// "YYYY-MM-DD" → 날짜 번호(일). 시간대에 흔들리지 않게 UTC 정오로 계산한다.
export const dayNum = (d) => Math.round(Date.parse(`${d}T12:00:00Z`) / DAY);

const valid = (v) => typeof v === "number" && Number.isFinite(v) && v > 0;
const round1 = (v) => Math.round(v * 10) / 10;

// log: 날짜 오름차순 [{ date, weight, muscle, fatPct }] · key: "weight" | "muscle" | "fatPct"
// 반환: log와 같은 길이의 배열(소수 첫째 자리 반올림, 값이 없으면 null)
export function rollingAverage(log, key, days = 7) {
  if (!Array.isArray(log)) return [];
  const nums = log.map((b) => dayNum(b.date));
  return log.map((_, i) => {
    let sum = 0, n = 0;
    for (let j = 0; j < log.length; j++) {
      if (nums[j] <= nums[i] && nums[j] > nums[i] - days && valid(log[j][key])) { sum += log[j][key]; n++; }
    }
    return n > 0 ? round1(sum / n) : null;
  });
}

// 마지막 측정일의 7일 평균에 들어간 측정 개수(화면 글자 "7일 평균 · N회"용, 감사 #116 F3).
// rollingAverage 와 같은 창·같은 거르기. 값이 없으면 0.
export function lastWindowCount(log, key, days = 7) {
  if (!Array.isArray(log) || !log.length) return 0;
  const last = dayNum(log[log.length - 1].date);
  return log.filter((b) => { const d = dayNum(b.date); return d <= last && d > last - days && valid(b[key]); }).length;
}

// 지난주 대비 변화: 최신 7일 평균 − (최신 측정일보다 7일 이상 앞선 마지막 측정일의 7일 평균).
// 비교할 날이 없거나 평균이 없으면 null.
export function weeklyChange(log, avgs, days = 7) {
  const c = changeSince(log, avgs, days);
  return c ? c.diff : null;
}

// weeklyChange와 같은 비교에 "비교한 날이 최신 측정일보다 며칠 앞인지(gap)"를 함께 돌려준다.
// 측정 공백 뒤 첫 측정이면 gap이 커진다 — 화면은 이 값으로 "지난주보다"와 "N일 전보다"를 가른다
// (감사 #116 F1: 3.5개월 전과 비교한 값을 "지난주보다"라고 쓰던 문제). 반환 { diff, gap } 또는 null.
export function changeSince(log, avgs, days = 7) {
  if (!Array.isArray(log) || log.length < 2 || !Array.isArray(avgs)) return null;
  const n = log.length - 1;
  const last = dayNum(log[n].date);
  let k = -1;
  for (let i = n - 1; i >= 0; i--) { if (dayNum(log[i].date) <= last - days) { k = i; break; } }
  if (k < 0 || avgs[n] == null || avgs[k] == null) return null;
  return { diff: round1(avgs[n] - avgs[k]), gap: last - dayNum(log[k].date) };
}

// 변화 칩 문구의 비교 대상 이름. 7~13일 전이면 "지난주", 그보다 오래면 "N일 전"(공백을 숨기지 않게).
export const changeLabel = (gap) => (gap <= 13 ? "지난주" : `${gap}일 전`);
