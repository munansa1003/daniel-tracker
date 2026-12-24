// @vitest-environment happy-dom
// 운동 화면 "운동마다 카드"와 운동 창 — 저장·삭제가 처음 고른 운동에 되는지(도중에 워치 운동이 들어와도),
// 꾹 눌러 뜨는 띠, 순서, 거리가 없는 운동의 모습. 숫자는 모두 지어낸 값.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

const T = "2026-12-24";
const h = vi.hoisted(() => ({ stored: new Map(), pull: null, log: [] }));
vi.mock("../auth.js", () => ({
  watchAuth: (cb) => { cb({ uid: "uid-1", email: "tester@example.com", displayName: "Tester" }); return () => {}; },
  signInWithGoogle: async () => {}, signOutUser: async () => {}, isOwnerEmail: () => true, getIdToken: async () => "tok",
}));
vi.mock("../hooks/useOrientation.js", () => ({ useOrientation: () => false }));
vi.mock("../push.js", () => ({ pushConfigured: () => false, enablePush: async () => {}, disablePush: async () => {}, syncPushState: async () => {} }));
vi.mock("../store.js", () => ({
  default: {
    getLocalAll: () => Object.fromEntries(h.stored),
    getAllData: async () => Object.fromEntries(h.stored),
    get: async (k) => h.stored.get(k) ?? null,
    set: async (k, v) => { h.stored.set(k, v); },
    flushPendingSync: async () => 0,
  },
  getCurrentUserId: () => "uid-1", setUserId: () => {}, logout: () => {},
  getMembership: async () => ({ owner: true }), joinWithInvite: async () => ({ ok: true }), getMigratedMark: () => null,
  getSharedFoods: async () => [], addSharedFood: async () => [], getSharedExercises: async () => [], addSharedExercise: async () => [],
}));

import App from "../App.jsx";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const run = { n: "러닝", m: 8, memo: "", duration: 31, kcal: 312, hour: 6, ts: 600, source: "watch", importKey: "run", km: 5.12, pace: 365, hr: 148 };
const lift = { n: "근력 운동", m: 5, memo: "가슴 위주", duration: 45, kcal: 280, hour: 19, ts: 1900, source: "watch", importKey: "lift", hr: 118 };
const stretch = { n: "스트레칭", m: 2.5, duration: 10, kcal: 30, hour: 21, ts: 2100 };
const early = { importKey: "walk", date: T, n: "걷기", kcal: 90, duration: 20, hour: 5, ts: 500, km: 1.4, pace: 857, hr: 101 };

let root, div;
const day = () => h.stored.get("day:" + T).exercises;
const names = () => day().map((e) => e.n);
const cards = () => [...div.querySelectorAll(".bp-exlist .dbp-lp-item")];
const card = (n) => cards().find((c) => c.textContent.includes(n));
const btn = (name) => [...document.querySelectorAll("button")].find((b) => b.textContent === name || b.getAttribute("aria-label") === name);
const dialog = () => document.querySelector('[role="dialog"]');
const click = (el) => act(async () => { el.click(); });
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const fill = (label, v) => act(async () => {
  const el = document.querySelector(`[aria-label="${label}"]`);
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value").set.call(el, v);
  el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
});
const hold = async (el) => {
  await act(async () => { el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); await new Promise((r) => setTimeout(r, 430)); });
  await act(async () => { el.dispatchEvent(new MouseEvent("mouseup", { bubbles: true })); el.click(); });
};
const watchArrives = async () => { await act(async () => { h.pull({ entries: [early], enabled: true, log: h.log }); }); await tick(); await tick(); };

const openExerciseTab = async () => {
  div = document.createElement("div"); document.body.appendChild(div);
  root = createRoot(div);
  await act(async () => { root.render(<App />); });
  await tick(); await tick();
  await click([...document.querySelectorAll("button, [role=button], [role=tab]")].find((b) => b.textContent.trim() === "운동"));
};

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 11, 24, 22, 0, 0));
  localStorage.clear(); document.body.innerHTML = ""; h.stored.clear(); h.log = [];
  h.stored.set("profile", { name: "Tester", height: 175, age: 42, targetFat: 15 });
  h.stored.set("day:" + T, { mode: "cut", meals: [], exercises: [run, lift, stretch] });
  // 수신함 답은 시험이 정한 때에 온다
  vi.stubGlobal("fetch", vi.fn((_, o) => new Promise((ok) => {
    const send = (data) => ok({ ok: true, json: async () => data });
    if (JSON.parse(o.body).action === "pull") h.pull = send; else send({});
  })));
  await openExerciseTab();
});
afterEach(async () => { await act(async () => { root.unmount(); }); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("카드 모양", () => {
  it("순서는 시간대 순, 거리가 있으면 거리를 크게·분은 작은 글자로", () => {
    expect(cards().map((c) => c.textContent)).toEqual([
      "러닝아침 6시 · 31분 · 312kcal5.1km6분 05초/km평균 심박 148",
      "근력 운동저녁 19시 · 280kcal45분부위 적기가슴 위주",
      expect.stringMatching(/^스트레칭.+ 21시 · 30kcal10분$/),
    ]);
    expect(card("러닝").querySelector('[aria-label="워치 자동 기록"]')).toBeTruthy();
    expect(card("스트레칭").querySelector('[aria-label="워치 자동 기록"]')).toBeNull();
    expect(div.textContent).not.toMatch(/0km|NaN|undefined/);
    expect(div.textContent).toContain("누르면 자세히 보고 고칠 수 있어요 · 꾹 누르면 수정/삭제");
    expect(div.textContent).toContain("86분 · 소모 622 kcal"); // 하루 합계는 제목 오른쪽에 그대로
  });

  // 감사 F1 — 분 칸에 "-5"를 적으면 음수 시간이 저장된다. 그 기록 때문에 운동 화면이 통째로 안 열리면 지울 길도 없다
  it("운동 시간이 음수인 기록도 카드로 그려지고, 창과 띠에서 지울 수 있다", async () => {
    const bad = (n, ts) => ({ n, m: 5, duration: -5, kcal: -34, hour: 8, ts });
    // 이미 저장된 기록으로 앱을 새로 연다
    await act(async () => { root.unmount(); }); div.remove();
    h.stored.set("day:" + T, { mode: "cut", meals: [], exercises: [bad("계단", 800), run, bad("요가", 801)] });
    await openExerciseTab();
    expect(card("계단").textContent).toBe("계단아침 8시 · -34kcal-5분");
    await click(card("계단"));
    await click(btn("삭제"));
    expect(names()).toEqual(["러닝", "요가"]);
    await hold(card("요가"));
    await click(btn("삭제"));
    expect(names()).toEqual(["러닝"]);
  });

  it("분 칸에 -5를 적어 넣어도 화면이 죽지 않는다", async () => {
    await click([...document.querySelectorAll("button")].find((b) => b.textContent.includes("운동 넣기")));
    await fill("운동 검색", "계단 오르기");
    await fill("계단 오르기 시간(분)", "-5");
    await click(btn("계단 오르기 추가"));
    expect(day()).toHaveLength(4);
    expect(cards()).toHaveLength(4);
    expect(div.querySelector(".bp-exlist").textContent).toContain("-5분");
  });

  it("운동을 모두 지우면 빈 날 안내", async () => {
    for (const n of ["러닝", "근력 운동", "스트레칭"]) { await click(card(n)); await click(btn("삭제")); }
    expect(day()).toEqual([]);
    expect(div.textContent).toContain("아직 기록이 없습니다");
  });
});

describe("운동 창", () => {
  it("유산소는 거리·페이스·심박, 근력은 심박을 윗줄에만", async () => {
    await click(card("러닝"));
    expect(dialog().textContent).toMatch(/5\.1km거리6분 05초1km 페이스148평균 심박/);
    await click(btn("닫기"));
    await click(card("근력 운동"));
    expect(dialog().textContent).toContain("평균 심박 118");
    expect(dialog().textContent).not.toMatch(/페이스|거리/);
    expect(document.querySelector('[aria-label="메모"]')).toBeNull(); // 근력은 분·시간대·메모를 접어 둔다
    await click(btn("시간과 메모 고치기"));
    expect(document.querySelector('[aria-label="메모"]').value).toBe("가슴 위주");
  });

  it("시간을 고치면 미리보기와 저장된 kcal 이 같고 페이스도 바뀐다", async () => {
    await click(card("러닝"));
    await fill("운동 시간(분)", "62"); await fill("메모", " 강변 ");
    expect(dialog().textContent).toContain("워치가 잰 소모 624kcal");
    await click(btn("저장"));
    expect(dialog()).toBeNull();
    expect(day()[0]).toEqual({ ...run, duration: 62, kcal: 624, pace: 730, memo: "강변" });
  });

  it("창을 연 채 더 이른 워치 운동이 들어와도 처음 고른 운동에 저장된다", async () => {
    await click(card("러닝"));
    await fill("메모", "적던 내용");
    await watchArrives();
    expect(names()).toEqual(["걷기", "러닝", "근력 운동", "스트레칭"]);
    expect(document.querySelector('[aria-label="메모"]').value).toBe("적던 내용");
    await click(btn("저장"));
    expect(day().map((e) => e.memo || "")).toEqual(["", "적던 내용", "가슴 위주", ""]);
  });

  it("창을 연 채 워치 운동이 들어온 뒤 삭제해도 처음 고른 운동만 지운다", async () => {
    await click(card("근력 운동"));
    await watchArrives();
    await click(btn("삭제"));
    expect(names()).toEqual(["걷기", "러닝", "스트레칭"]);
  });

  it("키보드 Enter 로도 열린다", async () => {
    const el = card("스트레칭");
    expect(el.tabIndex).toBe(0);
    await act(async () => { el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
    expect(dialog().getAttribute("aria-label")).toBe("스트레칭");
  });
});

describe("꾹 눌러 뜨는 띠", () => {
  it("띠만 뜨고 창은 안 열리며, 삭제는 그 운동만 지우고 창을 열지 않는다", async () => {
    await hold(card("근력 운동"));
    expect(dialog()).toBeNull();
    const bar = div.querySelector(".dbp-lp-bar");
    expect(bar.closest('[role="button"]')).toBeNull(); // 누르는 칸의 밖
    await click(btn("삭제"));
    expect(names()).toEqual(["러닝", "스트레칭"]);
    expect(dialog()).toBeNull();
    expect(div.querySelector(".dbp-lp-bar")).toBeNull();
  });

  it("수정은 그 운동의 창을 연다", async () => {
    await hold(card("스트레칭"));
    await click(btn("수정"));
    expect(dialog().getAttribute("aria-label")).toBe("스트레칭");
  });

  it("띠가 떠 있을 때 워치 운동이 들어오면 띠가 닫힌다", async () => {
    await hold(card("러닝"));
    expect(div.querySelector(".dbp-lp-bar")).toBeTruthy();
    await watchArrives();
    expect(div.querySelector(".dbp-lp-bar")).toBeNull();
    expect(names()).toEqual(["걷기", "러닝", "근력 운동", "스트레칭"]);
  });
});

describe("근력 부위와 대표 종목", () => {
  const lifted = () => day().find((e) => e.n === "근력 운동");
  const chip = (n) => [...dialog().querySelectorAll("button[aria-pressed]")].find((b) => b.textContent.startsWith(n));
  const value = (label) => document.querySelector(`[aria-label="${label}"]`).value;
  const past = (ds, kg) => h.stored.set("day:" + ds, { mode: "cut", meals: [], exercises: [{ ...lift, ts: 1, importKey: ds, parts: ["가슴"], lifts: [{ n: "벤치프레스", kg, reps: 8, sets: 4 }] }] });
  const reopen = async () => { await act(async () => { root.unmount(); }); div.remove(); await openExerciseTab(); };

  it("부위만: 카드 → 부위 → 저장, 세 번이면 끝난다", async () => {
    await click(card("근력 운동")); await click(chip("가슴")); await click(btn("저장"));
    expect(lifted()).toEqual({ ...lift, parts: ["가슴"] });
    expect(card("근력 운동").textContent).toBe("근력 운동저녁 19시 · 280kcal45분가슴가슴 위주");
  });

  it("손 입력·복사본도 부위만 적으면 소모 kcal 이 그대로다(감사 #139 F1)", async () => {
    const { source, importKey, hr, ...copy } = lift;
    h.stored.set("day:" + T, { mode: "cut", meals: [], exercises: [{ ...copy, kcal: 312 }] });
    await reopen();
    await click(card("근력 운동")); await click(chip("가슴"));
    await click(btn("시간과 메모 고치기"));
    expect(dialog().textContent).toContain("예상 소모 312kcal");
    await click(btn("저장"));
    expect(lifted()).toEqual({ ...copy, kcal: 312, parts: ["가슴"] });
  });

  it("종목을 고르면 지난번 값이 채워지고, 모두 풀면 칸이 없어진다", async () => {
    past("2026-12-10", 50); past("2026-12-23", 57.5); past("2026-12-25", 90);
    await reopen();
    await click(card("근력 운동"));
    expect(chip("가슴").textContent).toBe("가슴어제");
    expect(chip("등").textContent).toBe("등기록 없음");
    await click(chip("팔")); await click(chip("가슴")); await click(chip("벤치프레스"));
    expect([value("무게"), value("횟수"), value("세트")]).toEqual(["57.5", "8", "4"]);
    expect(dialog().textContent).toContain("지난번 12월 23일에는 57.5kg × 8회 × 4세트");
    await click(btn("무게 늘리기")); await click(btn("횟수 늘리기")); await click(btn("세트 줄이기"));
    await click(btn("저장"));
    expect(lifted()).toEqual({ ...lift, parts: ["가슴", "팔"], lifts: [{ n: "벤치프레스", kg: 60, reps: 9, sets: 3 }] });
    expect(card("근력 운동").textContent).toContain("가슴팔벤치프레스 60kg × 9회 × 3세트");
    expect(div.textContent).toContain("86분 · 소모 622 kcal");
    // 부위를 먼저 풀어도 고른 종목은 보여서 풀 수 있다
    await click(card("근력 운동"));
    await click(chip("가슴")); await click(chip("팔")); await click(chip("벤치프레스")); await click(btn("저장"));
    expect(lifted()).toEqual(lift);
    expect(card("근력 운동").textContent).toContain("부위 적기");
  });

  it("직접 적기: 이름이 없으면 종목은 빼고, 있으면 저장. 무게를 비우면 맨몸", async () => {
    await click(card("근력 운동")); await click(chip("하체")); await click(chip("직접 적기"));
    expect([value("무게"), value("횟수"), value("세트")]).toEqual(["", "10", "3"]);
    expect(dialog().textContent).toContain("종목 이름을 적어야 함께 저장돼요");
    await click(btn("저장"));
    expect(lifted()).toEqual({ ...lift, parts: ["하체"] });
    await click(card("근력 운동")); await click(chip("직접 적기"));
    await fill("종목 이름", "레그 프레스"); await fill("횟수", "15");
    await click(btn("저장"));
    expect(lifted().lifts).toEqual([{ n: "레그 프레스", reps: 15, sets: 3 }]);
    // 다시 열면 적은 이름이 칩으로 골라져 있다
    await click(card("근력 운동"));
    expect(chip("레그 프레스").getAttribute("aria-pressed")).toBe("true");
  });

  it("무게는 0 아래로 내려가지 않고 0이면 빈칸(맨몸)이 된다", async () => {
    await click(card("근력 운동")); await click(chip("가슴")); await click(chip("벤치프레스"));
    await click(btn("무게 늘리기")); expect(value("무게")).toBe("2.5");
    await click(btn("무게 줄이기")); await click(btn("무게 줄이기")); expect(value("무게")).toBe("");
    await click(btn("저장"));
    expect(lifted().lifts).toEqual([{ n: "벤치프레스", reps: 10, sets: 3 }]);
  });

  it("창을 연 채 더 이른 워치 운동이 들어와도 부위는 처음 고른 운동에 저장된다", async () => {
    await click(card("근력 운동")); await click(chip("등"));
    await watchArrives();
    expect(chip("등").getAttribute("aria-pressed")).toBe("true");
    await click(btn("저장"));
    expect(names()).toEqual(["걷기", "러닝", "근력 운동", "스트레칭"]);
    expect(day().map((e) => e.parts)).toEqual([undefined, undefined, ["등"], undefined]);
  });

  it("홈: 부위 적기를 누르면 같은 창이 열리고, 저장한 뒤 홈에 남는다", async () => {
    await click([...document.querySelectorAll("button, [role=button], [role=tab]")].find((b) => b.textContent.trim() === "홈"));
    expect([...div.querySelectorAll("button")].filter((b) => b.textContent === "부위 적기")).toHaveLength(1);
    await click(btn("부위 적기"));
    expect(dialog().getAttribute("aria-label")).toBe("근력 운동");
    await click(chip("가슴")); await click(chip("팔")); await click(btn("저장"));
    expect(dialog()).toBeNull();
    expect(div.textContent).toContain("근력 운동· 45분 · 가슴, 팔");
    expect(div.textContent).toContain("오늘의 기록");
    expect(btn("부위 적기")).toBeUndefined();
    expect(div.querySelector(".bp-exlist")).toBeNull();
  });
});

it("홈의 오늘의 기록: 거리가 있는 운동만 거리를 함께 적는다", async () => {
  await click([...document.querySelectorAll("button, [role=button], [role=tab]")].find((b) => b.textContent.trim() === "홈"));
  expect(div.textContent).toContain("러닝· 5.1km · 31분");
  expect(div.textContent).toContain("근력 운동· 45분");
  expect(div.textContent).not.toMatch(/심박/);
});

it("설정의 수신 기록: 거리·심박 개수가 있으면 붙이고, 없는 옛 기록은 예전 모습", async () => {
  const g = { source: "workout-end", accepted: 1, ignored: 2, filtered: 0, rejected: 0 };
  h.log = [{ ...g, at: "2026-12-24T01:00:00Z", km: 1, hr: 0 }, { ...g, at: "2026-12-23T01:00:00Z" }];
  await watchArrives();
  await click(btn("더 보기") || btn("메뉴"));
  await click([...document.querySelectorAll("button, [role=button], [role=menuitem]")].find((b) => b.textContent.includes("설정 / 데이터")));
  await click([...document.querySelectorAll("button, [role=button], div")].reverse().find((b) => b.textContent === "데이터"));
  const rows = [...document.querySelectorAll("span")].map((s) => s.textContent).filter((t) => t.startsWith("+1 중복2"));
  expect(rows).toEqual(["+1 중복2 제외0 거부0 거리1 심박0", "+1 중복2 제외0 거부0"]);
});
