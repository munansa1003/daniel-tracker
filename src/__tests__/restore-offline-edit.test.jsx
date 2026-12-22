// @vitest-environment happy-dom
// 복원이 중간에 끊긴 뒤 그날에 새로 적은 기록 — 서버로 올라가되(예전: "남은 복원"으로 보고 버림),
// 손대지 않은 복원 값이 다른 기기의 새 기록을 덮지 않는다(#132 의 보호).
import { describe, it, expect, vi, beforeEach } from "vitest";

const s = vi.hoisted(() => ({ docs: new Map(), online: true, setCalls: [], cacheOnly: false }));
vi.mock("../firebase.js", () => ({ db: {} }));
vi.mock("firebase/firestore", () => {
  const snapOf = (path) => ({ exists: () => s.docs.has(path), data: () => JSON.parse(s.docs.get(path)), metadata: { fromCache: s.cacheOnly } });
  return {
    doc: (_db, ...p) => p.join("/"), collection: (_db, ...p) => p.join("/"),
    getDoc: async (path) => { if (!s.online) throw new Error("offline"); return snapOf(path); },
    // 오프라인의 setDoc 은 실패가 아니라 끝나지 않는다
    setDoc: async (path, v) => { s.setCalls.push(path); if (!s.online) return new Promise(() => {}); s.docs.set(path, JSON.stringify(v)); },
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
  localStorage.clear(); s.docs.clear(); s.setCalls.length = 0; s.online = true; s.cacheOnly = false;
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
