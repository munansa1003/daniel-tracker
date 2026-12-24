// 근력 부위·대표 종목(parts·lifts) — 읽기, 글자, 며칠 전, 지난번, 저장 모양, 톡방 글, AI 공유 글. 숫자는 모두 지어낸 값.
import { describe, it, expect } from "vitest";
import {
  PARTS, readParts, readLifts, partsText, liftNums, asksPart, fieldNumber, buildLifts, liftDraft,
  partsRest, restText, recentLifts, liftChoices,
} from "../exerciseDetail.js";
import { applyExerciseEdit, recalcExerciseKcal } from "../importMerge.js";
import { asManualCopy } from "../recordSafety.js";
import { buildBackup, validateBackup } from "../backup.js";
import { dayCardText } from "../dayCard.js";
import { buildAnalysisPackage } from "../analysisExport.js";
import { aggregateDay } from "../utils.js";

const bench = { n: "벤치프레스", kg: 60, reps: 10, sets: 3 };
const plain = { n: "근력 운동", m: 5, memo: "", duration: 45, kcal: 280, hour: 19, ts: 1, source: "watch", importKey: "k", hr: 118 };
const full = { ...plain, parts: ["가슴", "팔"], lifts: [bench] };
const exs = (...exercises) => ({ exercises });

describe("읽기와 글자", () => {
  it("부위는 정해 둔 순서, 여섯 곳이면 전신", () => {
    expect(partsText({ parts: ["팔", "가슴"] })).toBe("가슴, 팔");
    expect(partsText({ parts: PARTS })).toBe("전신");
    expect(partsText(plain)).toBe("");
  });
  it("맨몸이면 무게를 쓰지 않는다", () => {
    expect(liftNums(bench)).toBe("60kg × 10회 × 3세트");
    expect(liftNums({ n: "팔굽혀펴기", reps: 20, sets: 3 })).toBe("20회 × 3세트");
  });
  it("깨진 값은 거르고 멈추지 않는다 — 무게만 이상하면 무게만 뺀다", () => {
    for (const bad of [undefined, null, {}, { parts: "가슴", lifts: "벤치" }, { parts: { 0: "가슴" }, lifts: [null, 3, {}, { n: 5, reps: 1, sets: 1 }] }, { parts: [null, "목"], lifts: [{ ...bench, reps: "10" }, { ...bench, sets: 21 }, { ...bench, n: " " }] }]) {
      expect([readParts(bad), readLifts(bad)]).toEqual([[], []]);
    }
    for (const kg of ["60", NaN, 0, -5, 501]) expect(readLifts({ lifts: [{ ...bench, kg }] })).toEqual([{ n: "벤치프레스", reps: 10, sets: 3 }]);
    expect(readLifts({ lifts: [{ ...bench, n: "가".repeat(30) }] })[0].n).toBe("가".repeat(20));
  });
  it("부위 적기는 이름이 근력 운동이고 둘 다 빈 기록만", () => {
    expect(asksPart(plain)).toBe(true);
    expect(asksPart({ ...plain, parts: "가슴" })).toBe(true); // 깨진 값은 안 적은 것과 같다
    for (const e of [{ ...plain, parts: ["등"] }, { ...plain, lifts: [bench] }, { ...plain, n: "벤치프레스" }, { ...plain, n: "하체 근력" }, { ...plain, n: "러닝" }, undefined]) expect(asksPart(e)).toBe(false);
  });
});

describe("적은 글자를 저장할 값으로", () => {
  it("범위를 벗어나면 끝값, 못 읽으면 null", () => {
    expect(["0.1", "57.54", "500", "999"].map((t) => fieldNumber("kg", t))).toEqual([0.1, 57.5, 500, 500]);
    expect(["", ".", "0", "0.04"].map((t) => fieldNumber("kg", t))).toEqual([null, null, null, null]);
    expect(["0", "1", "100", "101", ""].map((t) => fieldNumber("reps", t))).toEqual([1, 1, 100, 100, null]);
    expect(["0", "20", "21"].map((t) => fieldNumber("sets", t))).toEqual([1, 20, 20]);
  });
  it("저장 모양: 종목까지 · 직접 적은 종목 · 맨몸 · 이름 없음", () => {
    expect(buildLifts(liftDraft("벤치프레스", bench))).toEqual([bench]);
    expect(buildLifts({ n: "  펙덱   플라이 ", kg: "35.5", reps: "12", sets: "4" })).toEqual([{ n: "펙덱 플라이", kg: 35.5, reps: 12, sets: 4 }]);
    const body = buildLifts(liftDraft("플랭크"))[0];
    expect(body).toEqual({ n: "플랭크", reps: 10, sets: 3 });
    expect("kg" in body).toBe(false);
    expect(buildLifts({ n: " ", kg: "60", reps: "10", sets: "3" })).toEqual([]);
    expect(buildLifts(null)).toEqual([]);
    expect(buildLifts({ n: "런지", kg: "", reps: "", sets: "" })).toEqual([{ n: "런지", reps: 10, sets: 3 }]);
  });
});

describe("고치기·복사·백업", () => {
  const base = { duration: 45, hour: 19, memo: "" };
  it("다섯 경우에 저장된 기록의 모양", () => {
    const save = (parts, draft, from = plain) => applyExerciseEdit(from, { ...base, parts, lifts: buildLifts(draft) }, 74);
    expect(save(["가슴"], null)).toEqual({ ...plain, parts: ["가슴"] });
    expect(save(["가슴", "팔"], liftDraft("벤치프레스", bench))).toEqual(full);
    expect(save(["가슴"], { n: "펙덱", kg: "30", reps: "12", sets: "3" })).toEqual({ ...plain, parts: ["가슴"], lifts: [{ n: "펙덱", kg: 30, reps: 12, sets: 3 }] });
    expect(save(["코어"], liftDraft("플랭크"))).toEqual({ ...plain, parts: ["코어"], lifts: [{ n: "플랭크", reps: 10, sets: 3 }] });
    const none = save([], null, full);
    expect(none).toEqual(plain);
    expect(Object.keys(none)).not.toEqual(expect.arrayContaining(["parts"]));
    expect(Object.keys(none)).not.toEqual(expect.arrayContaining(["lifts"]));
  });
  it("부위를 보내지 않는 고치기는 적은 것을 건드리지 않는다", () => {
    expect(applyExerciseEdit(full, base, 74)).toEqual(full);
  });
  // 감사 #139 F1 — 손 입력·복사본은 kcal 이 MET × 지금 체중이라, 체중이 달라지면 부위만 적어도 바뀌었다
  it.each([["복사본", asManualCopy(plain)], ["손 입력", { n: "벤치프레스", m: 6, duration: 45, kcal: 333, hour: 19, ts: 2 }], ["워치", plain], ["소수 분", { ...asManualCopy(plain), duration: 45.5 }]])("%s: 분을 안 바꾸면 저장된 kcal 그대로", (_, ex) => {
    for (const weight of [60, 74, 90]) {
      expect(applyExerciseEdit(ex, { ...base, memo: "x", parts: ["가슴"], lifts: [bench] }, weight).kcal).toBe(ex.kcal);
      expect(applyExerciseEdit(ex, { ...base, parts: [], lifts: [] }, weight).kcal).toBe(ex.kcal);
    }
  });
  it("분을 바꾸면 예전 계산 그대로, 근력이 아닌 손 입력도 예전 그대로", () => {
    const copy = asManualCopy(plain);
    for (const ex of [copy, plain]) expect(applyExerciseEdit(ex, { ...base, duration: 60, parts: ["가슴"], lifts: [] }, 80).kcal).toBe(recalcExerciseKcal(ex, 60, 80));
    const jog = { n: "러닝", m: 8, duration: 45, kcal: 400, hour: 19 };
    expect(applyExerciseEdit(jog, base, 80).kcal).toBe(480);
  });
  it("소모 kcal 과 하루 합계는 바뀌지 않는다", () => {
    expect(aggregateDay(exs(full))).toEqual(aggregateDay(exs(plain)));
  });
  it("다른 날로 복사하면 부위·종목은 따라가고 심박은 빠진다", () => {
    const c = asManualCopy(full);
    expect([c.parts, c.lifts, "hr" in c, "source" in c]).toEqual([full.parts, full.lifts, false, false]);
  });
  it("백업 검사를 통과하고 내용이 그대로 남는다", () => {
    const dump = JSON.parse(JSON.stringify(buildBackup({ allDays: { "2026-12-24": { meals: [], exercises: [full] } }, bodyLog: [], goals: {}, profile: {} }, "2026-12-24T12:00:00.000Z")));
    expect(validateBackup(dump)).toMatchObject({ ok: true });
    expect(JSON.stringify(dump)).toContain(JSON.stringify(full));
  });
});

describe("며칠 전·지난번", () => {
  const P = (...parts) => exs({ ...plain, parts });
  it("해·달·윤일을 넘어도 맞고, 보고 있는 날과 그 뒤는 세지 않는다", () => {
    const days = { "2026-12-31": P("가슴"), "2026-12-30": P("가슴", "등"), "2027-01-02": P("하체"), "2027-01-03": P("코어") };
    expect(partsRest(days, "2027-01-02")).toEqual({ 가슴: 2, 등: 3 });
    expect(partsRest(days, "2027-01-01")).toEqual({ 가슴: 1, 등: 2 });
    expect(partsRest({ "2028-02-28": P("팔") }, "2028-03-01")).toEqual({ 팔: 2 });
    expect([1, 2, undefined].map(restText)).toEqual(["어제", "2일 전", "기록 없음"]);
  });
  it("60일까지만", () => {
    const days = { "2026-10-25": P("가슴"), "2026-10-24": P("등") };
    expect(partsRest(days, "2026-12-24")).toEqual({ 가슴: 60 });
  });
  it("지난번 종목은 가장 최근 것 하나, 보고 있는 날과 그 뒤는 쓰지 않는다", () => {
    const L = (kg, hour = 19) => ({ ...plain, hour, parts: ["가슴"], lifts: [{ ...bench, kg }] });
    const days = { "2026-12-10": exs(L(50)), "2026-12-19": exs(L(55, 7), L(57.5)), "2026-12-24": exs(L(70)), "2026-12-25": exs(L(80)) };
    expect(recentLifts(days, "2026-12-24")).toEqual([{ ...bench, kg: 57.5, date: "2026-12-19", parts: ["가슴"] }]);
  });
  it("깨진 날이 섞여도 멈추지 않는다", () => {
    const days = { "2026-12-22": null, "2026-12-21": { exercises: "x" }, "2026-12-20": exs(null, { parts: "등", lifts: {} }, full) };
    expect(partsRest(days, "2026-12-24")).toEqual({ 가슴: 4, 팔: 4 });
    expect(recentLifts(days, "2026-12-24").map((l) => l.n)).toEqual(["벤치프레스"]);
    expect([partsRest(undefined, "2026-12-24"), recentLifts(undefined, "2026-12-24")]).toEqual([{}, []]);
  });
  it("종목 칩: 전에 적은 것 먼저, 일곱 개까지, 고른 것은 늘 보인다", () => {
    expect(liftChoices(["가슴", "팔"], [])).toEqual(["벤치프레스", "덤벨 프레스", "팔굽혀펴기", "덤벨 컬", "케이블 푸시다운"]);
    const recent = [{ n: "펙덱", parts: ["가슴"] }, { n: "스쿼트", parts: ["가슴", "하체"] }, { n: "팔굽혀펴기", parts: ["가슴"] }];
    expect(liftChoices(["가슴"], recent)).toEqual(["펙덱", "팔굽혀펴기", "벤치프레스", "덤벨 프레스"]); // 스쿼트는 하체 종목
    const all = liftChoices(PARTS, []);
    expect(all).toHaveLength(7);
    expect(all).toEqual(expect.arrayContaining(["벤치프레스", "바벨로우", "숄더프레스", "덤벨 컬", "스쿼트", "행잉 레그 레이즈"]));
    expect(liftChoices(["등"], [], "벤치프레스")[0]).toBe("벤치프레스");
    expect(liftChoices([], [], "벤치프레스")).toEqual(["벤치프레스"]);
    expect(liftChoices(PARTS, [], "펙덱")).toHaveLength(7);
  });
});

describe("톡방 글", () => {
  const text = (...exercises) => dayCardText({ date: "2026-12-24", exercises });
  it("부위는 이름 뒤 괄호, 종목은 다음 줄. 심박은 없다", () => {
    expect(text(full)).toBe("12월 24일 (목)\n💪 근력 운동(가슴, 팔) 45분 280kcal\n벤치프레스 60kg × 10회 × 3세트");
  });
  it("같은 날 두 번이면 부위를 합친다", () => {
    expect(text(full, { ...plain, duration: 20, kcal: 100, parts: ["하체", "가슴"] })).toBe("12월 24일 (목)\n💪 근력 운동(가슴, 팔, 하체) 65분 380kcal\n벤치프레스 60kg × 10회 × 3세트");
  });
  it("안 적었으면 예전 글 그대로", () => {
    expect(text(plain)).toBe("12월 24일 (목)\n💪 근력 운동 45분 280kcal");
  });
});

describe("AI 공유 글", () => {
  const pkg = (days) => buildAnalysisPackage({ allDays: days, targets: { k: 1570 }, targetsByMode: { cut: { k: 1570 } } }, { start: "2026-12-14", end: "2026-12-24" }, "2026-12-24", { detail: true });
  const day = (...exercises) => ({ mode: "cut", meals: [], exercises });
  const OLD_NOTE = "(근력 = 워치 자동 수신 세션 한 덩어리 — 부위 정보가 없어 상체/하체/코어로 나뉘지 않는다.\n 상체·하체·코어 비중은 부위명이 적힌 기록만 반영되므로, 근력 비중이 크면 부위 구성비는 참고용이다)\n";
  const now = pkg({ "2026-12-15": day(plain), "2026-12-21": day(full), "2026-12-22": day({ ...full, parts: ["하체", "가슴", "팔"], lifts: undefined }) });
  const old = pkg({ "2026-12-15": day(plain), "2026-12-21": day(plain), "2026-12-22": day(plain) });
  it("상세 줄과 주간 부위 횟수, 바뀐 각주", () => {
    expect(now).toContain("19시 ⌚근력 운동 45분 280 (가슴·팔, 벤치프레스 60kg 10회 3세트, 심박 118)\n");
    const weeks = now.split("\n").filter((l) => /^12\/\d\d주/.test(l));
    expect(weeks[0]).toMatch(/휴식 \d일$/); // 안 적은 주는 줄 끝 그대로
    expect(weeks[1]).toMatch(/휴식 \d일 \| 부위 가슴2·팔2·하체1$/);
    expect(now).toContain("비중(%)은 상체/하체/코어로 나누지 않고, 부위는 적은 기록만 줄 끝에 횟수로 센다(운동 한 건에 한 번)");
    expect(now).not.toContain("부위 정보가 없어");
    expect(now.split("\n")[0]).toBe(old.split("\n")[0]);
  });
  it("안 적은 기간은 각주까지 예전 그대로이고, 적은 글에서 새 부분만 빼면 똑같다", () => {
    expect(old).toContain(OLD_NOTE);
    expect(old).not.toMatch(/\| 부위 /);
    const back = now.replace(/ \| 부위 .+/g, "").replace(/\((?:가슴|하체)·[^()]*심박/g, "(심박").replace(/\(근력 = [\s\S]*?참고용이다\)\n/, OLD_NOTE);
    expect(back).toBe(old);
  });
});
