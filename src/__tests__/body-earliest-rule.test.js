// @vitest-environment happy-dom
// "그날 가장 이른 측정" 규칙 (2026-12-07 사용자 결정, EARLIEST_RULE_FROM~ 날짜에 적용).
// 같은 날 아침·저녁 두 번 재면 아침(가장 이른) 측정이 그날 값으로 남는다.
// 세 곳이 같은 방향이어야 한다: ① 서버 검문소(planBodyImport) ② 앱 병합(mergeBodyDrafts·
// autoConfirmDrafts) ③ 기기 간 재전송 합치기(mergeForFlush). 시작일 이전 날짜는 예전
// 규칙(마지막 측정)이 그대로여야 한다 — 이미 저장된 기록을 바꾸지 않는다.
import { describe, it, expect, vi } from "vitest";

vi.mock("../firebase.js", () => ({ db: {} }));
vi.mock("firebase/firestore", () => ({
  doc: vi.fn(), getDoc: vi.fn(), setDoc: vi.fn(), deleteDoc: vi.fn(), collection: vi.fn(), getDocs: vi.fn(),
}));

import {
  planBodyImport,
  EARLIEST_RULE_FROM as SERVER_FROM,
  SAME_MEASUREMENT_MS as SERVER_SAME_MS,
} from "../../api/_lib/body-import-rules.js";
import {
  mergeBodyDrafts, autoConfirmDrafts, earliestRuleApplies,
  EARLIEST_RULE_FROM, SAME_MEASUREMENT_MS,
} from "../bodyDraft.js";
import { mergeForFlush } from "../store.js";
import { buildAnalysisPackage } from "../analysisExport.js";

const DAY = "2026-12-10";      // 새 규칙 적용 날
const OLD = "2026-12-07";      // 시작 전날 — 예전 규칙
const ts = (date, hm) => Date.parse(`${date}T${hm}+09:00`);
const AM = ts(DAY, "05:00:00");
const PM = ts(DAY, "19:00:00");
const OPTS = { cutoverDate: "2026-08-01", tzOffsetMin: 540, source: "cloud" };

// 인바디 클라우드처럼 한 페이로드에 여러 측정(아침·저녁)이 함께 오는 모양
const payload = (scans) => {
  const by = {};
  for (const s of scans) {
    for (const [name, qty] of Object.entries(s.v)) {
      (by[name] || (by[name] = [])).push({ date: `${s.date} ${s.at} +0900`, qty, source: "InBody H20N" });
    }
  }
  return { data: { metrics: Object.entries(by).map(([name, data]) => ({ name, units: "kg", data })) } };
};
const AM_V = { weight_body_mass: 73.4, body_fat_percentage: 18.5, skeletal_muscle_mass: 34.1, inbody_score: 84 };
const PM_V = { weight_body_mass: 74.6, body_fat_percentage: 19.4, skeletal_muscle_mass: 34.3, inbody_score: 82 };

describe("규칙 시작일 — 서버와 앱이 같은 값", () => {
  it("EARLIEST_RULE_FROM·SAME_MEASUREMENT_MS가 서버·앱에서 같다", () => {
    expect(SERVER_FROM).toBe(EARLIEST_RULE_FROM);
    expect(SERVER_SAME_MS).toBe(SAME_MEASUREMENT_MS);
    expect(earliestRuleApplies(EARLIEST_RULE_FROM)).toBe(true);
    expect(earliestRuleApplies(OLD)).toBe(false);
  });
});

describe("① 서버 검문소 — 한 페이로드에 아침·저녁이 같이 오면 아침만 후보", () => {
  it("05:00·19:00 → 05:00 값이 그날 후보 (예전엔 19:00)", () => {
    const p = planBodyImport(payload([{ date: DAY, at: "05:00:00", v: AM_V }, { date: DAY, at: "19:00:00", v: PM_V }]), OPTS);
    expect(p.entries).toHaveLength(1);
    expect(p.entries[0]).toMatchObject({ date: DAY, sampleTs: AM, weight: 73.4, fatPct: 18.5, muscle: 34.1, score: 84 });
    expect(p.entries[0].key).toBe(`${DAY}|${AM}|cloud`);
  });

  it("순서가 뒤바뀌어 와도 같은 결과(결정적)", () => {
    const p = planBodyImport(payload([{ date: DAY, at: "19:00:00", v: PM_V }, { date: DAY, at: "05:00:00", v: AM_V }]), OPTS);
    expect(p.entries[0]).toMatchObject({ sampleTs: AM, weight: 73.4 });
  });

  it("오후 측정만 있는 날은 그 값 그대로(날을 비우지 않는다)", () => {
    const p = planBodyImport(payload([{ date: DAY, at: "19:00:00", v: PM_V }]), OPTS);
    expect(p.entries[0]).toMatchObject({ sampleTs: PM, weight: 74.6 });
  });

  it("아침 측정에 없던 항목을 저녁 측정에서 끌어오지 않는다(섞지 않음)", () => {
    const p = planBodyImport(payload([
      { date: DAY, at: "05:00:00", v: { weight_body_mass: 73.4, body_fat_percentage: 18.5 } },
      { date: DAY, at: "19:00:00", v: PM_V },
    ]), OPTS);
    expect(p.entries[0]).toEqual({ key: `${DAY}|${AM}|cloud`, date: DAY, sampleTs: AM, weight: 73.4, fatPct: 18.5 });
  });

  // 감사 #126 F1 — 06:20 체중만(반쪽) → 06:23 온전한 측정이면 06:23이 그날 값
  it("F1: 가장 이른 측정이 반쪽(체중만)이면 뒤의 온전한 측정을 고른다", () => {
    const p = planBodyImport(payload([
      { date: DAY, at: "06:20:10", v: { weight_body_mass: 73.9 } },
      { date: DAY, at: "06:23:40", v: { weight_body_mass: 73.8, body_fat_percentage: 18.2, skeletal_muscle_mass: 35.1 } },
    ]), OPTS);
    expect(p.entries[0]).toEqual({ key: `${DAY}|${ts(DAY, "06:23:40")}|cloud`, date: DAY, sampleTs: ts(DAY, "06:23:40"), weight: 73.8, fatPct: 18.2, muscle: 35.1 });
  });

  it("F1: 온전한 측정이 하루에 없으면 가장 이른 반쪽 측정(날을 비우지 않음)", () => {
    const p = planBodyImport(payload([
      { date: DAY, at: "06:20:10", v: { weight_body_mass: 73.9 } },
      { date: DAY, at: "19:00:00", v: { weight_body_mass: 74.6 } },
    ]), OPTS);
    expect(p.entries[0]).toMatchObject({ sampleTs: ts(DAY, "06:20:10"), weight: 73.9 });
    expect(p.entries[0].fatPct).toBeUndefined();
  });

  it("F1: 온전한 측정이 둘이면 더 이른 쪽", () => {
    const p = planBodyImport(payload([
      { date: DAY, at: "06:20:10", v: { weight_body_mass: 73.9 } },
      { date: DAY, at: "06:23:40", v: { weight_body_mass: 73.8, body_fat_percentage: 18.2 } },
      { date: DAY, at: "19:00:00", v: { weight_body_mass: 74.6, body_fat_percentage: 19.4 } },
    ]), OPTS);
    expect(p.entries[0]).toMatchObject({ sampleTs: ts(DAY, "06:23:40"), weight: 73.8 });
  });

  it("시작일 이전 날짜는 예전 규칙(마지막 측정) 그대로", () => {
    const p = planBodyImport(payload([{ date: OLD, at: "05:00:00", v: AM_V }, { date: OLD, at: "19:00:00", v: PM_V }]), OPTS);
    expect(p.entries[0]).toMatchObject({ date: OLD, sampleTs: ts(OLD, "19:00:00"), weight: 74.6 });
  });
});

describe("② 앱 병합 — 초안·자동 확정", () => {
  const E = (sampleTs, v, src = "cloud") => ({ key: `${DAY}|${sampleTs}|${src}`, date: DAY, sampleTs, ...v });
  const CLOUD_AM = { weight: 73.4, fatPct: 18.5, lbm: 59.8, muscle: 34.1, score: 84 };
  const CLOUD_PM = { weight: 74.6, fatPct: 19.4, lbm: 60.1, muscle: 34.3, score: 82 };

  it("아침 초안이 있는데 저녁 측정이 오면 → 초안 그대로, 저녁은 ack만", () => {
    const drafts = { [DAY]: { weight: 73.4, fatPct: 18.5, lbm: 59.8, sampleTs: AM } };
    const r = mergeBodyDrafts(drafts, [], [E(PM, CLOUD_PM)], { todayStr: DAY });
    expect(r.drafts[DAY]).toEqual(drafts[DAY]);
    expect(r.ackKeys).toEqual([E(PM, CLOUD_PM).key]);
  });

  it("저녁 초안이 먼저 있었는데 아침 측정이 늦게 도착 → 아침으로 바뀐다(저녁 값은 섞지 않음)", () => {
    const drafts = { [DAY]: { ...CLOUD_PM, sampleTs: PM } };
    const r = mergeBodyDrafts(drafts, [], [E(AM, { weight: 73.4, fatPct: 18.5, lbm: 59.8 }, "hae")], { todayStr: DAY });
    expect(r.drafts[DAY]).toEqual({ weight: 73.4, fatPct: 18.5, lbm: 59.8, sampleTs: AM });
  });

  it("F1: 반쪽 초안(06:20 체중만)이 먼저 있었는데 06:23 온전한 측정이 오면 → 온전한 쪽으로", () => {
    const t1 = ts(DAY, "06:20:10"), t2 = ts(DAY, "06:23:40");
    const drafts = { [DAY]: { weight: 73.9, sampleTs: t1 } };
    const r = mergeBodyDrafts(drafts, [], [E(t2, { weight: 73.8, fatPct: 18.2, lbm: 61.9, muscle: 35.1 })], { todayStr: DAY });
    expect(r.drafts[DAY]).toEqual({ weight: 73.8, fatPct: 18.2, lbm: 61.9, muscle: 35.1, sampleTs: t2 });
  });

  it("F1: 온전한 초안이 있으면 더 이른 반쪽 측정은 덮지 않는다", () => {
    const t1 = ts(DAY, "06:20:10"), t2 = ts(DAY, "06:23:40");
    const drafts = { [DAY]: { weight: 73.8, fatPct: 18.2, sampleTs: t2 } };
    const r = mergeBodyDrafts(drafts, [], [E(t1, { weight: 73.9 })], { todayStr: DAY });
    expect(r.drafts[DAY]).toEqual(drafts[DAY]);
  });

  it("F1: 반쪽 자동 확정분(체지방 없음) 뒤에 온전한 측정이 오면 바뀐다, 온전한 자동 확정분 앞의 반쪽은 잠금", () => {
    const t1 = ts(DAY, "06:20:10"), t2 = ts(DAY, "06:23:40");
    const half = [{ date: DAY, weight: 73.9, muscle: 35.0, fatPct: 0, score: 0, auto: true, sampleTs: t1, source: "import" }];
    const full = { weight: 73.8, fatPct: 18.2, lbm: 61.9, muscle: 35.1, score: 82 };
    const m = mergeBodyDrafts({}, half, [E(t2, full)], { todayStr: DAY });
    expect(autoConfirmDrafts(m.drafts, half).bodyLog[0]).toMatchObject({ weight: 73.8, fatPct: 18.2, sampleTs: t2 });
    const fullRec = [{ date: DAY, ...full, auto: true, sampleTs: t2, source: "import" }];
    expect(mergeBodyDrafts({}, fullRec, [E(t1, { weight: 73.9, muscle: 35.0 })], { todayStr: DAY }).drafts[DAY]).toBeUndefined();
  });

  it("60초 경계: 59초 차이는 같은 측정(합침), 60초 차이는 다른 측정(이른 쪽 유지)", () => {
    const a = ts(DAY, "05:00:00");
    const same = mergeBodyDrafts({ [DAY]: { weight: 73.4, fatPct: 18.5, sampleTs: a } }, [], [E(a + 59000, { muscle: 34.1 })], { todayStr: DAY });
    expect(same.drafts[DAY]).toMatchObject({ muscle: 34.1, sampleTs: a });
    const diff = mergeBodyDrafts({ [DAY]: { weight: 73.4, fatPct: 18.5, sampleTs: a } }, [], [E(a + 60000, { weight: 74, fatPct: 19, muscle: 34.1 })], { todayStr: DAY });
    expect(diff.drafts[DAY]).toEqual({ weight: 73.4, fatPct: 18.5, sampleTs: a });
  });

  it("한 번의 pull에 아침·저녁이 함께 와도 아침이 남는다", () => {
    const r = mergeBodyDrafts({}, [], [E(AM, CLOUD_AM), E(PM, CLOUD_PM)], { todayStr: DAY });
    expect(r.drafts[DAY]).toMatchObject({ weight: 73.4, sampleTs: AM });
    expect(r.ackKeys).toHaveLength(2);
  });

  it("같은 측정을 HAE(초 00)·클라우드(초 있음)가 따로 나르면 합친다 — 골격근이 살아남는다", () => {
    const hae = E(ts(DAY, "05:12:00"), { weight: 73.4, fatPct: 18.5, lbm: 59.8 }, "hae");
    const cloud = E(ts(DAY, "05:12:34"), CLOUD_AM);
    for (const order of [[hae, cloud], [cloud, hae]]) {
      const r = mergeBodyDrafts({}, [], order, { todayStr: DAY });
      expect(r.drafts[DAY]).toMatchObject({ muscle: 34.1, score: 84, sampleTs: ts(DAY, "05:12:00") });
    }
  });

  it("아침 자동 확정분이 있으면 저녁 측정은 잠금(초안도 안 생김)", () => {
    const log = [{ date: DAY, ...CLOUD_AM, auto: true, sampleTs: AM, source: "import" }];
    const r = mergeBodyDrafts({}, log, [E(PM, CLOUD_PM)], { todayStr: DAY });
    expect(r.drafts[DAY]).toBeUndefined();
    expect(r.ackKeys).toEqual([E(PM, CLOUD_PM).key]);
  });

  it("저녁 자동 확정분 뒤에 아침 측정이 도착 → 아침으로 바뀐다", () => {
    const log = [{ date: DAY, weight: 74.6, muscle: 34.3, fatPct: 19.4, score: 82, lbm: 60.1, auto: true, sampleTs: PM, source: "import" }];
    const m = mergeBodyDrafts({}, log, [E(AM, CLOUD_AM)], { todayStr: DAY });
    expect(m.drafts[DAY]).toMatchObject({ weight: 73.4, sampleTs: AM });
    const ac = autoConfirmDrafts(m.drafts, log);
    expect(ac.confirmed).toEqual([DAY]);
    expect(ac.bodyLog).toHaveLength(1);
    expect(ac.bodyLog[0]).toMatchObject({ date: DAY, weight: 73.4, muscle: 34.1, sampleTs: AM, auto: true });
  });

  it("클라우드가 먼저 자동 확정한 같은 측정을 HAE가 몇십 초 '이른' 시각으로 나르면 → 잠금(유령 초안 없음)", () => {
    const log = [{ date: DAY, ...CLOUD_AM, auto: true, sampleTs: ts(DAY, "05:12:34"), source: "import" }];
    const hae = E(ts(DAY, "05:12:00"), { weight: 73.4, fatPct: 18.5, lbm: 59.8 }, "hae");
    const r = mergeBodyDrafts({}, log, [hae], { todayStr: DAY });
    expect(r.drafts[DAY]).toBeUndefined();
  });

  it("손으로 입력·수정한 값은 더 이른 측정이 와도 그대로(잠금 유지)", () => {
    const log = [{ date: DAY, weight: 75, muscle: 34, fatPct: 19, score: 80 }]; // auto 없음
    const r = mergeBodyDrafts({}, log, [E(AM, CLOUD_AM)], { todayStr: DAY });
    expect(r.drafts[DAY]).toBeUndefined();
    expect(autoConfirmDrafts({ [DAY]: { ...CLOUD_AM, sampleTs: AM } }, log).bodyLog[0].weight).toBe(75);
  });

  it("시작일 이전 날짜는 예전 규칙 — 저녁 측정이 아침 자동 확정분을 갱신", () => {
    const amOld = ts(OLD, "05:00:00");
    const pmOld = ts(OLD, "19:00:00");
    const log = [{ date: OLD, ...CLOUD_AM, auto: true, sampleTs: amOld, source: "import" }];
    const r = mergeBodyDrafts({}, log, [{ key: `${OLD}|${pmOld}|cloud`, date: OLD, sampleTs: pmOld, ...CLOUD_PM }], { todayStr: DAY });
    expect(r.drafts[OLD]).toMatchObject({ weight: 74.6, sampleTs: pmOld });
    expect(autoConfirmDrafts(r.drafts, log).bodyLog[0]).toMatchObject({ weight: 74.6, sampleTs: pmOld });
  });
});

describe("③ 기기 간 재전송 합치기(mergeForFlush)", () => {
  const auto = (date, w, sampleTs) => ({ date, weight: w, muscle: 34, fatPct: 18, score: 80, auto: true, sampleTs, source: "import" });

  it("둘 다 자동이면 더 이른 측정이 이긴다 (양방향)", () => {
    expect(mergeForFlush("bodylog", [auto(DAY, 74.6, PM)], [auto(DAY, 73.4, AM)])[0].weight).toBe(73.4);
    expect(mergeForFlush("bodylog", [auto(DAY, 73.4, AM)], [auto(DAY, 74.6, PM)])[0].weight).toBe(73.4);
  });

  it("초안도 더 이른 측정이 이긴다", () => {
    const m = mergeForFlush("body-drafts", { [DAY]: { weight: 74.6, sampleTs: PM } }, { [DAY]: { weight: 73.4, sampleTs: AM } });
    expect(m[DAY].weight).toBe(73.4);
    const m2 = mergeForFlush("body-drafts", { [DAY]: { weight: 73.4, sampleTs: AM } }, { [DAY]: { weight: 74.6, sampleTs: PM } });
    expect(m2[DAY].weight).toBe(73.4);
  });

  it("F1: 기기 간 합치기도 온전한 측정이 반쪽 측정을 이긴다", () => {
    const half = { date: DAY, weight: 73.9, muscle: 35, fatPct: 0, score: 0, auto: true, sampleTs: AM, source: "import" };
    expect(mergeForFlush("bodylog", [half], [auto(DAY, 74.6, PM)])[0].weight).toBe(74.6);
    expect(mergeForFlush("bodylog", [auto(DAY, 74.6, PM)], [half])[0].weight).toBe(74.6);
  });

  it("시작일 이전 날짜는 예전처럼 더 최신이 이긴다", () => {
    const a = ts(OLD, "05:00:00"), p = ts(OLD, "19:00:00");
    expect(mergeForFlush("bodylog", [auto(OLD, 73.4, a)], [auto(OLD, 74.6, p)])[0].weight).toBe(74.6);
  });
});

describe("공유 글 문구 — 새 규칙 날의 기록이 있을 때만 사실대로", () => {
  const targets = { k: 1570, p: 170, c: 119, f: 46 };
  const st = (bodyLog) => ({
    allDays: { [DAY]: { mode: "cut", meals: [{ n: "닭", k: 1570, p: 170, c: 119, f: 46, serving: 1 }], exercises: [] } },
    bodyLog, goals: {}, user: { height: 175, age: 42 },
    mode: "cut", targets, targetsByMode: { cut: targets, maintain: targets },
    appAdjust: 0, tdeeHistory: [], healthEvents: [],
  });
  const rec = (date, w, at) => ({ date, weight: w, muscle: 34.1, fatPct: 18.5, score: 84, auto: true, sampleTs: ts(date, at), source: "import" });

  it("기간에 새 규칙 날이 있으면 '가장 이른 측정' + 예전 구간 설명", () => {
    const text = buildAnalysisPackage(st([rec(OLD, 74.0, "19:00:00"), rec(DAY, 73.4, "05:00:00")]), { start: "2026-12-01", end: DAY }, DAY);
    expect(text).toContain(`체성분 측정 규칙(${EARLIEST_RULE_FROM}~)`);
    expect(text).toContain("가장 이른 측정(보통 아침)이 그 날 값");
    expect(text).toContain("2026-08-08~2026-12-07에는 같은 날 여러 번 재면 마지막 측정이 그 날 값");
    expect(text).toContain(`앱은 ${EARLIEST_RULE_FROM}부터 같은 날 여러 번 재면 가장 이른 측정을 그날 값으로 저장`);
  });

  it("기간이 시작일 전뿐이면 예전 문구 그대로", () => {
    const text = buildAnalysisPackage(st([rec("2026-11-20", 74.0, "05:00:00"), rec(OLD, 73.8, "19:00:00")]), { start: "2026-11-15", end: OLD }, OLD);
    expect(text).toContain("체성분 측정 규칙(2026-08-08~): 인바디 자동 수신 · **같은 날 여러 번 재면 마지막 측정이 그 날 값**");
    expect(text).not.toContain("가장 이른 측정");
  });
});
