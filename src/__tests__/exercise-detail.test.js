// 거리·페이스·평균 심박(km·pace·hr) — 글자로 바꾸기, 고치기, 복사, 톡방 글, AI 공유 글. 숫자는 모두 지어낸 값.
import { describe, it, expect } from "vitest";
import { kmText, paceText, paceParts, hrText } from "../exerciseDetail.js";
import { applyExerciseEdit, recalcExerciseKcal } from "../importMerge.js";
import { asManualCopy, itemId, indexOfItem } from "../recordSafety.js";
import { dayCardText, exerciseBandTitle } from "../dayCard.js";
import { buildAnalysisPackage, isStrength } from "../analysisExport.js";
import { aggregateDay } from "../utils.js";

const run = { n: "러닝", m: 8, memo: "", duration: 31, kcal: 312, hour: 6, ts: 1, source: "watch", importKey: "k", device: "HAE", km: 5.12, pace: 365, hr: 148 };
const bike = { n: "사이클링", duration: 95, kcal: 640, hour: 10, source: "watch", km: 38.2, pace: 149, hr: 139 };
const swim = { n: "수영", duration: 42, kcal: 380, hour: 7, source: "watch", km: 1.25, pace: 2016, hr: 131 };
const soccer = { n: "축구", duration: 80, kcal: 700, hour: 20, source: "watch", km: 7.4, pace: 649, hr: 155 };
const lift = { n: "근력 운동", duration: 45, kcal: 280, hour: 19, source: "watch", hr: 118 };
const strip = ({ km, pace, hr, ...e }) => e;   // 새 칸이 생기기 전의 기록

describe("글자로 바꾸기", () => {
  it("운동마다 정해 둔 모양", () => {
    expect([kmText(run), paceText(run), hrText(run)]).toEqual(["5.1km", "6분 05초/km", "148"]);
    expect([kmText(bike), paceText(bike)]).toEqual(["38.2km", "24.2km/h"]);
    expect([kmText(swim), paceText(swim)]).toEqual(["1,250m", "3분 22초/100m"]);
    expect([kmText(soccer), paceText(soccer)]).toEqual(["7.4km", ""]);
    expect(kmText({ n: "걷기", km: 0.85 })).toBe("0.85km");
    expect(paceText({ n: "하이킹", pace: 899.6 })).toBe("15분 00초/km"); // 59.6초가 60초로 보이지 않는다
  });
  it("없거나 이상한 값은 빈 글자 — 0km 라고 쓰지 않는다", () => {
    for (const e of [undefined, null, {}, { n: "러닝" }, { n: "러닝", km: 0, pace: 0, hr: 0 }, { n: "러닝", km: "5", pace: "365", hr: "148" }, { n: "러닝", km: NaN, pace: Infinity, hr: 300 }]) {
      expect([kmText(e), paceText(e), hrText(e), paceParts(e)]).toEqual(["", "", "", null]);
    }
  });
  it("근력인지는 앱의 분류를 따른다", () => {
    expect(["근력 운동", "벤치프레스", "스쿼트", "플랭크"].every(isStrength)).toBe(true);
    expect(["러닝", "스트레칭", "계단 오르기", undefined].some(isStrength)).toBe(false);
  });
});

describe("고치기·복사", () => {
  it("시간을 고치면 kcal 과 페이스가 같은 비율로 바뀌고 거리·심박은 그대로", () => {
    const e = applyExerciseEdit({ ...run, duration: 30, kcal: 300, pace: 360 }, { duration: 45, hour: 7, memo: "강변" }, 74);
    expect(e).toMatchObject({ duration: 45, kcal: 450, pace: 540, km: 5.12, hr: 148, hour: 7, memo: "강변" });
  });
  it("메모만 고치면 아무 숫자도 바뀌지 않는다", () => {
    expect(applyExerciseEdit(run, { duration: 31, hour: 6, memo: "x" }, 74)).toEqual({ ...run, memo: "x" });
  });
  it("페이스가 없던 운동에는 칸을 만들지 않고, kcal 은 예전 계산 그대로", () => {
    const manual = { n: "러닝", m: 8, duration: 30, kcal: 296, hour: 6 };
    const e = applyExerciseEdit(manual, { duration: 40, hour: 6, memo: "" }, 74);
    expect("pace" in e).toBe(false);
    expect(e.kcal).toBe(recalcExerciseKcal(manual, 40, 74));
  });
  it("다른 날로 복사하면 거리·페이스·심박이 빠지고 시간·kcal 은 따라간다", () => {
    const c = asManualCopy(run);
    expect(c).toEqual({ n: "러닝", m: 8, memo: "", duration: 31, kcal: 312, hour: 6, ts: 1 });
    expect(run.km).toBe(5.12); // 원본은 그대로
  });
  it("새 칸은 하루 합계에 들어가지 않는다", () => {
    expect(aggregateDay({ exercises: [run, lift] })).toEqual(aggregateDay({ exercises: [strip(run), strip(lift)] }));
  });
  it("이름표는 순서가 바뀌어도 같은 운동을 가리키고, 이름·시각이 같은 옛 기록도 구분한다", () => {
    const a = { n: "걷기" }, b = { n: "걷기" }, list = [a, run, b];
    const id = itemId(list, 2);
    expect(indexOfItem(list, id)).toBe(2);
    expect(indexOfItem([lift, a, run, b], id)).toBe(3);
    expect(indexOfItem([a, run], id)).toBe(-1);
  });
});

describe("톡방 글", () => {
  const date = "2026-12-24";
  const text = (exercises) => dayCardText({ date, exercises });
  it("거리는 이름 뒤에, 심박과 페이스는 넣지 않는다", () => {
    expect(text([run, swim, bike, soccer, lift])).toBe([
      "12월 24일 (목)", "💪 러닝 5.1km 31분 312kcal", "수영 1,250m 42분 380kcal", "사이클링 38.2km 95분 640kcal", "축구 7.4km 80분 700kcal", "근력 운동 45분 280kcal",
    ].join("\n"));
    const marked = [run, swim, bike, soccer, lift].map((e, i) => ({ ...e, hr: 231 + i }));
    expect(text(marked)).toBe(text([run, swim, bike, soccer, lift]));
    expect(text(marked)).not.toMatch(/심박|23\d|bpm|초\//);
  });
  it("같은 이름은 합친 운동 모두에 거리가 있을 때만 거리를 더한다", () => {
    const second = { ...run, duration: 20, kcal: 200, km: 3.11 };
    expect(text([run, second])).toContain("러닝 8.2km 51분 512kcal");
    expect(text([run, strip(second)])).toContain("러닝 51분 512kcal");
    expect(text([strip(second), run])).toContain("러닝 51분 512kcal");
  });
  it("새 칸이 없으면 예전 글과 한 글자도 다르지 않다", () => {
    expect(text([strip(run), strip(lift)])).toBe("12월 24일 (목)\n💪 러닝 31분 312kcal\n근력 운동 45분 280kcal");
  });
  it("알림 띠 제목에도 거리, 심박은 없다", () => {
    expect(exerciseBandTitle([run])).toBe("러닝 5.1km 31분이 들어왔어요");
    expect(exerciseBandTitle([strip(run)])).toBe("러닝 31분이 들어왔어요");
    expect(exerciseBandTitle([lift])).toBe("근력 운동 45분이 들어왔어요");
  });
});

describe("AI 공유 글", () => {
  const pkg = (days) => buildAnalysisPackage({ allDays: days, targets: { k: 1570 }, targetsByMode: { cut: { k: 1570 } } }, { start: "2026-12-20", end: "2026-12-24" }, "2026-12-24", { detail: true });
  const day = (...exercises) => ({ mode: "cut", meals: [], exercises });
  it("상세 줄: 온 값만 괄호로 붙인다", () => {
    const t = pkg({ "2026-12-22": day(run, swim, bike, lift, soccer) });
    expect(t).toContain("06시 ⌚러닝 31분 312 (5.12km, 6:05/km, 심박 148)");
    expect(t).toContain("⌚수영 42분 380 (1.25km, 3:22/100m, 심박 131)");
    expect(t).toContain("⌚사이클링 95분 640 (38.2km, 24.2km/h, 심박 139)");
    expect(t).toContain("⌚축구 80분 700 (7.4km, 심박 155)");
    expect(t).toContain("⌚근력 운동 45분 280 (심박 118)");
  });
  it("종목별 집계: 모두 있으면 합만, 일부면 몇 번의 합인지 밝힌다", () => {
    expect(pkg({ "2026-12-21": day(run), "2026-12-22": day({ ...run, km: 4 }) })).toContain("- 러닝: 2회 · 총 62분 · 624kcal · 거리 9.1km\n");
    expect(pkg({ "2026-12-21": day(run), "2026-12-22": day(strip(run)) })).toContain("- 러닝: 2회 · 총 62분 · 624kcal · 거리 5.1km(2회 중 1회)\n");
  });
  it("새 칸이 없으면 괄호도 거리도 없고, 새 칸이 있는 글에서 그 부분만 빼면 똑같다", () => {
    const now = pkg({ "2026-12-21": day(run, lift), "2026-12-22": day(bike) });
    const old = pkg({ "2026-12-21": day(strip(run), strip(lift)), "2026-12-22": day(strip(bike)) });
    expect(old).toContain("06시 ⌚러닝 31분 312 · 19시 ⌚근력 운동 45분 280\n");
    expect(old).toContain("- 러닝: 1회 · 총 31분 · 312kcal\n");
    expect(now.replace(/ \([^()]*심박 \d+\)/g, "").replace(/ · 거리 [\d.]+km/g, "")).toBe(old);
  });
});
