// @vitest-environment happy-dom
// 복원이 중간에 끊긴 뒤 그날에 새로 적은 기록 — 서버로 올라가되(예전: "남은 복원"으로 보고 버림),
// 손대지 않은 복원 값이 다른 기기의 새 기록을 덮지 않는다(#132 의 보호).
import { describe, it, expect, vi, beforeEach } from "vitest";

const s = vi.hoisted(() => ({ docs: new Map(), online: true, setCalls: [], cacheOnly: false, sendHangs: false }));
vi.mock("../firebase.js", () => ({ db: {} }));
vi.mock("firebase/firestore", () => {
  const snapOf = (path) => ({ exists: () => s.docs.has(path), data: () => JSON.parse(s.docs.get(path)), metadata: { fromCache: s.cacheOnly } });
  return {
    doc: (_db, ...p) => p.join("/"), collection: (_db, ...p) => p.join("/"),
    getDoc: async (path) => { if (!s.online) throw new Error("offline"); return snapOf(path); },
    // 오프라인의 setDoc 은 실패가 아니라 끝나지 않는다
    setDoc: async (path, v) => { s.setCalls.push(path); if (!s.online || s.sendHangs) return new Promise(() => {}); s.docs.set(path, JSON.stringify(v)); },
    deleteDoc: async (path) => { if (!s.online) return new Promise(() => {}); s.docs.delete(path); },
    getDocs: async (path) => {
      if (!s.online) throw new Error("offline");
      const docs = [...s.docs.keys()].filter((k) => k.startsWith(path + "/")).map((k) => ({ id: k.slice(path.length + 1), data: () => JSON.parse(s.docs.get(k)) }));
      return { docs, forEach: (fn) => docs.forEach(fn), metadata: { fromCache: false } };
    },
  };
});

import store, { setUserId, _resetStoreMemoryForTests } from "../store.js";
import { getPending } from "../syncQueue.js";
import { noteEdits, mergeEdits } from "../restoreEdits.js";

const D = "day:2026-12-15", OTHER = "day:2026-12-14";
const path = (k) => `users/t1/data/${k}`;
const server = (k) => (s.docs.has(path(k)) ? JSON.parse(s.docs.get(path(k))).value : undefined);
const putServer = (k, value) => s.docs.set(path(k), JSON.stringify({ value }));
const phone = (k) => JSON.parse(localStorage.getItem("dt_t1_" + k) || "null");
const names = (rec) => (rec?.meals || []).map((m) => m.n + (m.serving ? "x" + m.serving : "")).sort();
const restart = () => { _resetStoreMemoryForTests(); setUserId("t1"); };
const settle = () => new Promise((r) => setTimeout(r, 0));
// 앱을 켤 때와 같은 순서: 재전송 → 전체 조회 → 화면에 넣은 뒤 표시 풀기
const start = async () => { await store.flushPendingSync(); const all = await store.getAllData(); store.settleRebase(Object.keys(all)); return all; };

const rice = { n: "밥", ts: 1, serving: 1 }, soup = { n: "국", ts: 2, serving: 1 }, egg = { n: "달걀", ts: 3, serving: 1 };
const mon = { date: "2026-12-14", weight: 73 }, tue = { date: "2026-12-15", weight: 72.9 }, wed = { date: "2026-12-16", weight: 72.8 };

beforeEach(() => {
  localStorage.clear(); s.docs.clear(); s.setCalls.length = 0; s.online = true; s.cacheOnly = false; s.sendHangs = false;
  _resetStoreMemoryForTests(); setUserId("t1");
  localStorage.setItem("dt_t1_day:2026-12-01", "{}"); // 기록이 있는 평소 기기
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("끊긴 복원 뒤 오프라인에서 적은 끼니", () => {
  it("다시 켜고 오프라인에서 적은 끼니가 다음 온라인 시작에 서버로 간다", async () => {
    s.online = false;
    store.set(OTHER, { meals: [egg], exercises: [] });            // 앞서 못 보낸 평범한 기록 — 재전송이 여기서 멈춘다
    store.stage(D, { meals: [rice], exercises: [] }, { replace: true }); // 복원이 끊김
    restart();
    store.flushPendingSync(); await settle();
    store.set(D, { meals: [rice, soup], exercises: [] }); await settle(); // 국을 적음
    restart(); s.online = true;
    const all = await start();
    expect(names(server(D))).toEqual(["국x1", "밥x1"]); // 예전: 서버에 없음
    expect(names(all[D])).toEqual(["국x1", "밥x1"]);
    expect(getPending("t1")).toEqual([]);
  });

  it("앱을 끄지 않고 복원 직후 오프라인에서 적은 끼니도 다음 시작에 서버로 간다", async () => {
    s.online = false;
    store.stage(D, { meals: [rice], exercises: [] }, { replace: true });
    store.set(D, { meals: [rice, soup], exercises: [] }); await settle();
    restart(); s.online = true;
    await start();
    expect(names(server(D))).toEqual(["국x1", "밥x1"]); // 예전: 국이 폰에서도 사라짐
  });

  it("그 사이 다른 기기가 같은 날을 고치고 더했으면 그 기록은 그대로, 내가 적은 국만 더한다", async () => {
    putServer(D, { meals: [rice], exercises: [] });
    s.online = false;
    store.stage(D, { meals: [rice], exercises: [] }, { replace: true });
    restart();
    await store.flushPendingSync();
    putServer(D, { meals: [{ ...rice, serving: 2 }, egg], exercises: [] }); // 다른 기기: 밥 2공기로 고침 + 달걀
    store.set(D, { meals: [rice, soup], exercises: [] }); await settle();
    restart(); s.online = true;
    await start();
    expect(names(server(D))).toEqual(["국x1", "달걀x1", "밥x2"]); // 예전: [국, 밥x1]
  });

  it("내가 고친 항목은 내 값, 내가 지운 항목은 지워진다", async () => {
    putServer(D, { meals: [rice, egg], exercises: [] });
    s.online = false;
    store.stage(D, { meals: [rice, egg], exercises: [] }, { replace: true });
    restart();
    await store.flushPendingSync();
    store.set(D, { meals: [{ ...rice, serving: 3 }], exercises: [], dayType: "rest" }); await settle();
    restart(); s.online = true;
    await start();
    expect(names(server(D))).toEqual(["밥x3"]);
    expect(server(D).dayType).toBe("rest");
  });

  it("내가 지운 항목이라도 다른 기기가 그 사이 고쳤으면 남긴다(기록을 잃지 않는 쪽)", async () => {
    s.online = false;
    store.stage(D, { meals: [rice, egg], exercises: [] }, { replace: true });
    restart();
    await store.flushPendingSync();
    store.set(D, { meals: [rice], exercises: [] }); await settle();
    putServer(D, { meals: [rice, { ...egg, serving: 5 }], exercises: [] });
    restart(); s.online = true;
    await start();
    expect(names(server(D))).toEqual(["달걀x5", "밥x1"]);
  });

  it("같은 세션에서 온라인이 되어 저장이 성공한 뒤의 저장도 서버 기록을 덮지 않는다(화면은 아직 복원 값)", async () => {
    s.online = false;
    store.stage(D, { meals: [rice], exercises: [] }, { replace: true });
    restart();
    await store.flushPendingSync(); await store.getAllData(); // 오프라인 — 화면은 폰 값
    putServer(D, { meals: [egg], exercises: [] });
    s.online = true;
    await store.set(D, { meals: [rice, soup], exercises: [] });
    expect(names(server(D))).toEqual(["국x1", "달걀x1", "밥x1"]);
    expect(getPending("t1")).toEqual([]);
    expect(localStorage.getItem("dt_restoreEdits_t1")).toBe("{}"); // 보냈으니 폰의 손댄 표시는 지운다
    await store.set(D, { meals: [rice], exercises: [] }); // 방금 넣은 국을 지움
    expect(names(server(D))).toEqual(["달걀x1", "밥x1"]);
    const all = await start();
    await store.set(D, { ...all[D], meals: [...all[D].meals, soup] });
    expect(names(server(D))).toEqual(["국x1", "달걀x1", "밥x1"]);
  });

  it("전체 조회가 끝났지만 화면에 넣기 전의 저장도 다른 기기 기록을 덮지 않는다", async () => {
    s.online = false;
    store.stage(D, { meals: [rice], exercises: [] }, { replace: true });
    restart(); s.online = true;
    putServer(D, { meals: [egg], exercises: [] });
    await store.flushPendingSync(); await store.getAllData(); // 아직 settleRebase 전 — 화면은 복원 값
    await store.set(D, { meals: [rice, soup], exercises: [] });
    expect(names(server(D))).toEqual(["국x1", "달걀x1", "밥x1"]);
  });

  it("서버가 아닌 기기 캐시의 답으로는 합쳐 보내지 않고 대기열에 둔다", async () => {
    s.online = false;
    store.stage(D, { meals: [rice], exercises: [] }, { replace: true });
    restart(); await store.flushPendingSync();
    store.set(D, { meals: [rice, soup], exercises: [] }); await settle();
    s.online = true; s.cacheOnly = true; s.setCalls.length = 0;
    putServer(D, { meals: [], exercises: [] });
    await store.flushPendingSync();
    expect(s.setCalls).toEqual([]);
    expect(getPending("t1")).toEqual([D]);
  });
});

describe("끊긴 복원 뒤 체성분·목표", () => {
  it("다른 기기가 다시 잰 월요일은 그대로, 내가 적은 수요일만 더해진다", async () => {
    putServer("bodylog", [mon, tue]);
    s.online = false;
    store.stage("bodylog", [mon], { replace: true, known: [mon.date, tue.date] });
    restart();
    await store.flushPendingSync();
    putServer("bodylog", [{ ...mon, weight: 71 }, tue]);
    store.set("bodylog", [mon, wed]); await settle();
    restart(); s.online = true;
    await start();
    expect(server("bodylog").map((r) => [r.date, r.weight])).toEqual([[mon.date, 71], [tue.date, 72.9], [wed.date, 72.8]]);
    expect(JSON.parse(localStorage.getItem("dt_replace_t1") || "[]")).toEqual([]);
  });

  it("복원과 같은 세션에서 체중을 적은 뒤 다시 켜도 같다", async () => {
    s.online = false;
    store.stage("bodylog", [mon], { replace: true, known: [mon.date, tue.date] });
    store.set("bodylog", [mon, wed]); await settle();
    restart(); s.online = true;
    putServer("bodylog", [{ ...mon, weight: 71 }, tue]);
    await start();
    expect(server("bodylog").map((r) => [r.date, r.weight])).toEqual([[mon.date, 71], [tue.date, 72.9], [wed.date, 72.8]]);
  });

  it("목표는 내가 바꾼 칸만 보내고, 켰다가 되돌린 값도 내 값으로 남는다", async () => {
    putServer("goals", { mode: "cut", weight: 72 });
    s.online = false;
    store.stage("goals", { mode: "cut", weight: 75 }, { replace: true });
    restart();
    await store.flushPendingSync();
    putServer("goals", { mode: "maintain", weight: 70 });
    s.online = true;
    await store.set("goals", { mode: "bulk", weight: 75 });
    expect(server("goals")).toEqual({ mode: "bulk", weight: 70 });
    await store.set("goals", { mode: "cut", weight: 75 });
    expect(server("goals")).toEqual({ mode: "cut", weight: 70 });
  });
});

describe("항목 가려내기(restoreEdits)", () => {
  it("직접 추가 음식 — 내가 더한 것은 더하고, 다른 기기가 더한 것·고친 것은 남긴다", () => {
    const base = [{ n: "두부", k: 80 }];
    const mine = [...base, { n: "우둔살", k: 120 }];
    const e = noteEdits("custom-foods", base, mine);
    expect(mergeEdits("custom-foods", mine, [{ n: "두부", k: 90 }, { n: "김", k: 5 }], e))
      .toEqual([{ n: "두부", k: 90 }, { n: "김", k: 5 }, { n: "우둔살", k: 120 }]);
  });
  it("같은 이름·시각이 두 개인 음식은 하나만 지워도 하나가 남는다", () => {
    const two = { meals: [rice, rice], exercises: [] }, one = { meals: [rice], exercises: [] };
    expect(mergeEdits(D, one, two, noteEdits(D, two, one)).meals).toEqual([rice]);
  });
  it("서버가 칸 순서만 바꿔 저장한 항목은 같은 것으로 본다 — 지운 것이 되살아나지 않는다", () => {
    const flipped = { serving: 1, ts: 1, n: "밥" };
    const none = { meals: [], exercises: [] };
    expect(mergeEdits(D, none, { meals: [flipped], exercises: [] }, noteEdits(D, { meals: [rice] }, none)).meals).toEqual([]);
  });
  it("서버에 문서가 없으면 이 기기 값을 그대로 쓴다", () => {
    expect(mergeEdits(D, { meals: [rice] }, null, {})).toEqual({ meals: [rice] });
  });
});

// 폰 저장 공간이 꽉 찬 순간(감사 #136 F1) — 값이나 손댄 표시를 폰에 못 적었으면 다시 켠 뒤 보내지 않고 서버 값이 이긴다
describe("끊긴 복원 뒤 폰 저장 공간이 꽉 찼을 때", () => {
  // full(키 이름)이 참인 키는 적기가 실패한다. 돌려주는 함수를 부르면 풀린다
  const fillPhone = (full) => {
    const orig = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, "setItem").mockImplementation((k, v) => { if (full(k)) throw new DOMException("full", "QuotaExceededError"); return orig(k, v); });
    return () => spy.mockRestore();
  };
  const EDITS = "dt_restoreEdits_t1";
  const rice2 = { ...rice, serving: 2 }, rice3 = { ...rice, serving: 3 };
  // 복원이 끊긴 뒤 다시 켠 오프라인 폰
  const interrupted = async (key, value, opts) => {
    s.online = false;
    store.stage(key, value, { replace: true, ...opts });
    restart(); await store.flushPendingSync();
  };

  it("고친 값을 폰에 못 적었으면 — 다른 기기의 밥 2공기가 백업의 1공기로 돌아가지 않는다", async () => {
    await interrupted(D, { meals: [rice, egg], exercises: [] });
    const free = fillPhone((k) => k === "dt_t1_" + D);
    store.set(D, { meals: [rice3, egg, soup], exercises: [] }); await settle(); free();
    putServer(D, { meals: [rice2, egg], exercises: [] });
    restart(); s.online = true;
    const all = await start();
    expect(names(server(D))).toEqual(["달걀x1", "밥x2"]);
    expect(names(all[D])).toEqual(["달걀x1", "밥x2"]);
    expect(getPending("t1")).toEqual([]);
    expect(store.takeRestoreIncomplete()).toBe(true);
  });

  it("그 상태로 다시 켜서 오프라인으로 또 적어도 — 새로 적은 것만 올라간다", async () => {
    await interrupted(D, { meals: [rice, egg], exercises: [] });
    const free = fillPhone((k) => k === "dt_t1_" + D);
    store.set(D, { meals: [rice3, egg], exercises: [] }); await settle(); free();
    restart(); await store.flushPendingSync();
    store.set(D, { meals: [rice, egg, soup], exercises: [] }); await settle();
    putServer(D, { meals: [rice2], exercises: [] });
    restart(); s.online = true; await start();
    expect(names(server(D))).toEqual(["국x1", "달걀x1", "밥x2"]);
  });

  it("손댄 표시를 못 적었으면 — 하루 기록·목표·프로필·직접 추가 음식·체성분 모두 서버 값 그대로다", async () => {
    const cases = {
      [D]: [{ meals: [rice], exercises: [] }, { meals: [rice, soup], exercises: [] }, { meals: [rice2, egg], exercises: [] }],
      goals: [{ weight: 72, fatPct: 15 }, { weight: 72, fatPct: 12 }, { weight: 68, fatPct: 15 }],
      profile: [{ height: 170, age: 30 }, { height: 170, age: 31 }, { height: 175, age: 30 }],
      "custom-foods": [[{ n: "두부", k: 80 }], [{ n: "두부", k: 80 }, { n: "김", k: 5 }], [{ n: "두부", k: 90 }]],
      bodylog: [[mon], [mon, wed], [{ ...mon, weight: 71 }, tue]],
    };
    s.online = false;
    for (const [k, [backup]] of Object.entries(cases)) store.stage(k, backup, { replace: true });
    restart(); await store.flushPendingSync();
    const free = fillPhone((k) => k === EDITS || k === "dt_rebase_t1");
    for (const [k, [, mine]] of Object.entries(cases)) store.set(k, mine);
    await settle(); free();
    for (const [k, [, , other]] of Object.entries(cases)) putServer(k, other);
    restart(); s.online = true; s.setCalls.length = 0; await start();
    for (const [k, [, , other]] of Object.entries(cases)) expect(server(k)).toEqual(other);
    expect(s.setCalls).toEqual([]);
    expect(store.takeRestoreIncomplete()).toBe(true);
  });

  it.each([["읽을 수 없는 글자", () => "{bad"], ["모양이 다른 표시", () => JSON.stringify({ [D]: { "meals/밥|1": 1 } })]])("손댄 표시가 깨졌으면(%s) 보내지 않고 서버 값이 이긴다", async (_n, broken) => {
    await interrupted(D, { meals: [rice], exercises: [] });
    store.set(D, { meals: [rice, soup], exercises: [] }); await settle();
    putServer(D, { meals: [rice2, egg], exercises: [] });
    localStorage.setItem(EDITS, broken());
    restart(); s.online = true; await start();
    expect(names(server(D))).toEqual(["달걀x1", "밥x2"]);
    expect(getPending("t1")).toEqual([]);
  });

  it("전체 조회가 합쳐 준 뒤 표시가 깨져도 마찬가지다(보내기만 실패한 채 다시 켬)", async () => {
    await interrupted(D, { meals: [rice], exercises: [] });
    store.set(D, { meals: [rice, soup], exercises: [] }); await settle();
    putServer(D, { meals: [rice2], exercises: [] });
    restart(); s.online = true;
    expect(names((await store.getAllData())[D])).toEqual(["국x1", "밥x2"]); // 재전송 없이 조회만 성공 — 화면은 합친 값
    putServer(D, { meals: [rice2, egg], exercises: [] });
    localStorage.setItem(EDITS, "{bad");
    restart(); await start();
    expect(names(server(D))).toEqual(["달걀x1", "밥x2"]);
  });

  it("먼저 제대로 적힌 국은 잃지 않는다 — 두 번째 고침만 폰에 못 적었을 때", async () => {
    for (const bad of ["dt_t1_" + D, EDITS]) {
      localStorage.clear(); localStorage.setItem("dt_t1_day:2026-12-01", "{}"); restart();
      await interrupted(D, { meals: [rice], exercises: [] });
      store.set(D, { meals: [rice, soup], exercises: [] }); await settle();
      const free = fillPhone((k) => k === bad);
      store.set(D, { meals: [rice3, soup], exercises: [] }); await settle(); free();
      putServer(D, { meals: [rice2, egg], exercises: [] });
      restart(); s.online = true; await start();
      expect(names(server(D))).toEqual(["국x1", "달걀x1", "밥x2"]); // 밥은 서버 값, 국은 올라감
      expect(getPending("t1")).toEqual([]);
    }
  });

  it("앱을 끄지 않았으면 폰에 못 적었어도 내가 고친 것까지 올라간다", async () => {
    await interrupted(D, { meals: [rice], exercises: [] });
    const free = fillPhone((k) => k === "dt_t1_" + D || k === EDITS);
    store.set(D, { meals: [rice3, soup], exercises: [] }); await settle();
    putServer(D, { meals: [rice2, egg], exercises: [] });
    s.online = true; await start(); free();
    expect(names(server(D))).toEqual(["국x1", "달걀x1", "밥x3"]);
    expect(getPending("t1")).toEqual([]);
  });

  it("보낸 뒤에는 '남은 복원'·손댄 표시가 남지 않고, 다음 저장은 평소처럼 그대로 간다", async () => {
    await interrupted(D, { meals: [rice], exercises: [] });
    store.set(D, { meals: [rice, soup], exercises: [] }); await settle();
    expect(localStorage.getItem("dt_restoreLeft_t1")).toBe(JSON.stringify([D])); // 서버로 갈 때까지 둔다
    restart(); s.online = true; await store.flushPendingSync();
    expect(localStorage.getItem("dt_restoreLeft_t1")).toBe("[]");
    expect(localStorage.getItem(EDITS)).toBe("{}");
    await start();
    await store.set(D, { meals: [soup], exercises: [] });
    expect(names(server(D))).toEqual(["국x1"]);
    s.online = false; store.set(D, { meals: [soup, egg], exercises: [] }); await settle();
    expect(localStorage.getItem(EDITS)).toBe("{}"); // 화면이 서버 값으로 맞춰진 뒤의 저장은 손댄 표시를 남기지 않는다
  });

  it("앞서 제대로 적힌 고침은 내 값으로 올라간다 — 뒤의 저장을 폰에 못 적어 폰 값이 낡았어도", async () => {
    s.online = false;
    store.stage(D, { meals: [rice], exercises: [] }, { replace: true });
    store.stage("goals", { weight: 72, fatPct: 15 }, { replace: true });
    restart(); await store.flushPendingSync();
    store.set(D, { meals: [rice3], exercises: [] }); store.set("goals", { weight: 72, fatPct: 12 });
    const free = fillPhone((k) => k === "dt_t1_" + D || k === "dt_t1_goals");
    store.set(D, { meals: [rice3, soup], exercises: [] }); store.set("goals", { weight: 60, fatPct: 12 });
    await settle(); free();
    putServer(D, { meals: [rice2, egg], exercises: [] }); putServer("goals", { weight: 68, fatPct: 15 });
    restart(); s.online = true; await start();
    expect(names(server(D))).toEqual(["달걀x1", "밥x3"]);
    expect(server("goals")).toEqual({ weight: 68, fatPct: 12 });
  });

  it("처음엔 폰에 못 적었어도 서버와 합친 값을 적을 때 자리가 났으면, 보내다 끊겨도 내 고침이 남는다", async () => {
    await interrupted(D, { meals: [rice], exercises: [] });
    putServer(D, { meals: [rice2, egg], exercises: [] });
    s.online = true; s.sendHangs = true;
    let left = 1;
    const free = fillPhone((k) => k === "dt_t1_" + D && left-- > 0);
    store.set(D, { meals: [rice3], exercises: [] }); await settle(); free();
    s.sendHangs = false; restart(); await start();
    expect(names(server(D))).toEqual(["달걀x1", "밥x3"]);
  });

  it("복원 값부터 폰에 못 적었던 체성분도, 표시를 못 적었으면 옛 값으로 서버를 덮지 않는다", async () => {
    localStorage.setItem("dt_t1_bodylog", JSON.stringify([mon]));
    s.online = false;
    let free = fillPhone((k) => k === "dt_t1_bodylog");
    store.stage("bodylog", [mon, tue], { replace: true, known: [mon.date, tue.date] }); free();
    restart();
    free = fillPhone((k) => k === EDITS);
    store.set("bodylog", [mon, wed]); await settle(); free();
    putServer("bodylog", [{ ...mon, weight: 71 }]);
    restart(); s.online = true; await start();
    expect(server("bodylog")).toEqual([{ ...mon, weight: 71 }]);
  });

  it("재전송 목록을 못 적었어도, 화면을 맞추기 전의 다음 저장이 앞의 고침을 함께 올린다", async () => {
    await interrupted(D, { meals: [rice], exercises: [] });
    const free = fillPhone((k) => k === "dt_pendingSync_t1");
    store.set(D, { meals: [rice3], exercises: [] }); await settle(); free();
    putServer(D, { meals: [rice2, egg], exercises: [] });
    restart(); s.online = true;
    await store.flushPendingSync(); await store.getAllData(); // 화면은 아직 밥 3공기
    await store.set(D, { meals: [rice3, soup], exercises: [] });
    expect(names(server(D))).toEqual(["국x1", "달걀x1", "밥x3"]);
  });

  it("계정이 바뀐 뒤 늦게 끝난 저장도 — 그 계정으로 돌아오면 새로 적은 국만 올라간다", async () => {
    await interrupted(D, { meals: [rice], exercises: [] });
    const mine = store.forUser("t1");
    setUserId("t2");
    await mine.set(D, { meals: [rice, soup], exercises: [] });
    putServer(D, { meals: [rice2, egg], exercises: [] });
    restart(); s.online = true; await start();
    expect(names(server(D))).toEqual(["국x1", "달걀x1", "밥x2"]);
  });
});

describe("바뀌지 않아야 하는 것(#132)", () => {
  it("손대지 않은 남은 복원은 여전히 보내지 않고, 다시 복원하라고 한 번 알린다", async () => {
    putServer(D, { meals: [egg], exercises: [] });
    s.online = false;
    store.stage(D, { meals: [rice], exercises: [] }, { replace: true });
    store.stage("bodylog", [mon], { replace: true, known: [mon.date] });
    restart(); s.online = true;
    const all = await start();
    expect(names(server(D))).toEqual(["달걀x1"]);
    expect(names(all[D])).toEqual(["달걀x1"]);
    expect(server("bodylog")).toBeUndefined();
    expect(store.takeRestoreIncomplete()).toBe(true);
    expect(localStorage.getItem("dt_restoreLeft_t1")).toBe("[]");
  });

  it("남은 복원에 새로 적었어도 '다시 복원' 안내는 나온다", async () => {
    s.online = false;
    store.stage(D, { meals: [rice], exercises: [] }, { replace: true });
    restart();
    store.set(D, { meals: [rice, soup], exercises: [] });
    expect(store.takeRestoreIncomplete()).toBe(true);
  });

  it("같은 세션의 재시도는 예전처럼 복원 값 그대로 보낸다(백업에 없는 것은 지움)", async () => {
    putServer(D, { meals: [egg], exercises: [] });
    s.online = false;
    store.stage(D, { meals: [rice], exercises: [] }, { replace: true });
    s.online = true;
    await store.flushPendingSync();
    expect(names(server(D))).toEqual(["밥x1"]);
  });

  it("복원 자신이 같은 값을 보내다 끊긴 것은 '새로 적은 기록'으로 치지 않는다", async () => {
    putServer(D, { meals: [egg], exercises: [] });
    s.online = false;
    const v = { meals: [rice], exercises: [] };
    store.stage(D, v, { replace: true });
    store.set(D, v); await settle(); // restoreSend 가 하는 일
    restart(); s.online = true;
    await start();
    expect(names(server(D))).toEqual(["달걀x1"]);
  });

  it("다시 복원하면 앞의 '내가 고친 것' 표시는 사라지고 새 복원이 기준이 된다", async () => {
    putServer(D, { meals: [egg], exercises: [] });
    s.online = false;
    store.stage(D, { meals: [rice], exercises: [] }, { replace: true });
    restart();
    store.set(D, { meals: [rice, soup], exercises: [] }); await settle();
    store.stage(D, { meals: [rice], exercises: [] }, { replace: true });
    s.online = true;
    await store.flushPendingSync();
    expect(names(server(D))).toEqual(["밥x1"]);
    expect(localStorage.getItem("dt_restoreEdits_t1")).toBe("{}");
  });

  it("다시 복원한 것도 끊기면 '남은 복원'이다 — 앞의 손댄 표시가 남아 보내지는 일이 없다", async () => {
    putServer(D, { meals: [egg], exercises: [] });
    s.online = false;
    store.stage(D, { meals: [rice], exercises: [] }, { replace: true });
    restart();
    store.set(D, { meals: [rice, soup], exercises: [] }); await settle();
    store.stage(D, { meals: [rice], exercises: [] }, { replace: true });
    restart(); s.online = true; await start();
    expect(names(server(D))).toEqual(["달걀x1"]);
  });

  it("서버에서 읽어 폰 값이 맞춰진 키는 '남은 복원'에서 빠진다", async () => {
    putServer("profile", { height: 175 });
    s.online = false;
    store.stage("profile", { height: 170 }, { replace: true });
    restart(); await store.flushPendingSync();
    s.online = true;
    expect(await store.get("profile")).toEqual({ height: 175 });
    expect(localStorage.getItem("dt_restoreLeft_t1")).toBe("[]");
  });

  it("평범한 오프라인 저장은 예전처럼 그대로 보낸다(합치려고 서버를 더 읽지 않음)", async () => {
    putServer(D, { meals: [egg], exercises: [] });
    localStorage.setItem("dt_t1_" + D, JSON.stringify({ meals: [], exercises: [] }));
    s.online = false;
    store.set(D, { meals: [rice], exercises: [] }); await settle();
    restart(); s.online = true;
    await store.flushPendingSync();
    expect(names(server(D))).toEqual(["밥x1"]);
    expect(names(phone(D))).toEqual(["밥x1"]);
  });
});
