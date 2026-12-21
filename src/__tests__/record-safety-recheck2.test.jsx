// @vitest-environment happy-dom
// 교차 검수 #131 재검수 2차(ea0621e) 지적 — 낡은 폰 값 위 두 번째 저장(1) · 대기열도 못 적은 키의
// 안전 판단(2) · 식단·운동 날의 낡은 폰 값(3)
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

import store, { setUserId, _resetStoreMemoryForTests, mergeDayRecords } from "../store.js";
import { getPending } from "../syncQueue.js";

const docs = (obj) => ({ forEach: (fn) => { for (const [id, value] of Object.entries(obj)) fn({ id, data: () => ({ value }) }); } });
const remoteIs = (v) => getDocMock.mockResolvedValue({ exists: () => true, data: () => ({ value: v }) });
const d = (date) => ({ date, weight: 73 });
const dates = (call) => call[1].value.map((r) => r.date);

beforeEach(() => {
  localStorage.clear();
  _resetStoreMemoryForTests();
  setUserId("t1");
  for (const m of [setDocMock, getDocMock, getDocsMock, deleteDocMock]) m.mockReset();
  setDocMock.mockResolvedValue();
  deleteDocMock.mockResolvedValue();
  getDocMock.mockResolvedValue({ exists: () => false });
});

describe("2차 1 — 낡은 체성분 위의 두 번째 저장도 서버에만 있던 날을 지우지 않는다", () => {
  it("폰 [월](낡음) · 서버 [월, 화] → 수 저장 → 목 저장(화면은 화를 모름) → 서버 [월, 화, 수, 목]", async () => {
    localStorage.setItem("dt_t1_bodylog", JSON.stringify([d("2026-12-14")]));
    localStorage.setItem("dt_stale_t1", JSON.stringify(["bodylog"]));
    remoteIs([d("2026-12-14"), d("2026-12-15")]);
    await store.set("bodylog", [d("2026-12-14"), d("2026-12-16")]);
    expect(dates(setDocMock.mock.calls.at(-1))).toEqual(["2026-12-14", "2026-12-15", "2026-12-16"]);
    remoteIs(setDocMock.mock.calls.at(-1)[1].value);
    await store.set("bodylog", [d("2026-12-14"), d("2026-12-16"), d("2026-12-17")]); // 예전: 화가 사라짐
    expect(dates(setDocMock.mock.calls.at(-1))).toEqual(["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17"]);
  });

  it("전체 조회가 서버 값을 화면에 넣은 뒤로는 평소처럼(서버를 다시 읽지 않고) 보낸다", async () => {
    localStorage.setItem("dt_t1_bodylog", JSON.stringify([d("2026-12-14")]));
    localStorage.setItem("dt_stale_t1", JSON.stringify(["bodylog"]));
    remoteIs([d("2026-12-14"), d("2026-12-15")]);
    await store.set("bodylog", [d("2026-12-14"), d("2026-12-16")]);
    getDocsMock.mockResolvedValueOnce(docs({ bodylog: setDocMock.mock.calls.at(-1)[1].value }));
    const all = await store.getAllData();
    // 조회만으로는 풀지 않는다 — 화면이 값을 받기 전 저장도 합쳐야 한다(3차 3)
    getDocMock.mockClear();
    await store.set("bodylog", [d("2026-12-14"), d("2026-12-16")]);
    expect(getDocMock).toHaveBeenCalled();
    store.settleRebase(Object.keys(all)); // 화면 갱신 뒤
    getDocMock.mockClear();
    await store.set("bodylog", [d("2026-12-14"), d("2026-12-15"), d("2026-12-16"), d("2026-12-17")]);
    expect(getDocMock).not.toHaveBeenCalled();
  });
});

describe("2차 3 — 식단·운동 날도 낡은 폰 값 위의 새 기록이 서버 항목을 지우지 않는다", () => {
  it("폰 [A](낡음) · 서버 [A, B] → C 추가 → 서버 [A, C, B]", async () => {
    const A = { name: "밥", ts: 1 }, B = { name: "국", ts: 2 }, C = { name: "김치", ts: 3 };
    localStorage.setItem("dt_t1_day:2026-12-17", JSON.stringify({ meals: [A], exercises: [] }));
    localStorage.setItem("dt_stale_t1", JSON.stringify(["day:2026-12-17"]));
    remoteIs({ meals: [A, B], exercises: [{ name: "걷기", ts: 5 }], mode: "cut" });
    await store.set("day:2026-12-17", { meals: [A, C], exercises: [] });
    const sent = setDocMock.mock.calls.at(-1)[1].value;
    expect(sent.meals).toEqual([A, C, B]);
    expect(sent.exercises).toEqual([{ name: "걷기", ts: 5 }]);
  });

  it("오프라인이라 서버를 못 읽으면 보내지 않고, 온라인 재전송이 합쳐서 보낸다", async () => {
    const A = { name: "밥", ts: 1 }, B = { name: "국", ts: 2 }, C = { name: "김치", ts: 3 };
    localStorage.setItem("dt_t1_day:2026-12-17", JSON.stringify({ meals: [A] }));
    localStorage.setItem("dt_stale_t1", JSON.stringify(["day:2026-12-17"]));
    getDocMock.mockRejectedValueOnce(new Error("offline"));
    expect(await store.set("day:2026-12-17", { meals: [A, C] })).toBe(false);
    expect(setDocMock).not.toHaveBeenCalled();
    remoteIs({ meals: [A, B] });
    await store.flushPendingSync();
    expect(setDocMock.mock.calls.at(-1)[1].value.meals).toEqual([A, C, B]);
  });

  it("낡음 표시가 없는 평소의 하루 저장은 서버를 읽지 않고 그대로 보낸다", async () => {
    localStorage.setItem("dt_t1_day:2026-12-16", "{}"); // 이 기기에 기록이 있는 평소 상태(#135 Codex 1의 빈 기기 규칙 밖)
    await store.set("day:2026-12-17", { meals: [{ name: "밥", ts: 1 }] });
    expect(getDocMock).not.toHaveBeenCalled();
    expect(setDocMock.mock.calls.at(-1)[1].value).toEqual({ meals: [{ name: "밥", ts: 1 }] });
  });

  it("3차 1 — 옛 바탕에서 C 추가 → C 수정 → C 삭제: 서버에 C가 두 개 생기거나 되살아나지 않는다", async () => {
    const A = { n: "밥", k: 300, ts: 1 }, B = { n: "국", k: 100, ts: 2 };
    localStorage.setItem("dt_t1_day:2026-12-17", JSON.stringify({ meals: [A] }));
    localStorage.setItem("dt_stale_t1", JSON.stringify(["day:2026-12-17"]));
    let server = { meals: [A, B] };
    getDocMock.mockImplementation(async () => ({ exists: () => true, data: () => ({ value: server }) }));
    setDocMock.mockImplementation(async (_ref, { value }) => { server = value; });
    await store.set("day:2026-12-17", { meals: [A, { n: "김치", k: 30, ts: 3 }] });
    await store.set("day:2026-12-17", { meals: [A, { n: "김치", k: 40, ts: 3 }] }); // 고침
    expect(server.meals.map((m) => `${m.n}${m.k}`)).toEqual(["밥300", "김치40", "국100"]);
    await store.set("day:2026-12-17", { meals: [A] }); // 이 기기에서 지움
    expect(server.meals.map((m) => m.n)).toEqual(["밥", "국"]);
  });

  it("3차 2 — 서버가 칸 순서를 바꿔 저장해도 같은 항목은 한 번만", () => {
    const local = { meals: [{ n: "밥", k: 300, ts: 1 }] };
    const remote = { meals: [{ k: 300, n: "밥", ts: 1 }] };
    expect(mergeDayRecords(local, remote).meals).toHaveLength(1);
    expect(mergeDayRecords({ meals: [{ a: 1, b: 2 }] }, { meals: [{ b: 2, a: 1 }] }).meals).toHaveLength(1);
  });

  it("mergeDayRecords: 같은 내용은 한 번만, 그 외 칸은 이 기기 값", () => {
    const m = { name: "밥", ts: 1 };
    expect(mergeDayRecords({ meals: [m], mode: "bulk" }, { meals: [m], exercises: [], mode: "cut", dayType: "rest" }))
      .toEqual({ meals: [m], exercises: [], mode: "bulk", dayType: "rest" });
  });
});

describe("2차 2 — 폰이 꽉 차 대기열도 못 적고 서버도 실패하면 '안전'이 아니다", () => {
  it("모든 폰 쓰기 실패 + 서버 실패 → isDurable false, 같은 세션 재전송이 보낸다", async () => {
    const orig = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, "setItem").mockImplementation(() => { throw new DOMException("full", "QuotaExceededError"); });
    setDocMock.mockRejectedValueOnce(new Error("offline"));
    try {
      expect(await store.set("day:2026-12-17", { meals: [{ name: "밥", ts: 1 }] })).toBe(false);
      expect(store.isDurable("day:2026-12-17")).toBe(false); // 예전: true → 수신함 원본 삭제
      expect(getPending("t1")).toEqual(["day:2026-12-17"]);
    } finally { spy.mockRestore(); void orig; }
    await store.flushPendingSync();
    expect(setDocMock.mock.calls.at(-1)[1].value).toEqual({ meals: [{ name: "밥", ts: 1 }] });
    expect(store.isDurable("day:2026-12-17")).toBe(true);
  });
});

describe("#131 재검수 4차", () => {
  it("1 전체 조회가 실패해 폰 값을 돌려준 뒤에는 표시를 풀지 않는다 → 온라인 저장도 합친다", async () => {
    const A = { n: "밥", ts: 1 }, B = { n: "국", ts: 2 }, C = { n: "김치", ts: 3 };
    localStorage.setItem("dt_t1_day:2026-12-17", JSON.stringify({ meals: [A] }));
    localStorage.setItem("dt_stale_t1", JSON.stringify(["day:2026-12-17"]));
    getDocMock.mockRejectedValueOnce(new Error("offline"));
    await store.set("day:2026-12-17", { meals: [A, C] }); // 오프라인
    getDocsMock.mockRejectedValueOnce(new Error("offline"));
    const all = await store.getAllData();
    store.settleRebase(Object.keys(all));
    remoteIs({ meals: [A, B] });
    await store.set("day:2026-12-17", { meals: [A, C] }); // 온라인
    expect(setDocMock.mock.calls.at(-1)[1].value.meals).toEqual([A, C, B]);
  });

  it("2 서버에 이름·시각이 같은 항목이 둘이면 둘 다 남긴다", () => {
    const rice = { n: "밥", ts: 5 };
    const out = mergeDayRecords({ meals: [rice, { n: "김치", ts: 9 }] }, { meals: [rice, rice] });
    expect(out.meals.filter((m) => m.n === "밥")).toHaveLength(2);
  });

  it("3 낡은 폰 값을 조회가 서버 값으로 바꾼 직후(화면 갱신 전) 저장도 합친다", async () => {
    const A = { n: "밥", ts: 1 }, B = { n: "국", ts: 2 }, C = { n: "김치", ts: 3 };
    localStorage.setItem("dt_t1_day:2026-12-17", JSON.stringify({ meals: [A] }));
    localStorage.setItem("dt_stale_t1", JSON.stringify(["day:2026-12-17"]));
    getDocsMock.mockResolvedValueOnce(docs({ "day:2026-12-17": { meals: [A, B] } }));
    const all = await store.getAllData();
    remoteIs({ meals: [A, B] });
    await store.set("day:2026-12-17", { meals: [A, C] }); // 화면은 아직 [A]
    expect(setDocMock.mock.calls.at(-1)[1].value.meals).toEqual([A, C, B]);
    store.settleRebase(Object.keys(all)); // 화면 갱신 뒤
    getDocMock.mockClear();
    await store.set("day:2026-12-17", { meals: [A, B, C] });
    expect(getDocMock).not.toHaveBeenCalled();
  });
});

describe("#131 재검수 5차", () => {
  it("1 폰이 꽉 찬 채 이 세션에서 지운 음식은 전체 조회 뒤에도 되살아나지 않는다", async () => {
    const A = { n: "밥", ts: 1 }, B = { n: "국", ts: 2 };
    localStorage.setItem("dt_t1_day:2026-12-17", JSON.stringify({ meals: [A, B] }));
    const orig = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, "setItem").mockImplementation((k, v) => {
      if (k === "dt_t1_day:2026-12-17") throw new DOMException("full", "QuotaExceededError");
      return orig(k, v);
    });
    try {
      setDocMock.mockRejectedValueOnce(new Error("offline"));
      await store.set("day:2026-12-17", { meals: [A] }); // B 지움 — 메모리에만
      getDocsMock.mockResolvedValueOnce(docs({ "day:2026-12-17": { meals: [A, B] } }));
      const all = await store.getAllData();
      expect(all["day:2026-12-17"].meals).toEqual([A]); // 예전: [A, B]
    } finally { spy.mockRestore(); }
  });

  it("3 조회 뒤 화면 갱신 전 저장이 실패하면 표시를 풀지 않아, 재전송이 서버 B를 지키며 합친다", async () => {
    const A = { n: "밥", ts: 1 }, B = { n: "국", ts: 2 }, C = { n: "김치", ts: 3 };
    localStorage.setItem("dt_t1_day:2026-12-17", JSON.stringify({ meals: [A] }));
    localStorage.setItem("dt_stale_t1", JSON.stringify(["day:2026-12-17"]));
    getDocsMock.mockResolvedValueOnce(docs({ "day:2026-12-17": { meals: [A, B] } }));
    const all = await store.getAllData();
    getDocMock.mockRejectedValueOnce(new Error("offline"));
    await store.set("day:2026-12-17", { meals: [A, C] }); // 화면은 아직 [A], 실패
    store.settleRebase(Object.keys(all));
    remoteIs({ meals: [A, B] });
    await store.flushPendingSync();
    expect(setDocMock.mock.calls.at(-1)[1].value.meals).toEqual([A, C, B]);
  });
});

describe("#131 Codex 검수", () => {
  const full = (key) => {
    const orig = localStorage.setItem.bind(localStorage);
    return vi.spyOn(localStorage, "setItem").mockImplementation((k, v) => {
      if (k === key) throw new DOMException("full", "QuotaExceededError");
      return orig(k, v);
    });
  };

  it("1 오프라인에 폰에 적은 국은, 다음 저장이 공간 부족으로 실패하고 재시작해도 사라지지 않는다", async () => {
    const A = { n: "밥", ts: 1 }, B = { n: "국", ts: 2 }, C = { n: "김치", ts: 3 }, X = { n: "사과", ts: 4 };
    localStorage.setItem("dt_t1_day:2026-12-17", JSON.stringify({ meals: [A] }));
    setDocMock.mockRejectedValueOnce(new Error("offline"));
    await store.set("day:2026-12-17", { meals: [A, B] }); // 폰에 저장됨, 서버 실패
    const spy = full("dt_t1_day:2026-12-17");
    try {
      setDocMock.mockRejectedValueOnce(new Error("offline"));
      await store.set("day:2026-12-17", { meals: [A, B, C] }); // 폰 공간 부족 + 서버 실패
    } finally { spy.mockRestore(); }
    _resetStoreMemoryForTests(); // 앱 재시작
    remoteIs({ meals: [A, X] }); // 서버: 밥 + 다른 기기의 사과
    setDocMock.mockClear();
    await store.flushPendingSync();
    const sent = setDocMock.mock.calls.at(-1)[1].value.meals;
    expect(sent).toEqual(expect.arrayContaining([A, B, X])); // 예전: 보내지 않아 국이 사라짐
    expect(sent.length).toBe(3);
  });

  it("1 낡은 폰 값의 같은 항목은 서버 쪽이 이긴다(다른 기기에서 고친 양이 되돌아가지 않음)", async () => {
    const A1 = { n: "밥", ts: 1, q: 1 }, A2 = { n: "밥", ts: 1, q: 2 };
    localStorage.setItem("dt_t1_day:2026-12-17", JSON.stringify({ meals: [A1] }));
    localStorage.setItem("dt_stale_t1", JSON.stringify(["day:2026-12-17"]));
    localStorage.setItem("dt_pendingSync_t1", JSON.stringify(["day:2026-12-17"]));
    remoteIs({ meals: [A2] });
    await store.flushPendingSync();
    expect(setDocMock.mock.calls.at(-1)[1].value.meals).toEqual([A2]);
  });

  it("1 낡은 설정 같은 합칠 수 없는 키는 예전처럼 보내지 않는다", async () => {
    localStorage.setItem("dt_t1_goals", JSON.stringify({ w: 1 }));
    localStorage.setItem("dt_stale_t1", JSON.stringify(["goals"]));
    localStorage.setItem("dt_pendingSync_t1", JSON.stringify(["goals"]));
    await store.flushPendingSync();
    expect(setDocMock).not.toHaveBeenCalled();
    expect(getPending("t1")).toEqual([]);
  });

  it("2 확정본을 폰·서버 어디에도 못 적으면 bodylog 는 '남지 않음'으로 보인다(초안을 지우지 않는 근거)", async () => {
    const spy = full("dt_t1_bodylog");
    try {
      setDocMock.mockRejectedValueOnce(new Error("offline"));
      await store.set("bodylog", [d("2026-12-17")]);
      expect(store.isDurable("bodylog")).toBe(false);
    } finally { spy.mockRestore(); }
  });

  it("3 전체 조회 중에 적은 국은 조회 결과가 서버 옛 값으로 되돌리지 않는다", async () => {
    const A = { n: "밥", ts: 1 }, B = { n: "국", ts: 2 };
    localStorage.setItem("dt_t1_day:2026-12-17", JSON.stringify({ meals: [A] }));
    let release;
    getDocsMock.mockReturnValueOnce(new Promise((r) => { release = () => r(docs({ "day:2026-12-17": { meals: [A] } })); }));
    const mark = store.writeMark();
    const p = store.getAllData();
    await store.set("day:2026-12-17", { meals: [A, B] }); // 조회 중 저장
    release();
    const all = await p;
    expect(all["day:2026-12-17"].meals).toEqual([A, B]); // 예전: [A]
    expect(JSON.parse(localStorage.getItem("dt_t1_day:2026-12-17")).meals).toEqual([A, B]);
    expect(store.writtenSince(mark, "day:2026-12-17")).toBe(true);
    expect(store.writtenSince(mark, "day:2026-12-16")).toBe(false);
  });
});

import { keepLocalWritten } from "../resyncLocal.js";
describe("#131 Codex 재확인", () => {
  it("3 조회 중(공용 목록 기다리는 사이) 서버에 없던 오늘의 첫 끼니도 화면 목록에 남는다", () => {
    const remote = { "day:2026-12-18": { meals: [{ n: "밥", ts: 1 }] } };
    const local = { ...remote, "day:2026-12-19": { meals: [{ n: "국", ts: 2 }] } };
    const out = keepLocalWritten(remote, local, (k) => k === "day:2026-12-19");
    expect(Object.keys(out).sort()).toEqual(["day:2026-12-18", "day:2026-12-19"]); // 예전: 오늘이 빠짐
    expect(out["day:2026-12-19"].meals[0].n).toBe("국");
  });
  it("조회 뒤 저장 안 한 키는 서버 값 그대로", () => {
    const out = keepLocalWritten({ a: 1 }, { a: 2, b: 3 }, () => false);
    expect(out).toEqual({ a: 1 });
  });
  it("1 재시작 뒤 낡은 폰 체성분은 서버의 새 값을 덮지 않고, 폰에만 있는 날만 더한다", async () => {
    localStorage.setItem("dt_t1_bodylog", JSON.stringify([{ date: "2026-12-15", weight: 70 }, { date: "2026-12-16", weight: 70.2 }]));
    localStorage.setItem("dt_stale_t1", JSON.stringify(["bodylog"]));
    localStorage.setItem("dt_pendingSync_t1", JSON.stringify(["bodylog"]));
    remoteIs([{ date: "2026-12-15", weight: 71 }]);
    await store.flushPendingSync();
    expect(setDocMock.mock.calls.at(-1)[1].value).toEqual([{ date: "2026-12-15", weight: 71 }, { date: "2026-12-16", weight: 70.2 }]);
  });
});

import { addTombstone } from "../syncQueue.js";
describe("#131 재확인 P2", () => {
  it("이 기기에서 지운 체성분(흔적 있음)은 낡은 폰 값에 남아 있어도 재전송이 되살리지 않는다", async () => {
    localStorage.setItem("dt_t1_bodylog", JSON.stringify([{ date: "2026-12-15", weight: 70 }, { date: "2026-12-16", weight: 70.2 }]));
    localStorage.setItem("dt_stale_t1", JSON.stringify(["bodylog"]));
    localStorage.setItem("dt_pendingSync_t1", JSON.stringify(["bodylog"]));
    addTombstone("t1", "bodylog", "2026-12-16");
    remoteIs([{ date: "2026-12-15", weight: 71 }]);
    await store.flushPendingSync();
    expect(setDocMock.mock.calls.at(-1)[1].value).toEqual([{ date: "2026-12-15", weight: 71 }]);
  });
});

describe("#131 Codex 2차", () => {
  it("1 재시작 뒤 재전송이 실패하고 전체 조회만 성공해도 폰에만 있던 국이 남는다(대기열 유지)", async () => {
    const A = { n: "밥", ts: 1 }, B = { n: "국", ts: 2 }, X = { n: "사과", ts: 4 };
    localStorage.setItem("dt_t1_day:2026-12-17", JSON.stringify({ meals: [A, B] }));
    localStorage.setItem("dt_stale_t1", JSON.stringify(["day:2026-12-17"]));
    localStorage.setItem("dt_pendingSync_t1", JSON.stringify(["day:2026-12-17"]));
    getDocMock.mockRejectedValue(new Error("offline"));
    await store.flushPendingSync();
    expect(getPending("t1")).toEqual(["day:2026-12-17"]);
    getDocsMock.mockResolvedValueOnce(docs({ "day:2026-12-17": { meals: [A, X] } }));
    const all = await store.getAllData();
    expect(all["day:2026-12-17"].meals).toEqual(expect.arrayContaining([A, B, X])); // 예전: [A, X] — 국 사라짐
    expect(getPending("t1")).toEqual(["day:2026-12-17"]);
    getDocMock.mockReset(); remoteIs({ meals: [A, X] });
    await store.flushPendingSync();
    expect(setDocMock.mock.calls.at(-1)[1].value.meals).toEqual(expect.arrayContaining([A, B, X]));
  });

  it("2 재시작 뒤 재전송 직후(화면 갱신 전) 저장도 서버 항목을 지우지 않는다", async () => {
    const A = { n: "밥", ts: 1 }, X = { n: "사과", ts: 4 }, C = { n: "김치", ts: 5 };
    localStorage.setItem("dt_t1_day:2026-12-17", JSON.stringify({ meals: [A] }));
    localStorage.setItem("dt_stale_t1", JSON.stringify(["day:2026-12-17"]));
    localStorage.setItem("dt_pendingSync_t1", JSON.stringify(["day:2026-12-17"]));
    remoteIs({ meals: [A, X] });
    await store.flushPendingSync();
    await store.set("day:2026-12-17", { meals: [A, C] }); // 화면은 아직 [A]
    expect(setDocMock.mock.calls.at(-1)[1].value.meals).toEqual(expect.arrayContaining([A, C, X])); // 예전: [A, C]
  });
});

import { clearLocalUserData } from "../store.js";
describe("#135 Codex 검수", () => {
  const w = (date, weight) => ({ date, weight });
  it("1 로그아웃으로 폰을 비운 뒤 다시 로그인해 불러오기 전에 체중을 적어도 서버의 1~3일이 남는다", async () => {
    localStorage.setItem("dt_t1_bodylog", JSON.stringify([w("2026-12-01", 73)]));
    clearLocalUserData("t1");
    setUserId("t1"); // 다시 로그인
    remoteIs([w("2026-12-01", 73), w("2026-12-02", 72.9), w("2026-12-03", 72.8)]);
    await store.set("bodylog", [w("2026-12-04", 72.7)]); // 화면은 아직 빈 목록 위에 4일만
    expect(setDocMock.mock.calls.at(-1)[1].value.map((r) => r.date)).toEqual(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"]); // 예전: 4일만
    // 화면이 서버 값을 받기 전 두 번째 저장도 합친다
    remoteIs(setDocMock.mock.calls.at(-1)[1].value);
    await store.set("bodylog", [w("2026-12-04", 72.7), w("2026-12-05", 72.6)]);
    expect(setDocMock.mock.calls.at(-1)[1].value.length).toBe(5);
  });

  it("1 재확인 2 — 오프라인이라 기기 캐시의 빈 답이 오면 조회 실패로 보고 빈 기기 보호를 풀지 않는다", async () => {
    getDocsMock.mockResolvedValueOnce({ empty: true, size: 0, metadata: { fromCache: true }, forEach: () => {} });
    expect(store.isFreshBeforeSync()).toBe(true);
    await store.getAllData();
    expect(store.isFreshBeforeSync()).toBe(true); // 예전: false — 덮개가 풀리고 다음 저장이 서버 이력을 덮었다
    remoteIs([w("2026-12-01", 73), w("2026-12-02", 72.9)]);
    await store.set("bodylog", [w("2026-12-04", 72.7)]);
    expect(setDocMock.mock.calls.at(-1)[1].value.map((r) => r.date)).toEqual(["2026-12-01", "2026-12-02", "2026-12-04"]);
    // 서버 답(캐시 아님)이 오면 풀린다
    getDocsMock.mockResolvedValueOnce({ ...docs({ bodylog: setDocMock.mock.calls.at(-1)[1].value }), metadata: { fromCache: false } });
    await store.getAllData();
    expect(store.isFreshBeforeSync()).toBe(false);
  });

  it("1 같은 날 끼니도 — 빈 폰에서 불러오기 전 저장은 서버 끼니를 지우지 않는다", async () => {
    const A = { n: "밥", ts: 1 }, B = { n: "국", ts: 2 };
    remoteIs({ meals: [A] });
    await store.set("day:2026-12-17", { meals: [B] });
    expect(setDocMock.mock.calls.at(-1)[1].value.meals).toEqual(expect.arrayContaining([A, B]));
  });

  it("2 로그아웃 전에 보낸 옛 저장의 응답이 다시 로그인한 뒤 새 저장의 '다시 보내기' 표시를 지우지 않는다", async () => {
    localStorage.setItem("dt_t1_day:2026-12-16", "{}");
    let releaseOld;
    setDocMock.mockReturnValueOnce(new Promise((r) => { releaseOld = r; }));
    const old = store.set("day:2026-12-17", { meals: [{ n: "밥", ts: 1 }] });
    await Promise.resolve();
    clearLocalUserData("t1");
    setUserId("t1");
    localStorage.setItem("dt_t1_day:2026-12-16", "{}");
    remoteIs({ meals: [] });
    setDocMock.mockRejectedValueOnce(new Error("offline"));
    await store.set("day:2026-12-17", { meals: [{ n: "국", ts: 2 }] }); // 새 저장 실패 — 대기열에 있어야 함
    releaseOld(); await old;
    expect(getPending("t1")).toContain("day:2026-12-17"); // 예전: 옛 응답이 표시를 지움
  });
});

describe("#131 Codex 최종", () => {
  it("1 서버에 없던 오늘 첫 끼니가 폰에만 남은 채 재시작 — 재전송 실패·전체 조회 성공이어도 화면에 오늘이 있고, 이어 적은 국과 함께 올라간다", async () => {
    const A = { n: "밥", ts: 1 }, B = { n: "국", ts: 2 };
    localStorage.setItem("dt_t1_day:2026-12-20", JSON.stringify({ meals: [A] }));
    localStorage.setItem("dt_stale_t1", JSON.stringify(["day:2026-12-20"]));
    localStorage.setItem("dt_pendingSync_t1", JSON.stringify(["day:2026-12-20"]));
    getDocMock.mockRejectedValue(new Error("offline"));
    await store.flushPendingSync();
    getDocsMock.mockResolvedValueOnce(docs({})); // 서버에는 그날 문서가 없다
    const all = await store.getAllData();
    expect(all["day:2026-12-20"]).toEqual({ meals: [A] }); // 예전: 없음 — 화면에서 오늘이 빠졌다
    expect(getPending("t1")).toEqual(["day:2026-12-20"]);
    getDocMock.mockReset(); getDocMock.mockResolvedValue({ exists: () => false });
    await store.set("day:2026-12-20", { meals: [A, B] });
    expect(setDocMock.mock.calls.at(-1)[1].value.meals).toEqual([A, B]); // 예전: [B] — 밥이 사라졌다
  });
});

describe("#135 Codex 최종", () => {
  it("1 불러오는 중에 로그아웃 → 같은 계정으로 다시 로그인 → 늦게 온 옛 답은 버려져 빈 기기 보호가 남는다", async () => {
    let release;
    getDocsMock.mockReturnValueOnce(new Promise((r) => { release = () => r(docs({ bodylog: [{ date: "2026-12-01", weight: 73 }] })); }));
    expect(store.isFreshBeforeSync()).toBe(true);
    const p = store.getAllData();
    clearLocalUserData("t1"); // 로그아웃
    setUserId("t1"); // 같은 계정으로 다시 로그인
    release();
    expect(await p).toEqual({});
    expect(store.isFreshBeforeSync()).toBe(true); // 예전: false — 덮개가 안 떠 다음 저장이 서버 이력을 덮었다
    expect(localStorage.getItem("dt_t1_bodylog")).toBeNull();
  });

  it("2 빈 기기에서 첫 조회가 실패한 사이 하루 기록이 생겨도, 다시 켜면 여전히 빈 기기로 본다", async () => {
    expect(store.isFreshBeforeSync()).toBe(true);
    getDocsMock.mockRejectedValueOnce(new Error("offline"));
    await store.getAllData();
    await store.set("day:2026-12-20", { meals: [], exercises: [{ n: "걷기", importKey: "k1" }] }); // 자동 수신 등
    _resetStoreMemoryForTests(); setUserId("t1"); // 앱 다시 시작
    expect(store.isFreshBeforeSync()).toBe(true); // 예전: false — 폰에 하루 기록이 있어 "평소 기기"로 봤다
    getDocsMock.mockResolvedValueOnce(docs({}));
    await store.getAllData();
    expect(store.isFreshBeforeSync()).toBe(false);
    expect(localStorage.getItem("dt_needsHydrate_t1")).toBeNull();
  });
});
