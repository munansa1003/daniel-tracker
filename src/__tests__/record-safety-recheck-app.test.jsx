// @vitest-environment happy-dom
// 교차 검수 #131 재검수 — 화면 쪽: 1 이미 반영된 워치 운동도 확실히 남았을 때만 수신함에서 지운다
// · 10·13 체성분 입력 창을 연 채 날짜가 바뀌면 창을 닫는다
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

const h = vi.hoisted(() => ({ stored: new Map(), durable: true }));
vi.mock("../firebase.js", () => ({ db: {}, auth: {} }));
vi.mock("../auth.js", () => ({
  watchAuth: (cb) => { cb({ uid: "uid-1", email: "tester@example.com", displayName: "Tester" }); return () => {}; },
  signInWithGoogle: async () => {}, signOutUser: async () => {},
  isOwnerEmail: () => true, getIdToken: async () => "tok",
}));
vi.mock("../push.js", () => ({
  pushConfigured: () => false, enablePush: async () => {}, disablePush: async () => {}, syncPushState: async () => {},
}));
const WATCH = { n: "걷기", kcal: 100, duration: 30, importKey: "k1", source: "watch" };
const LOCAL = {
  profile: { name: "Tester", height: 178, age: 42, targetFat: 15 },
  bodylog: [{ date: "2026-12-01", weight: 74.8, muscle: 39, fatPct: 19.8 }],
  goals: { mode: "cut" },
  "day:2026-12-03": { meals: [], exercises: [WATCH] },
};
vi.mock("../store.js", () => ({
  default: {
    getLocalAll: () => ({ ...LOCAL, ...Object.fromEntries(h.stored) }),
    get: async (k) => (h.stored.has(k) ? h.stored.get(k) : LOCAL[k] ?? null),
    set: async (k, v) => { h.stored.set(k, v); return false; },
    delete: async () => true,
    getAllData: async () => ({ ...LOCAL }),
    flushPendingSync: async () => 0,
    list: async () => [],
    isLocalStale: () => !h.durable,
    isDurable: () => h.durable,
  },
  getCurrentUserId: () => "uid-1",
  setUserId: () => {}, logout: () => {},
  getMembership: async () => ({ owner: true }),
  joinWithInvite: async () => ({ ok: true }),
  getMigratedMark: async () => null,
  getSharedFoods: async () => [], addSharedFood: async () => null,
  getSharedExercises: async () => [], addSharedExercise: async () => null,
  listProgressPhotos: async () => [], saveProgressPhoto: async () => ({}), deleteProgressPhoto: async () => {},
}));

import App from "../App.jsx";
import { BodyTab } from "../components/BodyTab.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

beforeEach(() => { document.body.innerHTML = ""; h.stored.clear(); h.durable = true; vi.unstubAllGlobals(); });

describe("재검수 1 — '이미 반영됨' 워치 운동의 수신함 지우기", () => {
  const run = async () => {
    const bodies = [];
    vi.stubGlobal("fetch", vi.fn(async (url, opts) => {
      const body = JSON.parse(opts.body);
      bodies.push(body);
      if (body.action === "pull") return { ok: true, json: async () => ({ entries: [{ importKey: "k1", date: "2026-12-03", n: "걷기", kcal: 100, duration: 30 }] }) };
      return { ok: true, json: async () => ({}) };
    }));
    const div = document.createElement("div");
    document.body.appendChild(div);
    await act(async () => { createRoot(div).render(<App />); });
    await tick(); await tick();
    return bodies.filter((b) => b.action === "ack");
  };
  it("그날이 메모리에만 있으면(폰·서버 모두 없음) 지우지 않는다", async () => {
    h.durable = false;
    expect(await run()).toEqual([]);
  });
  it("그날이 폰이나 서버에 남아 있으면 예전처럼 지운다", async () => {
    const acks = await run();
    expect(acks).toHaveLength(1);
    expect(acks[0].keys).toEqual(["k1"]);
  });
});

describe("재검수 10·13 — 체성분 입력 창을 연 채 날짜가 바뀌면 닫힌다", () => {
  it("12-17에 입력 창을 열고 체중을 적다가 12-18로 넘어가면 창과 입력값이 사라진다", async () => {
    const div = document.createElement("div");
    document.body.appendChild(div);
    const root = createRoot(div);
    const props = { bodyLog: [{ date: "2026-12-01", weight: 74, muscle: 39, fatPct: 20 }], addBody: vi.fn(), user: { height: 178 }, goals: {}, allDays: {} };
    await act(async () => { root.render(<BodyTab {...props} date="2026-12-17" />); });
    const open = [...div.querySelectorAll("button")].find((b) => /기록|측정|다시/.test(b.textContent));
    await act(async () => { open.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    const before = div.querySelectorAll("input").length;
    expect(before).toBeGreaterThan(0);
    await act(async () => { root.render(<BodyTab {...props} date="2026-12-18" />); });
    expect(div.querySelectorAll("input").length).toBeLessThan(before);
    expect(props.addBody).not.toHaveBeenCalled();
  });
});

describe("#131 Codex 2차 4 재확인 — 직접 확정이 저장에 실패하면 초안 청소도 하지 않는다", () => {
  const run = async () => {
    // 확정본(12-19, 직접 확정)은 메모리 미러에만 있고, 그날 초안이 아직 남아 있는 상태
    h.stored.set("bodylog", [...LOCAL.bodylog, { date: "2026-12-19", weight: 73, muscle: 34, fatPct: 14 }]);
    h.stored.set("body-drafts", { "2026-12-19": { weight: 73, fatPct: 14, sampleTs: 1, source: "inbody" } });
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ entries: [], bodyEntries: [] }) })));
    const div = document.createElement("div");
    document.body.appendChild(div);
    await act(async () => { createRoot(div).render(<App />); });
    await tick(); await tick();
    return h.stored.get("body-drafts");
  };
  it("확정본이 폰·서버 어디에도 없으면 초안이 그대로 남는다", async () => {
    h.durable = false;
    expect(Object.keys(await run())).toEqual(["2026-12-19"]); // 예전: {} — 재시작하면 둘 다 없음
  });
  it("확정본이 남아 있으면 예전처럼 확정된 날의 초안을 치운다", async () => {
    expect(Object.keys(await run())).toEqual([]);
  });
});
