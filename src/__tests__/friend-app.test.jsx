// @vitest-environment happy-dom
// 친구용 목표(4걸음 b) 화면 — 가입 칸·미리 보기, 깨진 표시 다시 묻기, 홈·통계·달력·AI 공유 글이 같은 목표를 내는지.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";

const h = vi.hoisted(() => ({ owner: false, stored: new Map(), stats: null, exportState: null }));
vi.mock("../firebase.js", () => ({ db: {}, auth: {} }));
vi.mock("../auth.js", () => ({
  watchAuth: (cb) => { cb({ uid: "uid-1", email: "tester@example.com", displayName: "" }); return () => {}; },
  signInWithGoogle: async () => {}, signOutUser: async () => {}, isOwnerEmail: () => h.owner, getIdToken: async () => null,
}));
vi.mock("../push.js", () => ({ pushConfigured: () => false, enablePush: async () => {}, disablePush: async () => {}, syncPushState: async () => {} }));
vi.mock("../store.js", () => ({
  default: {
    getLocalAll: () => Object.fromEntries(h.stored), getAllData: async () => Object.fromEntries(h.stored),
    get: async (k) => h.stored.get(k) ?? null, set: async (k, v) => { h.stored.set(k, v); return true; },
    delete: async () => true, flushPendingSync: async () => 0, list: async () => [], isLocalStale: () => false,
  },
  getCurrentUserId: () => "uid-1", setUserId: () => {}, logout: () => {},
  getMembership: async () => ({ joinedAt: "2026-12-01" }), joinWithInvite: async () => ({ ok: false }), getMigratedMark: async () => null,
  getSharedFoods: async () => [], addSharedFood: async () => null, getSharedExercises: async () => [], addSharedExercise: async () => null,
  listProgressPhotos: async () => [], saveProgressPhoto: async () => ({}), deleteProgressPhoto: async () => {},
}));
// 화면이 받는 값을 그대로 보려고 통계 탭과 AI 공유 창만 값을 적어 두는 껍데기로 바꾼다(진짜 통계 탭은 아래에서 그 값으로 그린다)
vi.mock("../components/StatsTab.jsx", async (orig) => ({ ...(await orig()), StatsTab: (p) => { h.stats = p; return null; } }));
vi.mock("../components/ClaudeExport.jsx", () => ({ ClaudeExport: ({ state }) => { h.exportState = state; return null; } }));

import App from "../App.jsx";
import { today, calcTargets, restTargets, makeDayTargets } from "../utils.js";
import { friendCalc } from "../friendTargets.js";
import { shiftDays } from "../adaptiveTDEE.js";
import { buildAnalysisPackage } from "../analysisExport.js";
import { bodyMetrics } from "../bodyMetrics.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const mount = async () => {
  document.body.innerHTML = "";
  const div = document.createElement("div");
  document.body.appendChild(div);
  const root = createRoot(div);
  await act(async () => { root.render(<App />); });
  await tick(); await tick();
  return { div, close: () => act(async () => root.unmount()) };
};
const btn = (el, t) => [...el.querySelectorAll("button")].find((b) => b.textContent === t || b.getAttribute("aria-label") === t);
const press = async (el, t) => { const b = btn(el, t); expect(b, `버튼 "${t}"`).toBeTruthy(); await act(async () => { b.click(); }); };
// 가입 화면 앞의 동의 화면(4걸음 d, consent-withdraw.test.jsx)을 지나온다
const mountSignup = async () => {
  const m = await mount();
  for (const c of m.div.querySelectorAll("input[type=checkbox]")) await act(async () => { c.click(); });
  await press(m.div, "동의하고 시작");
  return m;
};
const type = (el, id, v) => act(async () => {
  const i = el.querySelector("#setup-" + id);
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(i, v);
  i.dispatchEvent(new Event("input", { bubbles: true }));
});
const leave = (el, id) => act(async () => { el.querySelector("#setup-" + id).dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });

const FRIEND = { name: "예시", plan: "std", sex: "f", startWeight: 55, height: 160, age: 30, color: "#4a8fc9", createdAt: "2026-12-01T00:00:00.000Z", consent: { v: 1, at: "2026-12-01T00:00:00.000Z" } };
const LEGACY = { name: "옛사람", height: 178, age: 42, targetFat: 15, consent: { v: 1, at: "2026-12-01T00:00:00.000Z" } };
const eat = (k, over) => ({ mode: "cut", meals: [{ n: "밥", k, p: 80, c: 150, f: 40, serving: 1, hour: 12 }], exercises: [], ...over });

beforeEach(() => { h.owner = false; h.stored.clear(); h.stats = null; h.exportState = null; localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 11, 25, 12)); // 금요일 — 쓰는 날이 모두 이번 주·이번 달
});
afterEach(() => { vi.useRealTimers(); });

describe("가입 화면", () => {
  it("칸을 채우는 대로 목표가 보이고, 시작하면 표시와 함께 저장된다", async () => {
    const { div, close } = await mountSignup();
    expect(div.textContent).toContain("성별 · 키 · 나이 · 지금 체중 칸을 채우면 여기에 보여요");
    expect(div.textContent).toContain("건강 문제가 있으면 목표를 정하기 전에 전문가와 상의하세요");
    expect(div.textContent).not.toContain("목표 체지방");
    await press(div, "여성");
    await type(div, "height", "160"); await type(div, "age", "30");
    expect(div.textContent).toContain("지금 체중 칸을 채우면 여기에 보여요");
    await type(div, "startWeight", "55");
    expect(div.textContent).toContain("1,435 kcal");
    expect(div.textContent).toContain("단백질 88g");
    expect(div.textContent).toContain("지방 44g");
    await press(div, "남성"); // 성별만 바꾸면 166×1.4 = 232 늘어난다
    expect(div.textContent).toContain("1,667 kcal");
    await press(div, "여성");
    expect(btn(div, "시작하기").disabled).toBe(true); // 이름이 비었다
    await type(div, "name", " 예시 ");
    expect(btn(div, "시작하기").disabled).toBe(false);
    await press(div, "시작하기"); await tick();
    expect(h.stored.get("profile")).toMatchObject({ name: "예시", plan: "std", sex: "f", height: 160, age: 30, startWeight: 55 });
    expect(h.stored.get("profile")).not.toHaveProperty("targetFat");
    expect(div.textContent).toContain("목표 1,435 kcal");
    await close();
  });

  it("범위 밖 값은 시작을 막고 까닭을 한 줄로 알린다. 빨간 테는 칸을 떠난 뒤에만", async () => {
    const { div, close } = await mountSignup();
    await type(div, "name", "예시"); await press(div, "남성");
    await type(div, "height", "178"); await type(div, "age", "17"); await type(div, "startWeight", "80");
    expect(btn(div, "시작하기").disabled).toBe(true);
    expect(div.querySelector("#setup-problem").textContent).toContain("19세부터");
    expect(div.textContent).not.toMatch(/\d kcal/);
    expect(div.querySelector("#setup-age").getAttribute("aria-invalid")).toBe(null);
    await leave(div, "age");
    expect(div.querySelector("#setup-age").getAttribute("aria-invalid")).toBe("true");
    await type(div, "age", "40");
    expect(div.querySelector("#setup-problem").textContent).toBe("");
    expect(div.textContent).toContain("2,105 kcal");
    await type(div, "startWeight", "300");
    expect(div.querySelector("#setup-problem").textContent).toContain("30~250kg");
    expect(btn(div, "시작하기").disabled).toBe(true);
    await close();
  });

  it("안전선에 걸린 사람에게는 300을 뺐다고 말하지 않는다", async () => {
    const { div, close } = await mountSignup();
    await press(div, "여성");
    await type(div, "height", "130"); await type(div, "age", "80"); await type(div, "startWeight", "35");
    expect(div.textContent).toContain("602 kcal");
    expect(div.textContent).toContain("기초대사량보다 적게 먹지 않도록");
    expect(div.textContent).not.toContain("300kcal를 뺀");
    await close();
  });

  it("운영자는 지금 화면 그대로이고 표시를 저장하지 않는다", async () => {
    h.owner = true;
    const { div, close } = await mount();
    expect(div.textContent).toContain("목표 체지방률 (%)");
    expect(div.textContent).not.toContain("성별");
    expect(div.textContent).not.toContain("하루 목표");
    await close();
  });

  it("가입 직후 안내는 한 번 — 닫으면 다시 켜도 안 뜬다", async () => {
    let m = await mountSignup();
    await type(m.div, "name", "예시"); await press(m.div, "여성");
    await type(m.div, "height", "160"); await type(m.div, "age", "30"); await type(m.div, "startWeight", "55");
    await press(m.div, "시작하기"); await tick();
    const note = "아이폰은 공유 → 홈 화면에 추가를 해야 알림이 옵니다. 운동은 손으로 적어 주세요.";
    expect(m.div.textContent).toContain(note);
    await m.close();
    m = await mount(); // 안 닫고 껐다 켜면 아직 보인다
    expect(m.div.textContent).toContain(note);
    await press(m.div, "안내 닫기");
    expect(m.div.textContent).not.toContain(note);
    await m.close();
    m = await mount();
    expect(m.div.textContent).not.toContain(note);
    await m.close();
  });
});

describe("깨진 표시", () => {
  it("지금 계산으로 떨어지지 않고 다시 묻는다. 멀쩡한 칸은 채워 두고, 나머지 프로필은 지킨다", async () => {
    h.stored.set("profile", { ...FRIEND, sex: "??", startWeight: "많이" });
    const { div, close } = await mount();
    expect(div.textContent).toContain("저장된 값을 읽지 못한 칸이 있어요");
    expect(div.querySelector("#setup-height").value).toBe("160");
    expect(div.querySelector("#setup-startWeight").value).toBe("");
    expect(btn(div, "시작하기").disabled).toBe(true);
    await press(div, "여성"); await type(div, "startWeight", "56"); await press(div, "시작하기"); await tick();
    expect(h.stored.get("profile")).toEqual({ ...FRIEND, startWeight: 56 });
    expect(div.textContent).not.toContain("아이폰은 공유"); // 처음 가입이 아니다
    await close();
  });
  it("운영자는 깨진 표시가 있어도 바로 들어간다", async () => {
    h.owner = true;
    h.stored.set("profile", { ...LEGACY, plan: "abc" });
    const { div, close } = await mount();
    expect(div.textContent).toContain("감량 모드");
    await close();
  });
});

// 홈 → 달력 → 통계 → 설정 → AI 공유 창을 열어 화면이 쓰는 목표를 모은다
async function collect(profile) {
  const T = today(), over = shiftDays(T, -1), okDay = shiftDays(T, -2), restDay = shiftDays(T, -3);
  h.stored.set("profile", profile);
  const k = h.goal;
  h.stored.set("day:" + over, eat(k + 1)); h.stored.set("day:" + okDay, eat(k)); h.stored.set("day:" + restDay, eat(h.rest, { dayType: "rest" }));
  const { div, close } = await mount();
  const home = div.textContent;
  await act(async () => { div.querySelector('[aria-haspopup="dialog"][aria-expanded]').click(); });
  const cell = (ds) => document.querySelector(`[data-day="${ds}"]`).dataset.state;
  const cal = { over: cell(over), ok: cell(okDay), rest: cell(restDay) };
  await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
  await act(async () => { [...div.querySelectorAll("button")].find((b) => /통계/.test(b.textContent + b.getAttribute("aria-label"))).click(); });
  await press(div, "메뉴"); await press(div, "설정 / 데이터"); await press(document.body, "목표");
  const settings = document.body.textContent;
  await press(document.body, "데이터");
  await close();
  return { home, cal, settings, stats: h.stats, state: h.exportState, days: { over, okDay, restDay } };
}

describe("모든 화면이 같은 목표를 낸다", () => {
  it("친구(체성분 기록 없음): 홈·달력·통계·설정·AI 공유 글이 1,435", async () => {
    h.goal = 1435; h.rest = 1436; // 쉬는 날도 1 넘으면 초과(고정 1,675라면 적정으로 나온다)
    const r = await collect(FRIEND);
    expect(r.home).toContain("목표 1,435 kcal");
    expect(r.home).not.toContain("체지방 "); // 정하지 않은 목표 체지방 15%를 지어내지 않는다
    expect(r.cal).toEqual({ over: "over", ok: "ok", rest: "over" });
    expect(r.stats.appTargets).toEqual({ k: 1435, p: 88, f: 44, c: 172, weight: 55 });
    for (const m of ["cut", "rest"]) for (const ds of Object.values(r.days)) expect(r.stats.dayTargets(m, ds)).toEqual(r.stats.appTargets);
    expect(r.stats.targetsByMode.maintain.k).toBe(1735);
    expect(r.settings).toContain("하루 소모보다 300kcal 적게");
    expect(r.settings).toContain("단백질 1.6g/kg · 지방 0.8g/kg");
    expect(r.settings).toContain("BMR×1.4");
    expect(r.settings).not.toMatch(/1\.05|−175|2\.2g|0\.37/);

    const { StatsTab } = await vi.importActual("../components/StatsTab.jsx");
    // 통계 탭: 앱이 준 값으로 그린 것 = 예비 계산(값을 못 받았을 때)으로 그린 것
    const drawn = renderToStaticMarkup(<StatsTab {...r.stats} />);
    const spare = renderToStaticMarkup(<StatsTab {...r.stats} appTargets={undefined} targetsByMode={undefined} dayTargets={undefined} />);
    expect(spare).toBe(drawn);
    expect(drawn).not.toContain("1,675");
    expect(drawn).toMatch(/섭취 목표 달성 \(그날 기준\)(?:<[^>]*>)*[^<]*(?:<[^>]*>)*1\/3/); // 세 날 가운데 하루만 적정

    const T = today();
    expect(r.state, "AI 공유 창에 넘긴 값").toBeTruthy();
    for (const s of [r.state, { ...r.state, dayTargets: undefined }]) {
      const text = buildAnalysisPackage(s, { start: shiftDays(T, -10), end: T }, T);
      expect(text).toContain("목표 1,435kcal · P88 C172 F44");
      expect(text).toMatch(new RegExp(`${r.days.over.slice(5)} .*1435 {2}✗\\(\\+1\\)`));
      expect(text).toMatch(new RegExp(`${r.days.okDay.slice(5)} .*1435 {2}✓`));
      expect(text).toMatch(new RegExp(`${r.days.restDay.slice(5)} .*1435 {2}✗\\(\\+1\\) 😴`));
      expect(text).not.toMatch(/1,?675|75kg/);
    }
  });

  it("친구: 지난달에만 여러 번 쟀어도 홈과 통계의 목표가 같다", async () => {
    const last = shiftDays(today().slice(0, 8) + "01", -1);
    h.stored.set("bodylog", [{ date: shiftDays(last, -5), weight: 58, muscle: 20, fatPct: 28 }, { date: last, weight: 56, muscle: 20, fatPct: 28 }]);
    h.goal = 1477; h.rest = 1477; // 두 번 평균 57kg
    const r = await collect(FRIEND);
    expect(r.stats.appTargets.weight).toBe(57);
    expect(r.stats.appTargets).toEqual(r.stats.dayTargets("cut", today()));
    expect(r.home).toContain(`목표 ${r.stats.appTargets.k.toLocaleString()} kcal`);
  });

  it.each([["표시 없는 프로필", false, LEGACY], ["운영자", true, LEGACY], ["운영자 + 표시", true, { ...LEGACY, plan: "std", sex: "f", startWeight: 50 }]])("%s: 지금 계산 그대로", async (_n, owner, profile) => {
    h.owner = owner;
    h.stored.set("bodylog", [{ date: today().slice(0, 8) + "01", weight: 73.4, muscle: 34, fatPct: 18 }]);
    const cut = calcTargets(73.4, 178, 42, "cut");
    h.goal = cut.k; h.rest = 1675;
    const r = await collect(profile);
    expect(r.home).toContain(`목표 ${cut.k.toLocaleString()} kcal`);
    expect(r.home).toContain("목표 체지방 15%");
    expect(r.stats.targetsByMode).toEqual({ cut, maintain: calcTargets(73.4, 178, 42, "maintain"), rest: restTargets(73.4) });
    expect(r.cal).toEqual({ over: "over", ok: "ok", rest: "ok" });
    expect(r.stats.dayTargets("rest", r.days.restDay)).toEqual(restTargets(73.4));
    expect(r.settings).toContain("기초적자 −175 · 운동 50% 반영");
    expect(r.settings).toContain("단백질 2.2g/kg · 지방 0.6g/kg");
    expect(r.settings).toContain("BMR×1.05");
  });
});

describe("체성분 탭의 기초대사", () => {
  it("친구는 성별을 넣은 값, 옛 프로필은 bodyMetrics 그대로", async () => {
    const { BodyTab } = await import("../components/BodyTab.jsx");
    const bodyLog = [{ date: "2026-12-10", weight: 55, muscle: 20, fatPct: 28 }];
    const draw = (user) => renderToStaticMarkup(<BodyTab bodyLog={bodyLog} addBody={() => {}} date="2026-12-10" onEditBody={() => {}} onDeleteBody={() => {}} user={user} goals={{}} onSaveGoals={() => {}} allDays={{}} />);
    const old = bodyMetrics(bodyLog[0], null, { height: 160, age: 30 }).bmr;
    expect(old).toBe(1405);
    expect(draw(FRIEND)).toContain("1,239");
    expect(draw({ height: 160, age: 30 })).toContain("1,405");
  });
});

describe("백업 복원 — 친구가 표시 없는 백업을 넣어도 목표 계산이 바뀌지 않는다", () => {
  it("이름은 백업대로, 계산에 쓰는 값은 지금 것", async () => {
    h.stored.set("profile", FRIEND);
    const { buildBackup } = await import("../backup.js");
    const file = { text: async () => JSON.stringify(buildBackup({ allDays: {}, bodyLog: [], goals: {}, profile: LEGACY }, "2026-12-20T00:00:00.000Z")) };
    vi.stubGlobal("confirm", () => true); vi.stubGlobal("alert", () => {});
    URL.createObjectURL = () => "blob:x"; URL.revokeObjectURL = () => {};
    const { div, close } = await mount();
    await press(div, "메뉴"); await press(div, "설정 / 데이터"); await press(document.body, "데이터");
    const input = document.querySelector('input[accept*="json"]');
    Object.defineProperty(input, "files", { value: [file] });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await tick(); await tick();
    expect(h.stored.get("profile")).toMatchObject({ name: "옛사람", plan: "std", sex: "f", startWeight: 55, height: 160, age: 30 });
    expect(div.textContent).toContain("목표 1,435 kcal");
    await close();
    vi.unstubAllGlobals();
  });
});

describe("통계 탭의 예비 계산", () => {
  it("앱의 목표를 못 받아도 친구는 날짜마다 그 달 체중으로 같은 값을 낸다", async () => {
    const { StatsTab } = await vi.importActual("../components/StatsTab.jsx");
    const bodyLog = [{ date: "2026-11-28", weight: 65, muscle: 20, fatPct: 30, score: 70 }, { date: "2026-12-20", weight: 50, muscle: 20, fatPct: 28, score: 72 }];
    const allDays = { "2026-11-29": eat(1500), "2026-11-30": eat(1500, { dayType: "rest" }), "2026-12-19": eat(1500) };
    const dayTargets = makeDayTargets({ bodyLog, fallbackWeight: 55, calc: friendCalc(FRIEND) });
    const p = { bodyLog, allDays, goals: {}, onSaveGoals: () => {}, user: FRIEND, mode: "cut" };
    const spare = renderToStaticMarkup(<StatsTab {...p} />);
    expect(spare).toBe(renderToStaticMarkup(<StatsTab {...p} appTargets={dayTargets("cut", today())} dayTargets={dayTargets} />));
  });
});

describe("적응형 보정 카드", () => {
  it("친구는 기초대사량 × 1.4 에서 얼마나 벗어났는지로 제안한다", async () => {
    const T = today();
    h.stored.set("profile", FRIEND);
    h.stored.set("goals", { mode: "cut", adaptiveOn: true });
    const log = [];
    for (let i = 28; i >= 1; i--) { h.stored.set("day:" + shiftDays(T, -i), eat(1885)); log.push({ date: shiftDays(T, -i), weight: 55, muscle: 20, fatPct: 28 }); }
    h.stored.set("bodylog", log);
    const { div, close } = await mount();
    await press(div, "메뉴"); await press(div, "설정 / 데이터"); await press(document.body, "목표");
    expect(document.body.textContent).toContain("공식 추정 1,735");
    expect(document.body.textContent).toContain("1,435 → 1,585"); // 하루 1,885 먹고 체중이 그대로 = 150 더 쓴다
    await close();
  });
});
