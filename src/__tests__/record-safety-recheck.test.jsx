// @vitest-environment happy-dom
// 교차 검수 #131 재검수(3756ce9) 지적 — 앱을 다시 켠 뒤의 낡은 폰 값(2·3) · 대기 중 체성분 전체 조회(4)
// · 지운 날 되살아남(5) · 대기 중 단건 조회(6) · 조회 때 쓸데없는 공간 부족 알림(14) · 수신함 지우기 판단(1)
import { describe, it, expect, vi, beforeEach } from "vitest";

const { setDocMock, getDocMock, getDocsMock, deleteDocMock } = vi.hoisted(() => ({
  setDocMock: vi.fn(), getDocMock: vi.fn(), getDocsMock: vi.fn(), deleteDocMock: vi.fn(),
}));
vi.mock("../firebase.js", () => ({ db: {} }));
vi.mock("firebase/firestore", () => ({
  doc: (_db, ...path) => path.join("/"),
  getDoc: (...a) => getDocMock(...a),
  setDoc: (...a) => setDocMock(...a),
  deleteDoc: (...a) => deleteDocMock(...a),
  collection: vi.fn(),
  getDocs: (...a) => getDocsMock(...a),
}));

import store, { setUserId, STORE_WARNING_EVENT, _resetStoreMemoryForTests } from "../store.js";
import { getPending, addTombstone } from "../syncQueue.js";

function fullFor(keys) {
  const orig = localStorage.setItem.bind(localStorage);
  return vi.spyOn(localStorage, "setItem").mockImplementation((k, v) => {
    if (keys.includes(k)) throw new DOMException("full", "QuotaExceededError");
    return orig(k, v);
  });
}
const restart = () => _resetStoreMemoryForTests(); // 앱을 닫았다 켬 = 메모리만 비고 폰 저장소는 남는다
const docs = (obj) => ({ forEach: (fn) => { for (const [id, value] of Object.entries(obj)) fn({ id, data: () => ({ value }) }); } });
const mon = { date: "2026-12-15", weight: 73 }, tue = { date: "2026-12-16", weight: 72.9 }, wed = { date: "2026-12-17", weight: 72.8 };

beforeEach(() => {
  localStorage.clear();
  restart();
  setUserId("t1");
  for (const m of [setDocMock, getDocMock, getDocsMock, deleteDocMock]) m.mockReset();
  setDocMock.mockResolvedValue();
  deleteDocMock.mockResolvedValue();
  getDocMock.mockResolvedValue({ exists: () => false });
});

describe("재검수 2 — 다시 켠 뒤 폰의 옛 값을 재전송하지 않는다", () => {
  it("공간 부족 + 오프라인으로 '밥, 국' 저장 → 앱 재시작 → 재전송은 옛 '밥'을 보내지 않고, 전체 조회가 서버 값으로 맞춘다", async () => {
    localStorage.setItem("dt_t1_day:2026-12-17", JSON.stringify({ meals: ["밥"] }));
    const spy = fullFor(["dt_t1_day:2026-12-17"]);
    setDocMock.mockRejectedValueOnce(new Error("offline"));
    try { expect(await store.set("day:2026-12-17", { meals: ["밥", "국"] })).toBe(false); }
    finally { spy.mockRestore(); }
    expect(store.isLocalStale("day:2026-12-17")).toBe(true);
    restart();
    expect(store.isLocalStale("day:2026-12-17")).toBe(true); // 표시는 재시작 뒤에도 남는다
    setDocMock.mockClear();
    // #131 Codex 1: 하루 기록은 버리지 않고 서버 값과 합쳐 보낸다 — 서버 쪽이 이기므로 옛 '밥'이 서버를 되덮지 않는다
    getDocMock.mockResolvedValueOnce({ exists: () => true, data: () => ({ value: { meals: ["밥", "국"] } }) });
    await store.flushPendingSync();
    expect(setDocMock.mock.calls.at(-1)[1].value.meals).toEqual(["밥", "국"]); // 예전: 옛 '밥'만 보내 국이 지워짐
    expect(getPending("t1")).toEqual([]);
    getDocsMock.mockResolvedValueOnce(docs({ "day:2026-12-17": { meals: ["밥", "국"] } }));
    const all = await store.getAllData();
    expect(all["day:2026-12-17"]).toEqual({ meals: ["밥", "국"] });
    expect(JSON.parse(localStorage.getItem("dt_t1_day:2026-12-17"))).toEqual({ meals: ["밥", "국"] });
    expect(store.isLocalStale("day:2026-12-17")).toBe(false);  // 폰에 적혔으니 표시 해제
  });

  it("대기 중이어도 낡음 표시된 키는 단건 조회가 서버 값을 쓴다", async () => {
    localStorage.setItem("dt_t1_goals", JSON.stringify({ w: 1 }));
    localStorage.setItem("dt_stale_t1", JSON.stringify(["goals"]));
    localStorage.setItem("dt_pendingSync_t1", JSON.stringify(["goals"]));
    getDocMock.mockResolvedValueOnce({ exists: () => true, data: () => ({ value: { w: 2 } }) });
    expect(await store.get("goals")).toEqual({ w: 2 });
  });
});

describe("재검수 3 — 다시 켠 뒤 낡은 체성분 위에 새 체중을 적어도 서버에만 있던 날이 남는다", () => {
  it("폰 [월] (낡음) · 서버 [월, 화] → 수요일 저장 → 서버로 [월, 화, 수]", async () => {
    localStorage.setItem("dt_t1_bodylog", JSON.stringify([mon]));
    localStorage.setItem("dt_stale_t1", JSON.stringify(["bodylog"]));
    getDocMock.mockResolvedValueOnce({ exists: () => true, data: () => ({ value: [mon, tue] }) });
    expect(await store.set("bodylog", [mon, wed])).toBe(true);
    expect(setDocMock.mock.calls.at(-1)[1].value.map((r) => r.date)).toEqual(["2026-12-15", "2026-12-16", "2026-12-17"]);
    expect(JSON.parse(localStorage.getItem("dt_t1_bodylog")).length).toBe(3);
  });

  it("서버를 못 읽으면 보내지 않고 대기열에 둔다(재전송이 합쳐서 보냄)", async () => {
    localStorage.setItem("dt_t1_bodylog", JSON.stringify([mon]));
    localStorage.setItem("dt_stale_t1", JSON.stringify(["bodylog"]));
    getDocMock.mockRejectedValueOnce(new Error("offline"));
    expect(await store.set("bodylog", [mon, wed])).toBe(false);
    expect(setDocMock).not.toHaveBeenCalled();
    expect(getPending("t1")).toEqual(["bodylog"]);
    getDocMock.mockResolvedValueOnce({ exists: () => true, data: () => ({ value: [mon, tue] }) });
    await store.flushPendingSync();
    expect(setDocMock.mock.calls.at(-1)[1].value.map((r) => r.date)).toEqual(["2026-12-15", "2026-12-16", "2026-12-17"]);
  });
});

describe("재검수 4 — 대기 중인 체성분이 있어도 전체 조회가 다른 기기의 날을 빠뜨리지 않는다", () => {
  it("폰 [월, 수](대기) · 서버 [월, 화] → 조회 결과 [월, 화, 수], 지운 날은 되살리지 않음", async () => {
    localStorage.setItem("dt_t1_bodylog", JSON.stringify([mon, wed]));
    localStorage.setItem("dt_pendingSync_t1", JSON.stringify(["bodylog"]));
    addTombstone("t1", "bodylog", "2026-12-14");
    getDocsMock.mockResolvedValueOnce(docs({ bodylog: [{ date: "2026-12-14", weight: 74 }, mon, tue] }));
    const all = await store.getAllData();
    expect(all.bodylog.map((r) => r.date)).toEqual(["2026-12-15", "2026-12-16", "2026-12-17"]);
    expect(getPending("t1")).toEqual(["bodylog"]); // 합친 값은 다음 재전송이 보낸다
  });
});

describe("재검수 5 — 메모리에만 있던 날을 지우면 재전송이 되살리지 않는다", () => {
  it("공간 부족으로 메모리에만 있는 날 → 삭제 → 재전송할 것이 없다", async () => {
    const spy = fullFor(["dt_t1_day:2026-12-17"]);
    setDocMock.mockRejectedValueOnce(new Error("offline"));
    try { await store.set("day:2026-12-17", { meals: ["밥"] }); } finally { spy.mockRestore(); }
    expect(await store.delete("day:2026-12-17")).toBe(true);
    setDocMock.mockClear();
    await store.flushPendingSync();
    expect(setDocMock).not.toHaveBeenCalled();
    expect(store.getLocalAll()["day:2026-12-17"]).toBeUndefined();
    expect(store.isLocalStale("day:2026-12-17")).toBe(false);
  });
});

describe("재검수 6 — 서버에 못 간 프로필은 다시 켠 뒤에도 폰 값이 이긴다", () => {
  it("대기 중인 profile → 단건 조회는 폰 값, 서버 옛 값으로 폰을 덮지 않음", async () => {
    localStorage.setItem("dt_t1_profile", JSON.stringify({ name: "새 이름" }));
    localStorage.setItem("dt_pendingSync_t1", JSON.stringify(["profile"]));
    getDocMock.mockResolvedValue({ exists: () => true, data: () => ({ value: { name: "옛 이름" } }) });
    expect(await store.get("profile")).toEqual({ name: "새 이름" });
    expect(JSON.parse(localStorage.getItem("dt_t1_profile"))).toEqual({ name: "새 이름" });
  });
});

describe("재검수 14 — 서버 값을 폰에 옮겨 적다 공간이 차도 '저장 못 함' 알림을 띄우지 않는다", () => {
  it("전체 조회 중 폰 쓰기 실패 → 알림 없음, 그래도 이번 세션 읽기는 서버 값", async () => {
    await new Promise((r) => setTimeout(r, 5)); // 앞 시험이 남긴 알림 타이머를 먼저 흘려보낸다
    const seen = [];
    const onWarn = (e) => seen.push(e.detail);
    window.addEventListener(STORE_WARNING_EVENT, onWarn);
    const spy = fullFor(["dt_t1_goals"]);
    getDocsMock.mockResolvedValueOnce(docs({ goals: { w: 5 } }));
    try {
      const all = await store.getAllData();
      expect(all.goals).toEqual({ w: 5 });
      await new Promise((r) => setTimeout(r, 5));
      expect(seen).toEqual([]);
      expect(store.getLocalAll().goals).toEqual({ w: 5 });
    } finally { spy.mockRestore(); window.removeEventListener(STORE_WARNING_EVENT, onWarn); }
  });
});

describe("재검수 1 — isDurable: 최신 값이 폰에도 서버에도 없을 때만 false", () => {
  it("공간 부족 + 서버 실패 → false, 서버 성공 → true", async () => {
    const spy = fullFor(["dt_t1_day:2026-12-17"]);
    try {
      setDocMock.mockRejectedValueOnce(new Error("offline"));
      await store.set("day:2026-12-17", { exercises: [1] });
      expect(store.isDurable("day:2026-12-17")).toBe(false);
      setDocMock.mockResolvedValueOnce();
      await store.set("day:2026-12-17", { exercises: [1] });
      expect(store.isDurable("day:2026-12-17")).toBe(true);
    } finally { spy.mockRestore(); }
    expect(store.isDurable("day:2026-12-18")).toBe(true);
  });
});
