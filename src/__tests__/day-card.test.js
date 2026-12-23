// 톡방 카드 글·재촉 문구(순수 함수) — 2026-12-23 결정: 음식 이름과 칼로리까지, 몸 숫자는 넣지 않는다.
import { describe, it, expect } from "vitest";
import { dayCardText, exerciseBandTitle, readNudges, addNudge, NUDGES, NUDGE_MAX, NUDGE_LEN } from "../dayCard.js";
import { aggregateDay } from "../utils.js";

const date = "2026-12-23";
const meals = [
  { n: "스크램블 에그", p: 26, c: 4, f: 20, k: 300, serving: 1, hour: 7 },
  { n: "우유", p: 7, c: 10, f: 7, k: 130, serving: 1, hour: 7 },
  { n: "소고기 덮밥", p: 42, c: 88, f: 16, k: 664, serving: 1, hour: 12 },
  { n: "닭가슴살 샐러드", p: 38, c: 14, f: 9, k: 290, serving: 1, hour: 18 },
  { n: "현미밥", p: 6, c: 62, f: 2, k: 290, serving: 1, hour: 18 },
];
const exercises = [
  { n: "러닝", duration: 31, kcal: 312, hour: 6 },
  { n: "근력 운동", duration: 45, kcal: 280, hour: 19 },
];

describe("dayCardText", () => {
  it("설계 예시와 글자까지 같다", () => {
    expect(dayCardText({ date, meals, exercises })).toBe([
      "12월 23일 (수)", "💪 러닝 31분 312kcal", "근력 운동 45분 280kcal",
      "🍚 아침 스크램블 에그, 우유", "점심 소고기 덮밥", "저녁 닭가슴살 샐러드, 현미밥", "합계 1,674kcal, 단백질 119g",
    ].join("\n"));
  });

  it("합계는 aggregateDay 와 같다(소수 양 포함)", () => {
    const m = [{ n: "밥", k: 175, p: 3.5, serving: 1.5, hour: 12 }, { n: "두부", k: 170, p: 16, serving: 0.5, hour: 12 }];
    const t = aggregateDay({ meals: m });
    expect(dayCardText({ date, meals: m })).toContain(`합계 ${Math.round(t.k)}kcal, 단백질 ${Math.round(t.p)}g`);
  });

  it("같은 운동은 분·kcal 을 더해 한 줄, kcal 0 이면 kcal 을 적지 않는다", () => {
    const text = dayCardText({ date, exercises: [{ n: "러닝", duration: 20, kcal: 200 }, { n: "스트레칭", duration: 10, kcal: 0 }, { n: "러닝", duration: 11, kcal: 112 }] });
    expect(text).toBe("12월 23일 (수)\n💪 러닝 31분 312kcal\n스트레칭 10분");
  });

  it("같은 끼니의 같은 음식만 합치고, 양의 합이 2 이상 정수일 때만 ×를 붙인다", () => {
    const milk = { n: "우유", k: 100, p: 5 };
    const line = (ms) => dayCardText({ date, meals: ms }).split("\n")[1];
    expect(line([{ ...milk, serving: 1, hour: 7 }, { ...milk, serving: 1, hour: 8 }])).toBe("🍚 아침 우유 ×2");
    expect(line([{ ...milk, serving: 3, hour: 7 }])).toBe("🍚 아침 우유 ×3");
    expect(line([{ ...milk, serving: 0.5, hour: 7 }])).toBe("🍚 아침 우유");
    expect(line([{ ...milk, serving: 1.5, hour: 7 }, { ...milk, serving: 1, hour: 7 }])).toBe("🍚 아침 우유");
    expect(dayCardText({ date, meals: [{ ...milk, serving: 1, hour: 7 }, { ...milk, serving: 1, hour: 12 }] })).not.toContain("×");
  });

  it("운동만·식단만 고를 수 있고, 없는 쪽은 줄이 없다", () => {
    const exOnly = dayCardText({ date, meals, exercises, withMeals: false });
    expect(exOnly).not.toMatch(/🍚|합계|우유/);
    expect(dayCardText({ date, meals, exercises, withEx: false })).not.toMatch(/💪|러닝/);
    expect(dayCardText({ date, meals: [], exercises })).not.toMatch(/🍚|합계/);
    expect(dayCardText({ date, meals, exercises: [] })).not.toContain("💪");
  });

  it("체중·체지방·골격근·목표·컨디션·메모·시각이 섞여 들어와도 글에 나오지 않는다", () => {
    const secret = { weight: 9871, fatPct: 9872, muscle: 9873, goal: 9874, memo: "비밀메모9875", note: "비밀9876", condition: "허리9877", url: "https://x.test/9878", ts: 9879, g: 9880 };
    const text = dayCardText({
      date, ...secret, goals: secret, user: { targetFat: 9881, name: "아무개" },
      meals: meals.map((m) => ({ ...m, ...secret })), exercises: exercises.map((e) => ({ ...e, ...secret })),
    });
    expect(text).not.toMatch(/98[78]\d|비밀|허리|https?:|아무개|\d시|:\d\d/);
    expect(text).toBe(dayCardText({ date, meals, exercises }));
  });

  it("이름이 없거나 값이 빠지거나 깨진 항목이 있어도 NaN·undefined 가 나오지 않는다", () => {
    const text = dayCardText({
      date,
      meals: [null, "x", {}, { n: "  " }, { n: "물" }, { n: "국\n밥", k: NaN, p: undefined, serving: "a", hour: 99 }, { k: 100, p: 1, serving: 1 }],
      exercises: [null, {}, { n: "걷기" }, { n: "러닝", duration: NaN, kcal: "a" }],
    });
    expect(text).not.toMatch(/NaN|undefined|null|object/);
    expect(text).toBe("12월 23일 (수)\n💪 걷기\n러닝\n🍚 새벽 물, 국 밥\n합계 100kcal, 단백질 1g");
    expect(dayCardText({ date, meals: "깨짐", exercises: { a: 1 } })).toBe("12월 23일 (수)");
  });
});

describe("exerciseBandTitle", () => {
  it("워치 운동은 '들어왔어요', 손으로 적은 것은 '기록했어요'", () => {
    expect(exerciseBandTitle([{ n: "근력 운동", duration: 45, hour: 19, source: "watch" }])).toBe("근력 운동 45분이 들어왔어요");
    expect(exerciseBandTitle([{ n: "근력 운동", duration: 45, hour: 19 }])).toBe("근력 운동 45분을 기록했어요");
  });
  it("여러 건이면 가장 늦은 운동 하나, 같은 시각이면 나중에 적은 것", () => {
    expect(exerciseBandTitle([{ n: "근력", duration: 45, hour: 19 }, { n: "러닝", duration: 31, hour: 6 }])).toContain("근력 45분");
    expect(exerciseBandTitle([{ n: "근력", duration: 45, hour: 19, ts: 2 }, { n: "걷기", duration: 10, hour: 19, ts: 1 }])).toContain("근력 45분");
  });
  it("운동이 없으면 null, 분이 없으면 분을 빼고 말한다", () => {
    expect(exerciseBandTitle([])).toBeNull();
    expect(exerciseBandTitle(undefined)).toBeNull();
    expect(exerciseBandTitle([null, { duration: 3 }])).toBeNull();
    expect(exerciseBandTitle([{ n: "걷기" }])).toBe("걷기 기록을 남겼어요");
  });
});

describe("내 문구", () => {
  const ten = Array.from({ length: NUDGE_MAX }, (_, i) => `문구 ${i}`);
  it("더하기: 앞뒤 빈칸을 다듬어 끝에 넣는다", () => {
    expect(addNudge(["가"], "  나가자  ")).toEqual({ list: ["가", "나가자"], error: "" });
  });
  it("10개까지 — 11번째는 막고 목록은 그대로", () => {
    expect(addNudge(ten.slice(0, 9), "새 문구").list).toHaveLength(10);
    const r = addNudge(ten, "새 문구");
    expect(r.list).toEqual(ten);
    expect(r.error).toContain("10개");
  });
  it("60자까지 — 넘으면 60자에서 자르고, 그림 글자를 반으로 가르지 않는다", () => {
    expect(addNudge([], "가".repeat(60)).list[0]).toHaveLength(60);
    expect(addNudge([], "가".repeat(61)).list[0]).toBe("가".repeat(NUDGE_LEN));
    expect(addNudge([], "가".repeat(59) + "💪💪").list[0]).toBe("가".repeat(59) + "💪");
  });
  it("빈칸만 적은 문구와 같은 문구(기본 문구 포함)는 넣지 않는다", () => {
    expect(addNudge([], " \n ")).toMatchObject({ list: [], error: expect.stringContaining("적어") });
    expect(addNudge(["가자"], "가자 ")).toMatchObject({ list: ["가자"], error: expect.stringContaining("이미") });
    expect(addNudge([], NUDGES[0]).error).toContain("이미");
  });
  it("깨진 저장값을 걸러 낸다", () => {
    for (const bad of [undefined, null, "글자", 3, { a: 1 }]) expect(readNudges(bad)).toEqual([]);
    expect(readNudges(["가", null, 3, { x: 1 }, " ", "가", ["나"], "다"])).toEqual(["가", "다"]);
    expect(readNudges([...ten, "넘침"])).toHaveLength(NUDGE_MAX);
  });
});
