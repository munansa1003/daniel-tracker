// @vitest-environment happy-dom
// 맨 위 머리줄·월간 달력 "C 채운 원"(2026-12) — 모양이 바뀌어도 예전 링 달력의 기능이 하나도 빠지지 않았는지 고정한다.
// 예전 기능: 날짜 버튼으로 열고 닫기 · 달 넘기기(◀ ▶) · 날짜 누르면 그 날로 이동하고 닫힘 · "오늘" 칩(오늘·당월이면 숨김)
// · 일요일 시작 · 날짜별 적정/초과(오늘은 판정 안 함) · 탄단지 진행 · 휴식일 · 컨디션 표시 · 머리줄 앱 이름·모드·목표 체지방·이름.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { AppHeader, CalendarSheet, calDay, cellLabel, macroDots, monthCells, shiftMonth, longDate } from "../components/CalendarSheet.jsx";
import { aggregateDay, calcTargets, restTargets, isCalOk, effectiveDayMode } from "../utils.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const T = { cut: calcTargets(73, 175, 35, "cut"), maintain: calcTargets(73, 175, 35, "maintain"), rest: restTargets(73) };
const dayTargetK = (m) => T[m].k;
const meal = (k, p, c, f) => ({ n: "x", k, p, c, f, serving: 1, hour: 12 });
const DAYS = {
  "2026-12-01": { meals: [meal(T.cut.k - 300, T.cut.p, T.cut.c, T.cut.f)] },          // 적정 + 점 3개 켜짐
  "2026-12-02": { meals: [meal(T.cut.k + 600, T.cut.p * 0.5, T.cut.c, T.cut.f * 0.89)] }, // 초과, 탄만 켜짐
  "2026-12-03": { dayType: "rest", meals: [meal(1600, 100, 100, 40)] },                // 휴식일 기준(1,675)으로 적정
  "2026-12-04": { meals: [meal(T.cut.k + 900, 10, 10, 10)] },                          // 오늘: 판정 안 함
};
const EVENTS = [{ id: "e1", type: "injury", start: "2026-12-02", end: "2026-12-02" }];
const getDay = (ds, todayStr = "2026-12-04") => calDay({ ds, dd: DAYS[ds], todayStr, targetsByMode: T, dayTargetK, healthEvents: EVENTS });

// 예전 App.jsx 링 달력의 판정식을 그대로 옮긴 기준값
function oldJudge(ds, todayStr) {
  const dd = DAYS[ds];
  const a = dd ? aggregateDay(dd) : null;
  const dMode = effectiveDayMode(dd, a ? a.ex : 0, dd?.mode || "cut");
  const dT = T[dMode] || T.cut;
  return {
    pP: a ? Math.min(a.p / dT.p, 1) : 0, pC: a ? Math.min(a.c / dT.c, 1) : 0, pF: a ? Math.min(a.f / dT.f, 1) : 0,
    calOk: a && ds !== todayStr ? isCalOk(a.k, a.ex, dayTargetK(dMode, ds), dMode) : null,
  };
}

describe("calDay — 판정은 예전 링 달력과 같다", () => {
  it("12월 1~5일 모두 예전 판정식과 같은 값", () => {
    for (const ds of ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]) {
      const i = getDay(ds);
      expect({ pP: i.pP, pC: i.pC, pF: i.pF, calOk: i.calOk }, ds).toEqual(oldJudge(ds, "2026-12-04"));
    }
  });
  it("적정 · 초과 · 휴식일 기준 · 오늘 미판정 · 기록 없음", () => {
    expect(getDay("2026-12-01").calOk).toBe(true);
    expect(getDay("2026-12-02").calOk).toBe(false);
    expect(getDay("2026-12-03")).toMatchObject({ calOk: true, rest: true });
    expect(getDay("2026-12-04")).toMatchObject({ calOk: null, has: true, isToday: true });
    expect(getDay("2026-12-05")).toMatchObject({ calOk: null, has: false });
    expect(getDay("2026-12-02").hev.type).toBe("injury");
  });
  it("점 3개(단·탄·지)는 목표의 90% 이상일 때만 켜진다", () => {
    expect(macroDots(getDay("2026-12-01"))).toEqual([true, true, true]);
    expect(macroDots(getDay("2026-12-02"))).toEqual([false, true, false]); // 단 50%, 지방 89%
    expect(macroDots(getDay("2026-12-05"))).toEqual([false, false, false]);
  });
  it("읽어 주는 이름에 오늘·적정·초과·휴식일·컨디션이 들어간다", () => {
    expect(cellLabel(getDay("2026-12-02"))).toBe("2일 초과 부상");
    expect(cellLabel(getDay("2026-12-03"))).toBe("3일 적정 휴식일");
    expect(cellLabel(getDay("2026-12-04"))).toBe("4일 오늘");
  });
  it("감사 #120 F2·U1: 먹은 기록이 없는 날(운동·휴식 도장만)은 '적정'·'초과'라고 읽지 않고 빈 칸", () => {
    const base = { ds: "2026-12-07", day: 7, isToday: false, pP: 0, pC: 0, pF: 0, rest: false, hev: null };
    expect(cellLabel({ ...base, has: false, calOk: true })).toBe("7일");
    expect(cellLabel({ ...base, has: false, calOk: false, rest: true })).toBe("7일 휴식일");
    expect(cellLabel({ ...base, has: true, calOk: true })).toBe("7일 적정");
    // 실제 계산 경로: 운동만 적은 날(먹은 kcal 0)
    const exOnly = calDay({ ds: "2026-12-07", dd: { exercises: [{ n: "run", kcal: 300, duration: 30 }] }, todayStr: "2026-12-10", targetsByMode: T, dayTargetK, healthEvents: [] });
    expect(exOnly.has).toBe(false);
    expect(cellLabel(exOnly)).toBe("7일");
  });
  it("날짜 도우미", () => {
    expect(monthCells("2026-12")).toMatchObject({ offset: 2 }); // 12월 1일 = 화요일
    expect(monthCells("2026-02").list.length).toBe(28);
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(longDate("2026-12-04")).toBe("12월 4일 금요일");
  });
});

async function render(el) {
  const div = document.createElement("div");
  document.body.appendChild(div);
  let root;
  await act(async () => { root = createRoot(div); root.render(el); });
  return { div, rerender: (e) => act(async () => root.render(e)) };
}
const byLabel = (label) => document.querySelector(`button[aria-label="${label}"]`);

function sheet(over = {}) {
  const p = { open: true, onClose: vi.fn(), calMonth: "2026-12", setCalMonth: vi.fn(), date: "2026-12-04", todayStr: "2026-12-04",
    getDay: (ds) => getDay(ds), onPick: vi.fn(), onToday: vi.fn(), maintain: false, ...over };
  return { p, el: <CalendarSheet {...p} /> };
}

describe("CalendarSheet — 달력 창", () => {
  beforeEach(() => { document.body.innerHTML = ""; });

  it("닫혀 있으면 아무것도 없다", async () => {
    await render(sheet({ open: false }).el);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("일요일 시작 · 달 제목 · 31칸 · 칸 모양(채운 원/빨간 테/점)", async () => {
    await render(sheet().el);
    const dlg = document.querySelector('[role="dialog"]');
    expect(dlg.getAttribute("aria-label")).toBe("날짜 고르기");
    expect(dlg.textContent).toContain("2026년 12월");
    expect([...dlg.querySelector('[role="row"]').children].map((c) => c.textContent)).toEqual(["일", "월", "화", "수", "목", "금", "토"]);
    const cells = dlg.querySelectorAll("button[data-day]");
    expect(cells.length).toBe(31);
    expect(dlg.querySelector('[data-day="2026-12-01"]').dataset.state).toBe("ok");
    expect(dlg.querySelector('[data-day="2026-12-02"]').dataset.state).toBe("over");
    expect(dlg.querySelector('[data-day="2026-12-04"]').dataset.state).toBe("has");
    expect(dlg.querySelector('[data-day="2026-12-05"]').dataset.state).toBe("empty");
    expect(dlg.querySelectorAll('[data-day="2026-12-01"] [data-dot="on"]').length).toBe(3);
    expect(dlg.querySelector('[data-day="2026-12-03"] [data-mark="rest"]')).toBeTruthy();
    expect(dlg.querySelector('[data-day="2026-12-02"] [data-mark="health"]').textContent).toBe("🤕");
    expect(dlg.querySelector('[data-day="2026-12-04"]').getAttribute("aria-pressed")).toBe("true");
    // 범례: 이모지·3색 대신 모양으로
    expect(dlg.textContent).toContain("적정(적자)");
    expect(dlg.textContent).toContain("초과");
    expect(dlg.textContent).toContain("단·탄·지 90% 이상");
    expect(dlg.textContent).toContain("휴식일");
    expect(dlg.textContent).not.toContain("😴");
  });

  it("감사 F1: 오늘은 기록이 있고 목표를 넘겨도 채운 원(적정)도 빨간 테(초과)도 아니다 — 지난 날을 보는 중에 열어도", async () => {
    await render(sheet({ date: "2026-12-01" }).el); // 고른 날 = 12-01이라 오늘 칸은 '고른 날' 모양이 아니다
    const circle = (ds) => document.querySelector(`[data-day="${ds}"] > span`);
    const fill = circle("2026-12-03").style.background; // 적정한 날(고르지 않은 날)의 채운 원 색
    expect(fill).not.toBe("");
    expect(circle("2026-12-04").style.background).toBe("");   // 오늘: 칠하지 않음
    expect(circle("2026-12-04").style.boxShadow).toBe("");    // 오늘: 초과 테도 없음
    expect(circle("2026-12-04").style.outline).toMatch(/solid/); // 금색 테로 오늘만 표시
    expect(circle("2026-12-02").style.background).toBe("");   // 초과한 날은 테만
    expect(circle("2026-12-05").style.background).toBe("");   // 기록 없는 날
  });

  it("감사 #120 F2·U1: 빈 날은 판정 값이 있어도 칸 상태가 empty — 채운 원·빨간 테 없음", async () => {
    const fake = (ds) => ({ ...getDay(ds), ...(ds === "2026-12-08" ? { has: false, calOk: false } : ds === "2026-12-09" ? { has: false, calOk: true } : null) });
    await render(sheet({ getDay: fake }).el);
    for (const ds of ["2026-12-08", "2026-12-09"]) {
      const cell = document.querySelector(`[data-day="${ds}"]`);
      expect(cell.dataset.state, ds).toBe("empty");
      expect(cell.querySelector("span").style.background, ds).toBe("");
      expect(cell.querySelector("span").style.boxShadow, ds).toBe("");
    }
  });

  it("유지 모드면 범례가 적정(유지)", async () => {
    await render(sheet({ maintain: true }).el);
    expect(document.body.textContent).toContain("적정(유지)");
  });

  it("날짜를 누르면 그 날짜로 이동(onPick)", async () => {
    const { p, el } = sheet();
    await render(el);
    await act(async () => { byLabel("2일 초과 부상").click(); });
    expect(p.onPick).toHaveBeenCalledWith("2026-12-02");
  });

  it("달 넘기기 ◀ ▶", async () => {
    const { p, el } = sheet();
    await render(el);
    await act(async () => { byLabel("지난달").click(); });
    await act(async () => { byLabel("다음 달").click(); });
    expect(p.setCalMonth.mock.calls).toEqual([["2026-11"], ["2027-01"]]);
  });

  it("'오늘' 칩: 오늘·당월이면 숨김, 다른 날/다른 달이면 보이고 누르면 onToday", async () => {
    await render(sheet().el);
    expect([...document.querySelectorAll("button")].some((b) => b.textContent === "오늘")).toBe(false);
    document.body.innerHTML = "";
    const { p, el } = sheet({ date: "2026-12-01" });
    await render(el);
    const chip = [...document.querySelectorAll("button")].find((b) => b.textContent === "오늘");
    expect(chip).toBeTruthy();
    await act(async () => { chip.click(); });
    expect(p.onToday).toHaveBeenCalled();
    document.body.innerHTML = "";
    await render(sheet({ calMonth: "2026-11" }).el);
    expect([...document.querySelectorAll("button")].some((b) => b.textContent === "오늘")).toBe(true);
  });

  it("바깥(어두운 막)·Esc로 닫힌다", async () => {
    const { p, el } = sheet();
    await render(el);
    await act(async () => { document.querySelector('[data-testid="cal-backdrop"]').click(); });
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    expect(p.onClose).toHaveBeenCalledTimes(2);
  });

  it("누르는 칸은 44 이상(지난달·다음 달·날짜 칸 높이)", async () => {
    await render(sheet({ date: "2026-12-01" }).el);
    expect(byLabel("지난달").style.width).toBe("44px");
    expect(byLabel("다음 달").style.height).toBe("44px");
    expect(document.querySelector('[data-day="2026-12-01"]').style.minHeight).toBe("56px");
    const chip = [...document.querySelectorAll("button")].find((b) => b.textContent === "오늘");
    expect(chip.style.minHeight).toBe("44px");
  });
});

describe("AppHeader — 머리줄", () => {
  beforeEach(() => { document.body.innerHTML = ""; });
  const head = (over = {}) => {
    const p = { appName: "Body Plan", mode: "cut", targetFat: 15, userName: "Tester", date: "2026-12-04", todayStr: "2026-12-04", calOpen: false, onToggleCal: vi.fn(), landscape: false, ...over };
    return { p, el: <AppHeader {...p}><button type="button" aria-label="메뉴">m</button></AppHeader> };
  };

  it("상태 줄(앱 이름·모드·목표 체지방·이름)과 큰 날짜 제목, 메뉴 자리", async () => {
    const { div } = await render(head().el);
    expect(div.textContent).toContain("Body Plan · 감량 모드 · 체지방 15% · Tester");
    expect(div.textContent).toContain("오늘 · 12월 4일 금요일");
    expect(div.querySelector('button[aria-label="메뉴"]')).toBeTruthy();
  });

  it("다른 날이면 '오늘 ·' 없이 날짜만, 유지 모드 표시", async () => {
    const { div } = await render(head({ date: "2026-12-01", mode: "maintain" }).el);
    expect(div.textContent).toContain("12월 1일 화요일");
    expect(div.textContent).not.toContain("오늘 ·");
    expect(div.textContent).toContain("유지 모드");
  });

  it("제목을 누르면 달력 열기/닫기(onToggleCal), 열림 상태를 알린다", async () => {
    const { p, el } = head({ calOpen: true });
    const { div } = await render(el);
    const t = div.querySelector('button[aria-haspopup="dialog"]');
    expect(t.getAttribute("aria-expanded")).toBe("true");
    expect(t.style.minHeight).toBe("44px");
    await act(async () => { t.click(); });
    expect(p.onToggleCal).toHaveBeenCalled();
  });

  it("감사 #120 F4: 날짜 제목은 줄바꿈하지 않는다(가로 568 폭에서 '금요 / 일'로 꺾이던 것) · 가로에선 상태 줄이 먼저 줄어든다", async () => {
    const { div } = await render(head({ landscape: true }).el);
    const t = div.querySelector('button[aria-haspopup="dialog"]');
    expect(t.querySelector("span").style.whiteSpace).toBe("nowrap");
    expect(t.style.flexShrink).toBe("0");
  });

  it("가로모드에서도 같은 내용", async () => {
    const { div } = await render(head({ landscape: true }).el);
    expect(div.textContent).toContain("감량 모드");
    expect(div.textContent).toContain("12월 4일 금요일");
  });
});

describe("AppHeader — 좁은 폰에서 버튼 둘과 날짜가 함께 보이게", () => {
  const at = async (width, landscape = false) => {
    vi.stubGlobal("matchMedia", (q) => ({ matches: width <= Number(q.match(/max-width: (\d+)px/)[1]), addEventListener() {}, removeEventListener() {} }));
    const div = document.createElement("div");
    document.body.appendChild(div);
    await act(async () => { createRoot(div).render(<AppHeader appName="Body Plan" mode="cut" targetFat={15} userName="견본" date="2026-12-23" todayStr="2026-12-23" calOpen={false} landscape={landscape} onToggleCal={() => {}} />); });
    vi.unstubAllGlobals();
    return { title: div.querySelector("button").textContent, pad: div.firstChild.style.padding };
  };
  it("360 미만은 '요일'을 빼고, 375 미만은 여백만 줄이고, 그 위와 가로는 그대로", async () => {
    expect(await at(320)).toEqual({ title: "오늘 · 12월 23일 수", pad: "12px 4px 8px 20px" });
    expect(await at(360)).toEqual({ title: "오늘 · 12월 23일 수요일", pad: "12px 4px 8px 20px" });
    expect(await at(375)).toEqual({ title: "오늘 · 12월 23일 수요일", pad: "12px 12px 8px 20px" });
    expect((await at(320, true)).title).toBe("오늘 · 12월 23일 수요일");
  });
});
