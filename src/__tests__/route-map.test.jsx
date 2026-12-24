// @vitest-environment happy-dom
// 운동 창의 길 뒤에 카카오맵 — 가짜 kakao 객체로 본다(진짜 지도는 등록한 주소에서만 열린다). 길은 모두 지어낸 것(바다 한가운데).
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { encodeLine } from "../../api/_lib/route-rules.js";
import { decodeLine, fitLine, pointAt, inKorea } from "../routeLine.js";

const T = "2026-12-24";
const h = vi.hoisted(() => ({ day: null }));
vi.mock("../auth.js", () => ({
  watchAuth: (cb) => { cb({ uid: "uid-1", email: "tester@example.com", displayName: "Tester" }); return () => {}; },
  signInWithGoogle: async () => {}, signOutUser: async () => {}, isOwnerEmail: () => true, getIdToken: async () => "tok",
}));
vi.mock("../hooks/useOrientation.js", () => ({ useOrientation: () => false }));
vi.mock("../push.js", () => ({ pushConfigured: () => false, enablePush: async () => {}, disablePush: async () => {}, syncPushState: async () => {} }));
vi.mock("../store.js", () => {
  const all = () => ({ profile: { name: "Tester", height: 175, age: 42, targetFat: 15 }, ["day:2026-12-24"]: h.day });
  return {
    default: { getLocalAll: all, getAllData: async () => all(), get: async (k) => all()[k] ?? null, set: async () => {}, changeOnServer: async () => null, flushPendingSync: async () => 0 },
    getCurrentUserId: () => "uid-1", setUserId: () => {}, logout: () => {},
    getMembership: async () => ({ owner: true }), joinWithInvite: async () => ({ ok: true }), getMigratedMark: () => null,
    getSharedFoods: async () => [], addSharedFood: async () => [], getSharedExercises: async () => [], addSharedExercise: async () => [],
  };
});
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const line = (list) => encodeLine(list.map(([lat, lng]) => ({ lat, lng })));
const SEA = [[36, 125], [36.01, 125.004], [36.012, 125.012], [36, 125.01]];
const run = { n: "러닝", m: 8, memo: "", duration: 31, kcal: 312, hour: 6, ts: 600, source: "watch", importKey: "run", km: 5.12, pace: 365, hr: 148, route: line(SEA) };
const abroad = { ...run, route: line([[10, -150], [10.01, -150.004], [10.012, -150.01]]) };

/* ── 가짜 카카오맵 ── px = 1도에 몇 픽셀(키우기·줄이기 흉내) */
let maps, scripts, root, div, ExerciseSheet;
function fakeKakao({ stuck = false, broken = false } = {}) {
  const made = [];
  class LatLng { constructor(a, b) { this.a = a; this.b = b; } }
  class LatLngBounds { constructor() { this.n = 0; } extend() { this.n++; } }
  class Layer { constructor(o) { this.o = o; this.map = o.map || null; made.at(-1).layers.push(this); } setMap(m) { this.map = m; } }
  class Polyline extends Layer { constructor(o) { if (broken) throw new Error("x"); super(o); } }
  class Map {
    constructor(el, o) { Object.assign(this, { el, o, px: 30000, level: 5, on: [], layers: [], fits: [], relayouts: 0, centers: 0 }); el.appendChild(document.createElement("i")).textContent = "logo"; made.push(this); }
    setBounds(b, ...pad) { this.fits.push(pad); }
    getLevel() { return this.level; }
    getCenter() { return {}; }
    setCenter() { this.centers++; }
    relayout() { this.relayouts++; }
    getProjection() { return { containerPointFromCoords: (p) => ({ x: p.b * this.px, y: -p.a * this.px }) }; }
    fire(type) { this.on.filter(([t]) => t === type).forEach(([, f]) => f()); }
    labels() { return this.layers.filter((l) => l.o.content && l.map).map((l) => l.o.content.textContent); }
  }
  const event = { addListener: (m, t, f) => m.on.push([t, f]), removeListener: (m, t, f) => { m.on = m.on.filter((x) => x[0] !== t || x[1] !== f); } };
  const api = { load: (cb) => { if (!stuck) { Object.assign(api, { Map, LatLng, LatLngBounds, Polyline, CustomOverlay: Layer, event }); cb(); } } };
  window.kakao = { maps: api };
  return made;
}
const tick = () => act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); });
const arrive = async (opt) => { maps = fakeKakao(opt); scripts.at(-1).onload(); await tick(); };
const tiles = (m = maps.at(-1)) => act(async () => { m.fire("tilesloaded"); });
const live = () => scripts.filter((s) => !s.gone);
const art = (el = div) => el.querySelector('svg[aria-label="달린 길"]');
const open = async (ex = run) => {
  div = document.createElement("div"); document.body.appendChild(div); root = createRoot(div);
  await act(async () => { root.render(<ExerciseSheet ex={ex} id="1" allDays={{}} date={T} weight={70} onClose={() => {}} />); });
  await tick();
};
const shut = async () => { await act(async () => { root.unmount(); }); div.remove(); };
const btn = (name) => document.querySelector(`button[aria-label="${name}"]`);
const click = (el) => act(async () => { el.click(); });
const bigOne = () => document.querySelector('[aria-label="달린 길 지도"]');
const html = () => div.innerHTML.replace(/:r[0-9a-z]+:/g, "");

let logs;
beforeEach(async () => {
  vi.resetModules(); vi.stubEnv("VITE_KAKAO_MAP_KEY", " test-key ");
  delete window.kakao; document.body.innerHTML = ""; scripts = []; root = null;
  const append = document.head.appendChild.bind(document.head);
  vi.spyOn(document.head, "appendChild").mockImplementation((el) => {
    if (el.tagName !== "SCRIPT") return append(el);
    el.remove = () => { el.gone = true; }; scripts.push(el); return el;
  });
  logs = ["log", "info", "warn", "error"].map((k) => vi.spyOn(console, k).mockImplementation(() => {}));
  ({ ExerciseSheet } = await import("../components/ExerciseSheet.jsx"));
});
afterEach(async () => {
  if (root) await act(async () => { root.unmount(); });
  const said = logs.flatMap((l) => l.mock.calls).flat().map((v) => (v instanceof Error ? v.stack : String(v))).join("\n");
  vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals();
  expect(said).not.toMatch(/test-key|dapi\.kakao|36\.0|125\.0/);
});

describe("지도를 부르는 때", () => {
  it("열쇠가 없거나 빈칸이면 선 그림뿐이고 스크립트를 붙이지 않는다. 외국의 길도 같은 모양이다", async () => {
    await open(abroad); const withKey = html(); await shut();
    for (const key of ["", "   "]) {
      vi.stubEnv("VITE_KAKAO_MAP_KEY", key);
      await open(abroad); expect(html()).toBe(withKey); await shut();
      await open(); expect(art().parentElement.getAttribute("role")).toBe("dialog"); expect(art().getAttribute("height")).toBe("250"); await shut();
    }
    expect(scripts).toHaveLength(0);
  });

  it("앱을 열고 카드를 볼 때, 길이 없는 운동의 창에서는 부르지 않는다. 길이 있는 창에서만 부른다", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 11, 24, 22, 0, 0));
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ entries: [], enabled: true, log: [] }) })));
    h.day = { mode: "cut", meals: [], exercises: [run, { ...run, n: "걷기", importKey: "walk", ts: 700, route: undefined }] };
    const { default: App } = await import("../App.jsx");
    div = document.createElement("div"); document.body.appendChild(div); root = createRoot(div);
    await act(async () => { root.render(<App />); });
    for (let i = 0; i < 3; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    await click([...document.querySelectorAll("button, [role=button], [role=tab]")].find((b) => b.textContent.trim() === "운동"));
    const card = (n) => [...div.querySelectorAll(".bp-exlist .dbp-lp-item")].find((c) => c.textContent.includes(n));
    expect(art(card("러닝"))).toBeTruthy(); expect(scripts).toHaveLength(0);
    await click(card("걷기")); expect(document.querySelector('[role="dialog"]')).toBeTruthy(); expect(scripts).toHaveLength(0);
    await click(btn("닫기")); await click(card("러닝")); expect(scripts).toHaveLength(1);
  });

  it("주소에 다듬은 열쇠와 autoload=false 가 들어가고, 창을 여러 번 열어도 스크립트는 하나다", async () => {
    await open(); await shut(); await open();
    expect(scripts).toHaveLength(1);
    expect(scripts[0].src).toBe("https://dapi.kakao.com/v2/maps/sdk.js?appkey=test-key&autoload=false");
    await arrive(); await tiles(); await shut(); await open();
    expect(scripts).toHaveLength(1); expect(maps).toHaveLength(2);
  });

  it("인터넷이 없으면 부르지 않고 길 그림을 둔다", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await open(); expect(scripts).toHaveLength(0); expect(art()).toBeTruthy();
  });
});

describe("지도가 안 될 때는 길 그림이 남는다", () => {
  it("스크립트를 못 받으면 떼고, 다음에 창을 열 때 다시 시도한다", async () => {
    await open(); await act(async () => { scripts[0].onerror(new Event("error")); }); await tick();
    expect(art()).toBeTruthy(); expect(btn("지도 크게 보기")).toBeNull(); expect(live()).toHaveLength(0);
    await shut(); await open(); expect(live()).toHaveLength(1);
    await arrive(); await tiles(); expect(btn("지도 크게 보기")).toBeTruthy();
  });

  it("8초 안에 준비가 안 끝나면 포기하고, 다음에 다시 시도한다", async () => {
    vi.useFakeTimers();
    await open(); await arrive({ stuck: true });
    await act(async () => { vi.advanceTimersByTime(7999); }); expect(live()).toHaveLength(1);
    await act(async () => { vi.advanceTimersByTime(1); }); await tick();
    expect(live()).toHaveLength(0); expect(art()).toBeTruthy();
    await shut(); await open(); expect(live()).toHaveLength(1);
  });

  it("받은 스크립트가 엉뚱해도 멈추지 않는다", async () => {
    await open(); await act(async () => { scripts[0].onload(); }); await tick();
    expect(art()).toBeTruthy(); expect(live()).toHaveLength(0);
  });

  it("지도 조각이 끝내 안 뜨면 길 그림이 그대로이고, 다 뜬 뒤에만 지도로 바뀐다", async () => {
    await open(); await arrive();
    expect(maps).toHaveLength(1); expect(art()).toBeTruthy(); expect(btn("지도 크게 보기")).toBeNull();
    await tiles(); expect(art()).toBeNull(); expect(btn("지도 크게 보기")).toBeTruthy();
  });

  it("그리다가 멈추면 만들던 지도를 치우고, 뒤늦게 조각이 떠도 길 그림을 둔다", async () => {
    await open(); await arrive({ broken: true });
    await tiles(maps[0]); expect(art()).toBeTruthy(); expect(maps[0].el.childNodes).toHaveLength(0);
  });

  it("지도가 오기 전이나 뜨기 전에 창을 닫아도 오류가 없다", async () => {
    await open(); await shut(); await arrive(); expect(maps).toHaveLength(0);
    await open(); expect(maps).toHaveLength(1); await shut(); await tiles();
    expect(logs.flatMap((l) => l.mock.calls)).toEqual([]);
  });
});

describe("작은 지도", () => {
  it("손으로 움직이지 않고, 길에 맞추고, 두 겹 선과 거리·끝 표시를 그린다", async () => {
    await open(); await arrive(); const m = maps[0];
    expect(m.o).toMatchObject({ draggable: false, scrollwheel: false, keyboardShortcuts: false, disableDoubleClickZoom: true });
    expect(m.fits).toEqual([[30, 30, 30, 30]]);
    const lines = m.layers.filter((l) => l.o.path).map((l) => [l.o.strokeWeight, l.o.strokeColor, l.o.path.length, l.o.strokeOpacity]);
    expect(lines).toEqual([[8.5, "#161513", 4, 1], [4.5, "#d4af37", 4, 1]]);
    expect(m.labels().filter(Boolean)).toEqual(["1", "2", "3", "4"]);   // 5km 는 끝점에 붙어 뺀다
  });

  it("줄이면 겹치는 표시를 빼고, 다시 키우면 돌아온다", async () => {
    await open(); await arrive(); const m = maps[0];
    m.px = 1000; m.fire("idle"); expect(m.labels()).toEqual([""]);   // 끝점 하나만
    m.px = 30000; m.fire("idle"); expect(m.labels().filter(Boolean)).toHaveLength(4);
  });

  it("창을 닫으면 듣기·선·표시를 모두 뗀다", async () => {
    const off = vi.spyOn(window, "removeEventListener");
    await open(); await arrive(); await tiles(); const m = maps[0];
    await shut();
    expect(m.on).toEqual([]); expect(m.layers.every((l) => l.map === null)).toBe(true);
    expect(off.mock.calls.some(([t]) => t === "resize")).toBe(true);
    window.dispatchEvent(new Event("resize")); expect(m.relayouts).toBe(0);
  });
});

describe("크게 보기", () => {
  const openBig = async () => { await open(); await arrive(); await tiles(); await click(btn("지도 크게 보기")); await tick(); };

  it("body 에 붙은 창에 거리·시간·페이스가 보이고, 손으로 옮기고 키울 수 있다. 조각이 뜨기 전에는 길 그림이다", async () => {
    await openBig();
    expect(bigOne().parentElement).toBe(document.body); expect(bigOne().getAttribute("aria-modal")).toBe("true");
    expect(bigOne().textContent).toContain("5.1km"); expect(bigOne().textContent).toContain("31분 · 6분 05초/km");
    expect(maps).toHaveLength(2);
    expect(maps[1].o).toMatchObject({ draggable: true, scrollwheel: true, disableDoubleClickZoom: false });
    expect(art(bigOne())).toBeTruthy(); await tiles(maps[1]); expect(art(bigOne())).toBeNull();
  });

  it("초점이 닫기 단추로 갔다가, 닫기와 Esc 모두 크게 보기만 닫고 원래 단추로 돌아온다", async () => {
    await openBig();
    for (const close of [() => btn("지도 닫기").click(), () => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))]) {
      if (!bigOne()) await click(btn("지도 크게 보기"));
      expect(document.activeElement).toBe(btn("지도 닫기"));
      await act(async () => { close(); });
      expect(bigOne()).toBeNull(); expect(document.activeElement).toBe(btn("지도 크게 보기"));
      expect(div.textContent).toContain("시간과 메모 고치기"); expect(maps[0].labels()).toContain("1");
    }
  });

  it("화면 크기가 바뀌면 다시 맞추고, 손으로 옮긴 뒤에는 보던 곳을 지킨다", async () => {
    await openBig(); const m = maps[1];
    await act(async () => { window.dispatchEvent(new Event("resize")); });
    expect([m.relayouts, m.fits.length, m.centers]).toEqual([1, 2, 0]);
    m.fire("dragstart"); await act(async () => { window.dispatchEvent(new Event("resize")); });
    expect([m.relayouts, m.fits.length, m.centers]).toEqual([2, 2, 1]);
  });
});

describe("길 위의 자리", () => {
  it("pointAt 은 길 그림의 거리 표시와 같은 곳을 가리킨다", () => {
    const pts = decodeLine(run.route), f = fitLine(pts, 350, 250, 30);
    expect(pointAt(pts, 0)).toEqual(pts[0]); expect(pointAt(pts, 1)).toEqual(pts.at(-1));
    for (const v of [0.2, 0.5, 0.83]) {
      const both = fitLine([...pts, pointAt(pts, v)], 350, 250, 30);
      expect(both.end[0]).toBeCloseTo(f.at(v)[0], 5); expect(both.end[1]).toBeCloseTo(f.at(v)[1], 5);
    }
  });

  it("첫 점이 한국 둘레일 때만 지도를 부른다", () => {
    expect([[33, 124], [39, 132], [36, 125]].map((p) => inKorea([p]))).toEqual([true, true, true]);
    expect([[32.9, 125], [39.1, 125], [36, 123.9], [36, 132.1]].map((p) => inKorea([p]))).toEqual([false, false, false, false]);
    expect(inKorea([])).toBe(false);
  });
});
