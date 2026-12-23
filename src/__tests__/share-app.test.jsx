// @vitest-environment happy-dom
// App ↔ 친구에게 보내기 — 머리줄 버튼(모든 탭), 홈 알림 띠의 뜨고 사라지는 조건, 내 문구 저장, 로그아웃 정리.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

// Firebase Auth 대체 — 로그인된 사용자를 즉시 발화시켜 MainApp까지 진입 (firebase/auth 미로딩)
vi.mock("../auth.js", () => ({
  OWNER_EMAIL: "owner@example.com",
  isOwnerEmail: (e) => e === "owner@example.com",
  watchAuth: (cb) => { cb({ uid: "auth-uid-1", email: "owner@example.com", displayName: "Tester" }); return () => {}; },
  signInWithGoogle: async () => {},
  signOutUser: async () => {},
  getIdToken: async () => null,
}));

// 세로(portrait) 고정 — happy-dom 기본 창(1024×768)은 가로로 판정되므로,
// 이 스모크는 기존 세로 레이아웃(하단 탭바) 경로를 결정적으로 검증한다.
// 가로 레이아웃 경로는 landscape.smoke.test.jsx가 담당.
vi.mock("../hooks/useOrientation.js", () => ({ useOrientation: () => false }));

const h = vi.hoisted(() => ({ days: {}, goals: null, sets: [] }));
vi.mock("../store.js", () => {
  const profile = { name: "Tester", height: 175, age: 42, targetFat: 15, color: "#4a8fc9", createdAt: "2025-01-01T00:00:00.000Z" };
  return {
    default: {
      getLocalAll: () => ({}),
      getAllData: async () => ({ ...h.days, ...(h.goals ? { goals: h.goals } : {}) }),
      get: async (key) => (key === "profile" ? profile : null),
      set: async (k, v) => { h.sets.push([k, v]); },
      flushPendingSync: async () => 0,
    },
    getCurrentUserId: () => "auth-uid-1",
    setUserId: () => {},
    logout: () => {},
    getMembership: async () => ({ email: "owner@example.com", joinedAt: "2026-07-01T00:00:00.000Z" }),
    joinWithInvite: async () => ({ ok: true }),
    getMigratedMark: () => null,
    getSharedFoods: async () => [],
    addSharedFood: async () => [],
    getSharedExercises: async () => [],
    addSharedExercise: async () => [],
  };
});

import App from "../App.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const KEY = "dt_shareBand_auth-uid-1";
const T = "2026-12-23";
const ex = (over = {}) => ({ n: "근력 운동", kcal: 280, duration: 45, hour: 19, ...over });
const milk = { n: "우유", k: 130, p: 7, c: 10, f: 7, serving: 1, hour: 7 };
const BAND = "친구들에게 알릴까요?";
let root, div;

async function open() {
  document.body.innerHTML = "";
  div = document.createElement("div");
  document.body.appendChild(div);
  root = createRoot(div);
  await act(async () => { root.render(<App />); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
const reopen = async () => { await act(async () => { root.unmount(); }); await open(); };
const btn = (name) => [...document.querySelectorAll("button")].find((b) => b.textContent === name || b.getAttribute("aria-label") === name);
const click = async (el) => { await act(async () => { el.click(); }); };
const sheet = () => document.querySelector('[role="dialog"][aria-label="친구에게 보내기"]');
const band = () => div.textContent.includes(BAND);

beforeEach(() => {
  localStorage.clear(); h.sets.length = 0; h.goals = null;
  h.days = { ["day:" + T]: { meals: [milk], exercises: [ex()] }, "day:2026-12-22": { meals: [], exercises: [ex({ n: "러닝", duration: 31 })] } };
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 11, 23, 20, 0, 0));
  Object.defineProperty(navigator, "share", { value: vi.fn(async () => {}), configurable: true, writable: true });
});
afterEach(async () => { await act(async () => { root.unmount(); }); vi.useRealTimers(); delete navigator.share; });

describe("홈 알림 띠", () => {
  it("오늘 운동이 있으면 뜨고, 보내기를 누르면 운동만 고른 창이 열린다", async () => {
    await open();
    expect(div.textContent).toContain("근력 운동 45분을 기록했어요");
    await click(btn("보내기"));
    expect(sheet().textContent).toContain("근력 운동 45분 280kcal");
    expect(sheet().textContent).not.toContain("우유");
  });

  it("×로 닫으면 그날은 다시 열어도 안 뜨고, 다음 날 운동에는 다시 뜬다", async () => {
    await open();
    await click(btn("오늘은 그만 보기"));
    expect(band()).toBe(false);
    expect(localStorage.getItem(KEY)).toBe(T);
    await reopen();
    expect(band()).toBe(false);
    vi.setSystemTime(new Date(2026, 11, 24, 20, 0, 0));
    h.days["day:2026-12-24"] = { meals: [], exercises: [ex({ source: "watch" })] };
    await reopen();
    expect(div.textContent).toContain("근력 운동 45분이 들어왔어요");
  });

  it("오늘 카드를 공유창에 넘기면 사라지고, 맨 위 버튼은 남는다", async () => {
    await open();
    await click(btn("보내기"));
    await click(btn("톡방에 보내기"));
    expect(sheet()).toBeNull();
    expect(band()).toBe(false);
    expect(btn("친구에게 보내기")).toBeTruthy();
  });

  it("재촉만 보냈거나 공유창을 그냥 닫았으면 띠가 남는다", async () => {
    await open();
    await click(btn("친구에게 보내기"));
    await click(btn("재촉"));
    await click(btn("10분만 걸을까? 나도 지금 나간다."));
    expect(navigator.share).toHaveBeenCalledTimes(1);
    expect(band()).toBe(true);
    navigator.share.mockRejectedValue(new DOMException("취소", "AbortError"));
    await click(btn("보내기"));
    await click(btn("톡방에 보내기"));
    expect(sheet()).toBeTruthy();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("오늘 운동이 없으면 안 뜬다", async () => {
    h.days["day:" + T] = { meals: [milk], exercises: [] };
    await open();
    expect(band()).toBe(false);
  });

  it("지난 날짜에서는 안 뜨고, 그 날짜 카드를 보내도 오늘 띠는 남는다", async () => {
    await open();
    const pick = async (ds) => {
      await click(div.querySelector('button[aria-expanded][aria-haspopup="dialog"]'));
      await click(document.querySelector(`[role="dialog"] button[data-day="${ds}"]`));
    };
    await pick("2026-12-22");
    expect(band()).toBe(false);
    await click(btn("친구에게 보내기"));
    expect(sheet().textContent).toContain("12월 22일 (화)");
    await click(btn("톡방에 보내기"));
    expect(navigator.share.mock.calls[0][0].text).toContain("러닝 31분");
    expect(localStorage.getItem(KEY)).toBeNull();
    await pick(T);
    expect(band()).toBe(true);
  });

  it("다른 알림이 떠 있으면 그 아래에 놓인다", async () => {
    // 기록 시작이 오래됐고 체중을 잰 적 없음 → 체중·백업 알림이 뜬다
    localStorage.setItem("dt_auth-uid-1_createdAt", "2026-10-01T00:00:00.000Z");
    h.days["day:2026-10-01"] = { meals: [milk], exercises: [] };
    await open();
    const t = div.textContent;
    expect(t).toContain("체중을 재주세요");
    expect(t).toContain("백업을 해주세요");
    expect(t.indexOf(BAND)).toBeGreaterThan(t.indexOf("체중을 재주세요"));
    expect(t.indexOf(BAND)).toBeGreaterThan(t.indexOf("백업을 해주세요"));
  });
});

describe("머리줄 버튼과 내 문구", () => {
  it("다섯 탭 모두에서 보인다", async () => {
    await open();
    for (const t of ["홈", "식단", "운동", "체성분", "통계"]) {
      const nav = [...document.querySelectorAll('nav[aria-label="탭"] button')].find((b) => b.textContent.includes(t) || b.getAttribute("aria-label") === t);
      await click(nav);
      expect(btn("친구에게 보내기"), t).toBeTruthy();
    }
  });

  it("내 문구는 다른 설정을 그대로 두고 goals.nudges 에 저장된다", async () => {
    h.goals = { weight: 70, fatPct: 15, muscle: 35, mode: "cut", nudges: ["가자"] };
    await open();
    await click(btn("친구에게 보내기"));
    await click(btn("재촉"));
    const el = document.querySelector('input[aria-label="내 문구 적기"]');
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, "새 문구"); el.dispatchEvent(new Event("input", { bubbles: true })); });
    await click(btn("내 문구 저장"));
    expect(h.sets.filter(([k]) => k === "goals").at(-1)[1]).toEqual({ ...h.goals, nudges: ["가자", "새 문구"] });
    expect(btn("새 문구")).toBeTruthy();
  });

  it("저장된 문구가 깨져 있어도 화면이 멈추지 않는다", async () => {
    h.goals = { weight: 70, nudges: { 0: "깨짐" } };
    await open();
    await click(btn("친구에게 보내기"));
    await click(btn("재촉"));
    expect(sheet().textContent).toContain("내 문구 0/10");
  });
});

describe("로그아웃 정리", () => {
  it("띠를 닫은 날짜도 이 기기에서 지운다(남의 것은 남김)", async () => {
    await open();
    const real = await vi.importActual("../store.js");
    localStorage.setItem("dt_shareBand_u1", T);
    localStorage.setItem("dt_shareBand_u2", T);
    real.clearLocalUserData("u1");
    expect(localStorage.getItem("dt_shareBand_u1")).toBeNull();
    expect(localStorage.getItem("dt_shareBand_u2")).toBe(T);
  });
});
