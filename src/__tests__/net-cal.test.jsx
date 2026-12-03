// 보정 섭취 판정 순수 함수 — NetCalCard에서 뽑아 홈 다이얼과 같이 쓴다(2026-12 R1).
// 경계값은 netcalcard.test.jsx(신호등 이모지)와 같은 숫자로 확인한다: 두 화면의 판정이 하나여야 한다.
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { netCalStatus, NET_CAL_ZONES } from "../netCal.js";
import { NetCalCard } from "../components/NetCalCard.jsx";

const T = { exercise: 0, targetK: 1570 };
const zoneOf = (intake, extra = {}) => netCalStatus({ ...T, intake, ...extra }).zone.key;

describe("netCalStatus — 경계값 (위험<0.75t / 주의<0.90t / 적정≤t / 초과>t)", () => {
  it("t=1570이면 z1=1178, z2=1413", () => {
    const r = netCalStatus({ ...T, intake: 0 });
    expect([r.t, r.z1, r.z2]).toEqual([1570, 1178, 1413]);
  });
  it.each([[1177, "low"], [1178, "aggressive"], [1412, "aggressive"], [1413, "ok"], [1570, "ok"], [1571, "over"]])(
    "보정섭취 %i → %s", (intake, key) => { expect(zoneOf(intake)).toBe(key); });
});

describe("netCalStatus — 운동 되먹기(모드별 계수)", () => {
  it("감량: 운동 600의 50% = 300을 빼고, 기준도 300 낮춘다", () => {
    const r = netCalStatus({ intake: 1800, exercise: 600, targetK: 1870, mode: "cut" });
    expect(r.eatback).toBe(300);
    expect(r.adj).toBe(1500);
    expect(r.t).toBe(1570);
    expect(r.fbPct).toBe(50);
    expect(r.left).toBe(70);
  });
  it("유지: 계수 100%", () => {
    const r = netCalStatus({ intake: 2000, exercise: 400, targetK: 2400, mode: "maintain" });
    expect(r.eatback).toBe(400);
    expect(r.adj).toBe(1600);
    expect(r.t).toBe(2000);
  });
  it("targetK가 없으면 1800 기준(옛 동작 그대로)", () => {
    expect(netCalStatus({ intake: 0, exercise: 0, targetK: 0 }).t).toBe(1800);
  });
});

describe("netCalStatus ↔ NetCalCard — 같은 판정", () => {
  it.each([1000, 1178, 1413, 1570, 1700])("섭취 %i: 카드의 신호등 = 함수의 구간", (intake) => {
    const html = renderToStaticMarkup(<NetCalCard {...T} intake={intake} />);
    const r = netCalStatus({ ...T, intake });
    expect(html).toContain(r.emoji);
    expect(html).toContain(r.status);
    expect(NET_CAL_ZONES.filter((z) => html.includes(z.emoji))).toHaveLength(1);
  });
});
