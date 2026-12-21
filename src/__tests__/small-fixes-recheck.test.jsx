// @vitest-environment happy-dom
// #134 교차 검수 지적 — 2 오프라인 캐시의 빈 사진 목록 · 4 비슷한 보정 제안 숨기기
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

const { getDocsMock } = vi.hoisted(() => ({ getDocsMock: vi.fn() }));
vi.mock("../firebase.js", () => ({ db: {} }));
vi.mock("firebase/firestore", () => ({
  doc: (_db, ...p) => p.join("/"), getDoc: vi.fn(), setDoc: vi.fn(), deleteDoc: vi.fn(),
  collection: (_db, ...p) => p.join("/"), getDocs: (...a) => getDocsMock(...a),
}));

import { setUserId, listProgressPhotos } from "../store.js";
import { isSimilarDelta } from "../components/AdaptiveTdeeCard.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => { localStorage.clear(); setUserId("t1"); getDocsMock.mockReset(); });

describe("#134 검수 2 — 오프라인 캐시의 빈 사진 목록은 '모름'", () => {
  it("fromCache + 빈 목록 → null(다시 불러오기), 서버의 빈 목록 → []", async () => {
    getDocsMock.mockResolvedValueOnce({ empty: true, size: 0, metadata: { fromCache: true }, forEach() {} });
    expect(await listProgressPhotos()).toBe(null);
    getDocsMock.mockResolvedValueOnce({ empty: true, size: 0, metadata: { fromCache: false }, forEach() {} });
    expect(await listProgressPhotos()).toEqual([]);
    getDocsMock.mockResolvedValueOnce({ empty: false, size: 1, metadata: { fromCache: true }, forEach(fn) { fn({ id: "a", data: () => ({ date: "2026-12-01" }) }); } });
    expect((await listProgressPhotos()).map((p) => p.id)).toEqual(["a"]);
  });
});

describe("#134 검수 4 — '나중에' 뒤 비슷한 제안은 다시 뜨지 않는다", () => {
  it("−55 를 미룬 뒤 −54·−20 → 숨김, −110·+40 → 보임", () => {
    expect(isSimilarDelta(-55, -54)).toBe(true);
    expect(isSimilarDelta(-55, -20)).toBe(true);
    expect(isSimilarDelta(-55, -110)).toBe(false);
    expect(isSimilarDelta(-55, 40)).toBe(false);
    expect(isSimilarDelta(null, -54)).toBe(false);
  });
});

describe("#134 재검수 2차 13 — 0 근처 제안은 방향이 바뀌어도 '나중에'가 유지된다", () => {
  it("+2 를 미룸 → −1 은 같은 제안, −60 은 다른 제안", async () => {
    const { isSimilarDelta } = await import("../components/AdaptiveTdeeCard.jsx");
    expect(isSimilarDelta(-1, 2)).toBe(true);
    expect(isSimilarDelta(-60, 2)).toBe(false);
    expect(isSimilarDelta(-55, -54)).toBe(true);
    expect(isSimilarDelta(-45, 45)).toBe(false); // 3차 9 — 반대 방향은 숨기지 않음
  });
});
