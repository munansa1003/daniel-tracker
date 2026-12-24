// @vitest-environment happy-dom
// 길이 앱에 들어오는 흐름 — 받기 → 합치기 → 저장 → 사서함 지우기, 카드와 운동 창. 길은 모두 지어낸 것(바다 한가운데).
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { encodeLine } from "../../api/_lib/route-rules.js";

const T = "2026-12-24";
const h = vi.hoisted(() => ({ stored: new Map(), pull: null, sent: [], reach: true }));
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
    changeOnServer: async (k, change) => { if (!h.reach || !h.stored.has(k)) return null; const v = change(h.stored.get(k)) ?? h.stored.get(k); h.stored.set(k, v); return v; },
    flushPendingSync: async () => 0,
  },
  getCurrentUserId: () => "uid-1", setUserId: () => {}, logout: () => {},
  getMembership: async () => ({ owner: true }), joinWithInvite: async () => ({ ok: true }), getMigratedMark: () => null,
  getSharedFoods: async () => [], addSharedFood: async () => [], getSharedExercises: async () => [], addSharedExercise: async () => [],
}));

import App from "../App.jsx";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const run = { n: "러닝", m: 8, memo: "강가", duration: 31, kcal: 312, hour: 6, ts: 600, source: "watch", importKey: "run", km: 5.12, pace: 365, hr: 148 };
const swim = { n: "수영", m: 7, memo: "", duration: 40, kcal: 350, hour: 19, ts: 1900, source: "watch", importKey: "swim", km: 1.25, pace: 1920, hr: 131 };
const route = encodeLine([[36, 125], [36.01, 125.004], [36.012, 125.012], [36, 125.01]].map(([lat, lng]) => ({ lat, lng })));
const splits = [378, 369, 362, 366, 351];
const late = { importKey: "run", date: T, route, splits };

let root, div;
const day = () => h.stored.get("day:" + T).exercises;
const card = (n) => [...div.querySelectorAll(".bp-exlist .dbp-lp-item")].find((c) => c.textContent.includes(n));
const art = (el) => el.querySelector('svg[aria-label="달린 길"]');
const btn = (name) => [...document.querySelectorAll("button")].find((b) => b.textContent === name || b.getAttribute("aria-label") === name);
const dialog = () => document.querySelector('[role="dialog"]');
const click = (el) => act(async () => { el.click(); });
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const fill = (label, v) => act(async () => {
  const el = document.querySelector(`[aria-label="${label}"]`);
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value").set.call(el, v);
  el.dispatchEvent(new Event("input", { bubbles: true }));
});
const arrive = async (data) => { await act(async () => { h.pull({ entries: [], enabled: true, log: [], ...data }); }); await tick(); await tick(); };
const acks = () => h.sent.filter((b) => b.action === "ack").map(({ keys, routeKeys }) => ({ keys, routeKeys }));
const open = async (exercises) => {
  h.stored.set("day:" + T, { mode: "cut", meals: [], exercises });
  div = document.createElement("div"); document.body.appendChild(div);
  root = createRoot(div);
  await act(async () => { root.render(<App />); });
  await tick(); await tick();
  await click([...document.querySelectorAll("button, [role=button], [role=tab]")].find((b) => b.textContent.trim() === "운동"));
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 11, 24, 22, 0, 0));
  localStorage.clear(); document.body.innerHTML = ""; h.stored.clear(); h.sent = []; h.reach = true;
  h.stored.set("profile", { name: "Tester", height: 175, age: 42, targetFat: 15 });
  vi.stubGlobal("fetch", vi.fn((_, o) => new Promise((ok) => {
    const body = JSON.parse(o.body), send = (data) => ok({ ok: true, json: async () => data });
    h.sent.push(body);
    if (body.action === "pull") h.pull = send; else send({});
  })));
});
afterEach(async () => { await act(async () => { root.unmount(); }); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("길이 앱에 들어오는 흐름", () => {
  it("길만 늦게 와도 그 운동에 채우고 카드에 그린 뒤 사서함에서 지운다. 다른 칸과 다른 운동은 그대로", async () => {
    await open([run, swim]);
    expect(art(card("러닝"))).toBeNull();
    await arrive({ routes: [late] });
    expect(day()).toEqual([{ ...run, route, splits }, swim]);
    expect(art(card("러닝"))).toBeTruthy(); expect(art(card("수영"))).toBeNull();
    expect(acks()).toEqual([{ keys: [], routeKeys: ["run"] }]);
  });

  it("운동과 길이 함께 와도 한 건으로 합쳐진다", async () => {
    await open([]);
    const { n, m, memo, source, ...rest } = run;
    await arrive({ entries: [{ ...rest, n, date: T }], routes: [late] });
    expect(day()).toHaveLength(1); expect(day()[0]).toMatchObject({ n: "러닝", route, splits });
    expect(acks()).toEqual([{ keys: ["run"], routeKeys: undefined }, { keys: [], routeKeys: ["run"] }]);
  });

  it("창을 연 채 길이 와도 적던 메모가 그 운동에 저장되고 길이 남는다", async () => {
    await open([run]);
    await click(card("러닝")); await fill("메모", "적던 내용");
    await arrive({ routes: [late] });
    expect(document.querySelector('[aria-label="메모"]').value).toBe("적던 내용");
    expect(art(dialog())).toBeTruthy();
    await click(btn("저장"));
    expect(day()).toEqual([{ ...run, memo: "적던 내용", route, splits }]);
  });

  it("지운 운동은 되살아나지 않고, 그 길은 사서함에서 지운다", async () => {
    await open([swim]);
    await arrive({ routes: [late] });
    expect(day()).toEqual([swim]);
    expect(acks()).toEqual([{ keys: [], routeKeys: ["run"] }]);
  });

  it("서버의 그날 기록을 못 봤으면 길을 사서함에 그대로 둔다", async () => {
    await open([run]); h.reach = false;
    await arrive({ routes: [late] });
    expect(acks()).toEqual([]);
  });

  it("routes 칸이 없는 옛 서버 답도 지금처럼 받는다", async () => {
    await open([run]);
    await arrive({});
    expect(day()).toEqual([run]); expect(acks()).toEqual([]);
  });
});

describe("길이 있는 운동의 창", () => {
  it("길, 거리·페이스·심박, 1km마다 걸린 시간이 보이고, 고치기를 펼쳐야 저장·삭제가 나온다", async () => {
    await open([{ ...run, route, splits }]);
    await click(card("러닝"));
    expect(art(dialog())).toBeTruthy();
    expect(dialog().textContent).toContain("1km마다 걸린 시간");
    expect(dialog().textContent).toContain("5:51");
    expect(btn("저장")).toBeUndefined(); expect(btn("삭제")).toBeUndefined();
    await click(btn("시간과 메모 고치기"));
    await fill("운동 시간(분)", "62"); await click(btn("저장"));
    expect(day()[0]).toEqual({ ...run, duration: 62, kcal: 624, pace: 730, route, splits });
  });

  it("길이 없거나 깨진 운동의 카드와 창은 지금 모양 그대로", async () => {
    await open([run]);
    const plain = card("러닝").innerHTML; await click(card("러닝")); const sheet = dialog().innerHTML;
    await act(async () => { root.unmount(); }); div.remove();
    await open([{ ...run, route: "깨진 값", splits: ["x"] }]);
    expect(card("러닝").innerHTML).toBe(plain);
    await click(card("러닝"));
    expect(dialog().innerHTML.replace(/:r[0-9a-z]+:/g, "")).toBe(sheet.replace(/:r[0-9a-z]+:/g, ""));
  });
});

it("설정의 수신 기록: 길 개수가 있으면 붙이고, 없는 옛 기록은 예전 모습", async () => {
  await open([run]);
  const g = { source: "hae", accepted: 1, ignored: 2, filtered: 0, rejected: 0, km: 1, hr: 1 };
  await arrive({ log: [{ ...g, at: "2026-12-24T01:00:00Z", route: 1 }, { ...g, at: "2026-12-23T12:00:00Z", route: 0, routeBad: 1 }, { ...g, at: "2026-12-23T01:00:00Z" }] });
  await click(btn("더 보기") || btn("메뉴"));
  await click([...document.querySelectorAll("button, [role=button], [role=menuitem]")].find((b) => b.textContent.includes("설정 / 데이터")));
  await click([...document.querySelectorAll("button, [role=button], div")].reverse().find((b) => b.textContent === "데이터"));
  const rows = [...document.querySelectorAll("span")].map((s) => s.textContent).filter((t) => t.startsWith("+1 중복2"));
  expect(rows).toEqual(["+1 중복2 제외0 거부0 거리1 심박1 길1", "+1 중복2 제외0 거부0 거리1 심박1 길0(못 읽음1)", "+1 중복2 제외0 거부0 거리1 심박1"]);
});
