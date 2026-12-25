// @vitest-environment happy-dom
// 화면 고장 안전망(4걸음 a) — 진짜 App·store 에 일부러 고장을 낸다: 고장 난 자리만 안내로 바뀌고, 다른 탭과 탭 줄은
// 그대로 움직이며, 저장된 기록과 보내려고 기다리는 기록은 한 글자도 바뀌지 않는다. 숫자는 모두 지어낸 값.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

const SECRET = "비밀국밥 77.7kg tester@example.com";
const h = vi.hoisted(() => ({ broken: new Set(), docs: new Map(), failSet: false, boom: null }));
h.boom = (name) => { if (h.broken.has(name)) throw new TypeError("비밀국밥 77.7kg tester@example.com"); };
// 진짜 부품을 감싸, 이름이 broken 에 있을 때만 그리다가 오류를 낸다
const wrap = vi.hoisted(() => (name) => async (orig) => {
  const m = await orig(); const Real = m[name];
  return { ...m, [name]: (p) => { h.boom(name); return <Real {...p} />; } };
});
vi.mock("../components/HomeTab.jsx", wrap("HomeTab"));
vi.mock("../components/BodyTab.jsx", wrap("BodyTab"));
vi.mock("../components/StatsTab.jsx", wrap("StatsTab"));
vi.mock("../components/ExerciseList.jsx", wrap("ExerciseList"));
vi.mock("../components/NextMealTip.jsx", wrap("NextMealTip"));
vi.mock("../components/HealthEvents.jsx", wrap("HealthEvents"));
vi.mock("../components/ReminderSettings.jsx", wrap("ReminderSettings"));
vi.mock("../components/ShareSheet.jsx", wrap("ShareSheet"));
vi.mock("../components/ExerciseSheet.jsx", wrap("ExerciseSheet"));
vi.mock("../components/EditMealForm.jsx", wrap("EditMealForm"));
vi.mock("../components/CalendarSheet.jsx", async (orig) => {
  const m = await orig();
  return { ...m, AppHeader: (p) => { h.boom("AppHeader"); return <m.AppHeader {...p} />; }, CalendarSheet: (p) => { h.boom("CalendarSheet"); return <m.CalendarSheet {...p} />; } };
});
// 식단 탭과 음식 넣기 창은 App 안에 바로 적혀 있다 — 그 자리에서 부르는 함수로 고장을 낸다
vi.mock("../netCal.js", async (orig) => { const m = await orig(); return { ...m, netCalStatus: (a) => { h.boom("netCalStatus"); return m.netCalStatus(a); } }; });
vi.mock("../aiInput.js", async (orig) => { const m = await orig(); return { ...m, aiQueryHint: (a) => { h.boom("aiQueryHint"); return m.aiQueryHint(a); } }; });

vi.mock("../firebase.js", () => ({ db: {}, auth: {} }));
vi.mock("firebase/firestore", () => ({
  doc: (_db, ...p) => p.join("/"), collection: (_db, ...p) => p.join("/"),
  getDoc: async (path) => ({ exists: () => h.docs.has(path), data: () => JSON.parse(h.docs.get(path)) }),
  setDoc: async (path, v) => { if (h.failSet) throw new Error("offline"); h.docs.set(path, JSON.stringify(v)); },
  deleteDoc: async (path) => { h.docs.delete(path); },
  getDocs: async (path) => {
    const docs = [...h.docs.keys()].filter((k) => k.startsWith(path + "/")).map((k) => ({ id: k.slice(path.length + 1), data: () => JSON.parse(h.docs.get(k)) }));
    return { docs, forEach: (fn) => docs.forEach(fn), empty: !docs.length, size: docs.length };
  },
}));
vi.mock("../auth.js", () => ({
  watchAuth: (cb) => { cb({ uid: "u1", email: "tester@example.com", displayName: "Tester" }); return () => {}; },
  signInWithGoogle: async () => {}, signOutUser: async () => {}, isOwnerEmail: () => false, getIdToken: async () => "tok",
}));
vi.mock("../push.js", () => ({ pushConfigured: () => false, enablePush: async () => {}, disablePush: async () => {}, syncPushState: async () => {} }));

import App from "../App.jsx";
import store, { logout, _resetStoreMemoryForTests } from "../store.js";
import { getPending } from "../syncQueue.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const T = "2026-12-25";
const put = (k, value) => h.docs.set("users/u1/data/" + k, JSON.stringify({ value }));
const text = () => document.body.textContent;
const alerts = () => [...document.querySelectorAll('[role="alert"]')];
const btn = (name) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === name || b.getAttribute("aria-label") === name);
const click = async (el) => { expect(el).toBeTruthy(); await act(async () => { el.click(); }); };
const tick = async () => { for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const nav = () => document.querySelector('nav[aria-label="탭"]');
const go = (name) => click([...nav().querySelectorAll("button")].find((b) => b.textContent.trim() === name));
const NOTICE = "화면을 여는 중 문제가 생겼어요";
// 폰에 적힌 것 + 서버 기록 + 보내려고 기다리는 목록
const records = () => JSON.stringify([Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)]), [...h.docs].sort(), getPending("u1")]);

let root, reload;
const mount = async () => {
  const div = document.createElement("div"); document.body.appendChild(div);
  root = createRoot(div);
  await act(async () => { root.render(<App />); });
  await tick();
};

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 11, 25, 14, 5, 0));
  document.body.innerHTML = ""; localStorage.clear(); h.docs.clear(); h.broken.clear(); h.failSet = false;
  _resetStoreMemoryForTests(); logout();
  h.docs.set("members/u1", JSON.stringify({ ok: 1 }));
  put("profile", { name: "Tester", height: 175, age: 42, targetFat: 15 });
  put("bodylog", [{ date: "2026-12-20", weight: 77.7, muscle: 35, fatPct: 16 }]);
  put("day:" + T, { mode: "cut", meals: [{ n: "비밀국밥", u: "1인분", p: 30, c: 60, f: 10, k: 450, serving: 1, ts: 1, hour: 8 }], exercises: [{ n: "러닝", m: 8, duration: 31, kcal: 312, hour: 6, ts: 2, source: "watch", importKey: "run" }] });
  put("day:2026-12-24", { mode: "cut", meals: [{ n: "어제죽", u: "1인분", p: 3, c: 6, f: 1, k: 45, serving: 1, ts: 1, hour: 8 }], exercises: [] });
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ entries: [] }) })));
  vi.spyOn(console, "error").mockImplementation(() => {});
  reload = vi.spyOn(window.location, "reload").mockImplementation(() => {});
  window.alert = vi.fn();
});
afterEach(async () => { if (root) await act(async () => { root.unmount(); }); root = null; vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

const TABS = [["홈", "HomeTab"], ["식단", "NextMealTip"], ["운동", "ExerciseList"], ["체성분", "BodyTab"], ["통계", "StatsTab"]];

describe("탭 하나가 고장 나면", () => {
  it.each(TABS)("%s — 그 자리에만 안내가 뜨고 다른 네 탭과 탭 줄은 그대로 움직인다", async (name, part) => {
    await mount();
    // 못 보낸 기록이 하나 기다리는 상태에서 고장을 낸다
    h.failSet = true;
    await act(async () => { await store.set("day:2026-12-23", { meals: [], exercises: [] }); });
    const other = TABS.find(([n]) => n !== name)[0];
    await go(other);
    const before = records();
    expect(getPending("u1")).toEqual(["day:2026-12-23"]);

    h.broken.add(part);
    await go(name);
    expect(alerts()).toHaveLength(1);
    expect(alerts()[0].textContent).toContain(`${name} ${NOTICE}`);
    expect(alerts()[0].textContent).toContain("기록은 그대로 있습니다");
    expect(alerts()[0].textContent).toContain("12월 25일 14:05");
    // 오류 원문·기록 값·메일 주소는 안내에 없다
    for (const word of [SECRET, "TypeError", ...SECRET.split(" ")]) expect(alerts()[0].textContent).not.toContain(word);
    expect(btn("앱 다시 열기")).toBeFalsy();
    for (const [n] of TABS) if (n !== name) { await go(n); expect(alerts()).toHaveLength(0); expect(nav()).toBeTruthy(); }
    await go(name);
    await click(btn("다시 시도"));
    expect(records()).toBe(before);
    expect(reload).not.toHaveBeenCalled();
  });
});

describe("다시 시도", () => {
  it("풀렸으면 그 화면만 다시 그린다", async () => {
    await mount(); h.broken.add("netCalStatus"); await go("식단");
    expect(text()).not.toContain("비밀국밥");
    h.broken.clear();
    await click(btn("다시 시도"));
    expect(alerts()).toHaveLength(0);
    expect(text()).toContain("비밀국밥");
    expect(reload).not.toHaveBeenCalled();
  });

  it("또 고장 나면 '앱 다시 열기'를 함께 보이고, 누를 때만 새로 고친다", async () => {
    await mount(); h.broken.add("StatsTab"); await go("통계");
    expect(btn("앱 다시 열기")).toBeFalsy();
    await click(btn("다시 시도"));
    expect(btn("다시 시도")).toBeTruthy();
    expect(reload).not.toHaveBeenCalled();
    await click(btn("앱 다시 열기"));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("그날 기록 때문에 고장 났으면 날짜를 옮길 때 저절로 풀린다", async () => {
    await mount(); h.broken.add("netCalStatus"); await go("식단");
    h.broken.clear();
    await click([...document.querySelectorAll('[aria-haspopup="dialog"],button')].find((b) => /12월\s*25일/.test(b.textContent)));
    const cell = [...document.querySelectorAll('[role="dialog"] button')].find((b) => /24일/.test(b.getAttribute("aria-label") || ""));
    await click(cell); await tick();
    expect(alerts()).toHaveLength(0);
    expect(text()).toContain("어제죽");
  });
});

describe("아래에서 올라오는 창이 고장 나면", () => {
  const dialog = () => document.querySelector('[role="dialog"]');
  const menu = async (label) => { await click(btn("메뉴")); await click([...document.querySelectorAll('[role="menuitem"]')].find((b) => b.textContent.includes(label))); };
  const OPEN = [
    ["컨디션 기록", "HealthEvents", () => menu("컨디션")],
    ["친구에게 보내기", "ShareSheet", () => click(btn("친구에게 보내기"))],
    ["달력", "CalendarSheet", () => click([...document.querySelectorAll("button")].find((b) => /12월\s*25일/.test(b.textContent)))],
    ["음식 넣기", "aiQueryHint", async () => { await go("식단"); await click(btn("음식 검색 · 사진 · 직접 입력")); }],
    ["운동 보기", "ExerciseSheet", async () => { await go("운동"); await click(document.querySelector(".bp-exlist .dbp-lp-item")); }],
    ["식단 수정", "EditMealForm", async () => { await go("식단"); await click(document.querySelector(".dbp-lp-item")); }],
  ];
  it.each(OPEN)("%s — 창 안에만 안내가 뜨고, 닫으면 뒤 화면은 그대로다", async (name, part, open) => {
    await mount(); h.broken.add(part);
    const before = records();
    await open();
    expect(dialog().getAttribute("aria-label")).toBe(name);
    expect(dialog().textContent).toContain(NOTICE);
    expect(dialog().textContent).not.toContain("비밀");
    expect(alerts()).toHaveLength(1);
    await click(dialog().querySelector('[aria-label="닫기"]'));
    expect(dialog()).toBeNull(); expect(alerts()).toHaveLength(0); expect(nav()).toBeTruthy();
    h.broken.clear();
    await open();
    expect(dialog().textContent).not.toContain(NOTICE);
    expect(records()).toBe(before);
  });

  it("설정의 한 메뉴가 고장 나도 닫았다 열면 첫 메뉴로 들어가 백업까지 갈 수 있다", async () => {
    await mount(); h.broken.add("ReminderSettings");
    await menu("설정");
    await click([...dialog().querySelectorAll("button")].find((b) => b.textContent.trim() === "알림"));
    expect(dialog().textContent).toContain(NOTICE);
    await click(dialog().querySelector('[aria-label="닫기"]'));
    await menu("설정");
    expect(dialog().textContent).not.toContain(NOTICE);
    await click([...dialog().querySelectorAll("button")].find((b) => b.textContent.trim() === "데이터"));
    expect(dialog().textContent).toContain("JSON 전체 백업");
  });
});

describe("맨 바깥 고장", () => {
  it("탭 줄까지 못 뜨면 화면 전체 안내와 '앱 다시 열기'를 보이고, 기록은 그대로다", async () => {
    await mount(); await go("식단");
    const before = records();
    h.broken.add("AppHeader");
    await go("홈");
    expect(nav()).toBeNull();
    expect(alerts()).toHaveLength(1);
    expect(text()).toContain(`앱 ${NOTICE}`);
    expect(text()).toContain("기록은 그대로 있습니다");
    expect(alerts()[0].textContent).not.toContain("비밀");
    expect(btn("다시 시도")).toBeFalsy();
    expect(reload).not.toHaveBeenCalled();
    await click(btn("앱 다시 열기"));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(records()).toBe(before);
  });
});
