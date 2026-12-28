// 전부 지어낸 샘플. 실제 사람의 기록이 아니다.
import { seed } from "./fake-firestore.js";
import { WHO } from "./who.js";
const pad = (n) => String(n).padStart(2, "0");
const dayStr = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };
const MENU = [
  { n: "그릭요거트 150g", k: 140, p: 14, c: 8, f: 5, hour: 7 }, { n: "바나나 1개", k: 105, p: 1, c: 27, f: 0, hour: 7 }, { n: "삶은 달걀 2개", k: 150, p: 13, c: 1, f: 10, hour: 8 },
  { n: "현미밥 200g", k: 300, p: 6, c: 65, f: 2, hour: 12 }, { n: "닭가슴살 150g", k: 165, p: 35, c: 0, f: 2, hour: 12 }, { n: "된장국", k: 60, p: 4, c: 6, f: 2, hour: 12 },
  { n: "연어 스테이크 150g", k: 310, p: 30, c: 0, f: 20, hour: 19 }, { n: "고구마 150g", k: 190, p: 2, c: 45, f: 0, hour: 19 },
];
const root = "users/demo-" + WHO + "/data/";
const put = (k, value) => seed(root + k, { value, updatedAt: "2026-01-01T00:00:00.000Z" });

export function seedDemo() {
  seed("members/demo-" + WHO, { ok: 1 });
  if (WHO === "new") return; // 막 로그인한 친구 — 프로필도 기록도 없다
  const friend = WHO === "friend";
  put("profile", friend
    ? { name: "친구", sex: "f", height: 160, age: 30, startWeight: 55, plan: "std", color: "#4a8fc9", createdAt: dayStr(45) + "T03:00:00.000Z" }
    : { name: "기존", height: 174, age: 35, targetFat: 16, color: "#d4af37", createdAt: dayStr(200) + "T03:00:00.000Z" });
  const size = friend ? 1 : 1.4; // 체격이 큰 쪽은 같은 음식을 더 먹는다
  const body = [];
  for (let n = 45; n >= 0; n--) {
    const date = dayStr(n), rest = n % 7 === 4;
    if (n % 3 === 0) body.push(friend
      ? { date, weight: +(54 + n * 0.022).toFixed(1), muscle: 21.2, fatPct: +(26 + n * 0.03).toFixed(1) }
      : { date, weight: +(72 + n * 0.03).toFixed(1), muscle: 33.4, fatPct: +(17 + n * 0.03).toFixed(1) });
    if (n === 12) continue; // 기록이 빈 날
    const meals = MENU.filter((_, i) => (n === 0 ? i < 6 : (i + n) % 9 !== 0)).map((m, i) => ({ ...m, u: "1인분", serving: size, ts: i + 1 }));
    if (n % 7 === 2) meals.push({ n: "치킨 3조각", u: "3조각", k: 620, p: 38, c: 24, f: 40, hour: 21, serving: 1, ts: 20 });
    const exercises = rest ? [] : n % 2 ? [{ n: "걷기", m: 4, duration: 40, kcal: friend ? 150 : 200, hour: 20, ts: 30 }] : [{ n: "스쿼트", m: 5, duration: 45, kcal: friend ? 200 : 280, hour: 18, ts: 31 }];
    put("day:" + date, { mode: "cut", meals, exercises, ...(rest ? { dayType: "rest" } : {}) });
  }
  put("bodylog", body);
}
