// @vitest-environment happy-dom
// 친구에게 운영자 전용 기능 가리기(4걸음 c) — 운영자가 아닌 계정(가입한 친구·표시 없는 옛 계정)에는 AI·자동 수신·커뮤니티가
// 안 보이고 수신함 요청이 0건인지, 운영자에게는 그대로 보이는지. 숫자는 모두 지어낸 값.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

const h = vi.hoisted(() => ({ owner: false, stored: new Map() }));
vi.mock("../firebase.js", () => ({ db: {}, auth: {} }));
vi.mock("../auth.js", () => ({
  watchAuth: (cb) => { cb({ uid: "uid-1", email: "tester@example.com", displayName: "" }); return () => {}; },
  signInWithGoogle: async () => {}, signOutUser: async () => {}, isOwnerEmail: () => h.owner, getIdToken: async () => "tok",
}));
vi.mock("../push.js", () => ({ pushConfigured: () => false, enablePush: async () => {}, disablePush: async () => {}, syncPushState: async () => {} }));
vi.mock("../store.js", () => ({
  default: {
    getLocalAll: () => Object.fromEntries(h.stored), getAllData: async () => Object.fromEntries(h.stored),
    get: async (k) => h.stored.get(k) ?? null, set: async (k, v) => { h.stored.set(k, v); return true; },
    delete: async () => true, flushPendingSync: async () => 0, list: async () => [], isLocalStale: () => false,
  },
  getCurrentUserId: () => "uid-1", setUserId: () => {}, logout: () => {},
  getMembership: async () => ({ joinedAt: "2026-12-01" }), joinWithInvite: async () => ({ ok: false }), getMigratedMark: async () => null,
  getSharedFoods: async () => [], addSharedFood: async () => null, getSharedExercises: async () => [], addSharedExercise: async () => null,
  listProgressPhotos: async () => [], saveProgressPhoto: async () => ({}), deleteProgressPhoto: async () => {},
}));

import App from "../App.jsx";
import { StatsTab } from "../components/StatsTab.jsx";
import { today } from "../utils.js";
import { shiftDays } from "../adaptiveTDEE.js";
import { buildAnalysisPackage } from "../analysisExport.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const FRIEND = { name: "예시", plan: "std", sex: "f", startWeight: 55, height: 160, age: 30, color: "#4a8fc9", consent: { v: 1, at: "2026-12-01T00:00:00.000Z" } };
const LEGACY = { name: "옛사람", height: 178, age: 42, targetFat: 15, consent: { v: 1, at: "2026-12-01T00:00:00.000Z" } };
const NOT_OWNER = [["가입한 친구", FRIEND], ["표시 없는 옛 계정", LEGACY]];

let root, urls;
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const mount = async (owner, profile) => {
  h.owner = owner; h.stored.set("profile", profile);
  const div = document.createElement("div"); document.body.replaceChildren(div); root = createRoot(div);
  await act(async () => { root.render(<App />); });
  await tick(); await tick();
};
const text = () => document.body.textContent;
const btn = (t) => [...document.querySelectorAll("button, [role=button]")].reverse().find((b) => b.textContent === t || b.getAttribute("aria-label") === t);
const press = async (t) => { const b = btn(t); expect(b, `버튼 "${t}"`).toBeTruthy(); await act(async () => { b.click(); }); await tick(); };
const type = (label, v) => act(async () => {
  const i = document.querySelector(`[aria-label="${label}"]`);
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(i, v);
  i.dispatchEvent(new Event("input", { bubbles: true }));
});
const inboxCalls = () => urls.filter((u) => u.includes("import-inbox"));

beforeEach(() => {
  h.stored.clear(); localStorage.clear(); urls = [];
  h.stored.set("bodylog", [{ date: shiftDays(today(), -1), weight: 56, muscle: 21, fatPct: 27 }]);
  vi.stubGlobal("fetch", vi.fn(async (u) => { urls.push(String(u)); return { ok: true, json: async () => ({ enabled: true, entries: [], log: [] }) }; }));
});
afterEach(async () => { await act(async () => root?.unmount()); root = null; vi.unstubAllGlobals(); });

describe.each(NOT_OWNER)("%s", (_n, profile) => {
  it("앱을 켜도, 화면으로 돌아와도 수신함 요청을 보내지 않는다", async () => {
    await mount(false, profile);
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); window.dispatchEvent(new Event("focus")); });
    await tick();
    expect(urls).toEqual([]);
  });

  it("음식 넣기: AI·사진이 없고, 없는 음식은 직접 추가로 이어진다", async () => {
    await mount(false, profile);
    await press("식단"); await press("음식 검색 · 직접 입력");
    expect(btn("사진으로 넣기")).toBeUndefined();
    expect(document.querySelector("#photoInput")).toBeNull();
    await type("음식 검색", "닭"); // 목록에 있는 음식
    expect(text()).toContain("내 DB (");
    expect(text()).not.toContain("AI 분석");
    await type("음식 검색", "가".repeat(501));
    expect(document.querySelector("[data-ai-hint]")).toBeNull();
    await type("음식 검색", "없는음식이름");
    expect(text()).toContain("목록에 없으면 직접 추가해 주세요");
    expect(text()).not.toContain("AI 분석");
    await press("직접 입력하기");
    expect(text()).toContain("새 음식 추가");
    expect([...document.querySelectorAll("input")].some((i) => i.placeholder.startsWith("예: 닭볶음탕") && i.value === "없는음식이름")).toBe(true);
  });

  it("운동 넣기: AI가 없고, 없는 운동은 직접 추가로 이어진다", async () => {
    await mount(false, profile);
    await press("운동"); await press("운동 넣기");
    await type("운동 검색", "런닝");
    expect(text()).not.toContain("AI 분석");
    await type("운동 검색", "없는운동이름");
    expect(text()).toContain("목록에 없으면 직접 추가해 주세요");
    expect(text()).not.toContain("AI 분석");
    await press("직접 입력하기");
    expect(text()).toContain("새 운동 추가");
  });

  it("체성분: AI 코칭이 없고, 목표는 스스로 정할 때까지 비어 있다", async () => {
    await mount(false, profile);
    await press("체성분");
    expect(text()).not.toContain("AI 코칭");
    expect(text()).not.toMatch(/목표 (72|15|36)/);
    expect(text().match(/목표를 정해 주세요/g)).toHaveLength(3);
    expect(text()).not.toContain("달성!");
    expect(text()).not.toContain("남음");
    await press("체중 목표 낮추기"); // 지금 잰 56에서 한 칸
    expect(h.stored.get("goals")).toEqual({ weight: 55.5 });
    expect(text()).toContain("목표 55.5");
    expect(text().match(/목표를 정해 주세요/g)).toHaveLength(2);
  });

  it("이미 저장한 목표는 그대로 쓴다", async () => {
    h.stored.set("goals", { weight: 52, fatPct: 24, muscle: 22 });
    await mount(false, profile);
    await press("체성분");
    for (const v of [52, 24, 22]) expect(text()).toContain(`목표 ${v}`);
    expect(text()).not.toContain("목표를 정해 주세요");
  });

  it("목표 모드만 바꿔도 운영자의 목표가 딸려 저장되지 않는다", async () => {
    await mount(false, profile);
    await press("메뉴"); await press("설정 / 데이터"); await press("목표");
    expect(text()).toContain("체중을 유지하고 싶을 때");
    expect(text()).not.toContain("체지방 목표 도달 후");
    await act(async () => { [...document.querySelectorAll("[role=button]")].find((b) => b.textContent.startsWith("유지 모드")).click(); });
    expect(h.stored.get("goals")).toEqual({ mode: "maintain" });
  });

  it("설정의 데이터: 자동 수신 카드와 일괄 삭제가 없고, 백업은 있다", async () => {
    await mount(false, profile);
    await press("메뉴"); await press("설정 / 데이터"); await press("데이터");
    expect(text()).toContain("JSON 전체 백업");
    for (const t of ["자동 가져오기", "자동 수신", "지금 확인"]) expect(text()).not.toContain(t);
  });

  it("통계: 커뮤니티가 없다", async () => {
    await mount(false, profile);
    await press("통계");
    expect(btn("주간 성적표")).toBeTruthy(); expect(btn("나의 인사이트")).toBeTruthy();
    expect(btn("커뮤니티")).toBeUndefined();
  });
});

it("체성분이 크게 바뀌면 알림은 뜨되 코칭 받기 버튼은 운영자에게만", async () => {
  const log = Array.from({ length: 14 }, (_, i) => ({ date: shiftDays(today(), i - 14), weight: i < 7 ? 60 : 56, muscle: 21, fatPct: 27 }));
  for (const owner of [false, true]) {
    h.stored.set("bodylog", log);
    await mount(owner, LEGACY);
    await press("체성분"); await press(`${today()} 체성분 기록`);
    await type("체중 (kg)", "56"); await press("저장");
    await act(async () => { await new Promise((r) => setTimeout(r, 350)); });
    expect(text()).toContain("유의미한 변화 감지!");
    expect(!!btn("코칭 받기")).toBe(owner);
    await act(async () => root.unmount());
  }
});

it("커뮤니티를 보던 중 운영자가 아니게 되면 주간 성적표로 떨어진다", async () => {
  const div = document.createElement("div"); document.body.replaceChildren(div); root = createRoot(div);
  const draw = (isOwner) => act(async () => { root.render(<StatsTab bodyLog={[]} allDays={{}} goals={{}} onSaveGoals={() => {}} user={{ ...LEGACY, isOwner }} />); });
  await draw(true); await press("커뮤니티");
  expect(text()).toContain("리더보드");
  await draw(false);
  expect(text()).not.toContain("리더보드");
  expect(btn("주간 성적표").getAttribute("aria-pressed")).toBe("true");
});

it("AI 공유 글의 규칙 줄은 운영자가 아닐 때만 다르다", () => {
  const T = today();
  const make = (user) => buildAnalysisPackage({ allDays: {}, bodyLog: [], goals: {}, user, mode: "cut" }, { start: shiftDays(T, -7), end: T }, T);
  expect(make({ ...FRIEND, isOwner: false })).toContain("· 그만큼 그날 탄수화물 목표가 늘어남");
  expect(make({ ...FRIEND, isOwner: false })).not.toContain("보너스");
  expect(make({ ...LEGACY, isOwner: true })).toContain("잔여칼로리에 반영 · 운동일 탄수 보너스");
});

it("운영자: 모두 그대로 있고 수신함도 확인한다", async () => {
  await mount(true, LEGACY);
  expect(inboxCalls().length).toBeGreaterThan(0);
  await press("식단"); await press("음식 검색 · 사진 · 직접 입력");
  expect(btn("사진으로 넣기")).toBeTruthy(); expect(document.querySelector("#photoInput")).toBeTruthy();
  await type("음식 검색", "없는음식이름");
  expect(text()).toContain("DB에서 찾을 수 없습니다"); expect(btn('"없는음식이름" AI 분석')).toBeTruthy();
  await press("닫기");
  await press("체성분");
  expect(text()).toContain("AI 코칭");
  for (const v of [72, 15, 36]) expect(text()).toContain(`목표 ${v}`);
  await press("통계"); expect(btn("커뮤니티")).toBeTruthy();
  await press("메뉴");
  // "기존 데이터 가져오기"는 뺐다(4걸음 e) — 새 규칙에서는 운영자도 옛 계정의 기록을 못 읽는다
  expect([...document.querySelectorAll("[role=menuitem]")].map((b) => b.textContent)).toEqual(["설정 / 데이터", "🩹컨디션 기록", "CSV 내보내기", "로그아웃"]);
  await press("설정 / 데이터"); await press("목표");
  expect(text()).toContain("에너지 균형 · 체중·근육 유지 (체지방 목표 도달 후)");
  await press("데이터");
  for (const t of ["자동 가져오기 (애플워치)", "인바디 체성분 자동 수신", "자동 수신분 일괄 삭제"]) expect(text()).toContain(t);
});
