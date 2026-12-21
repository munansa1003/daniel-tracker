import { describe, it, expect } from "vitest";
import { buildAnalysisPackage, resolvePeriod, packageMeta, sharePrivacyNotice, PERIODS, exCategory, END_MARKER } from "../analysisExport.js";
import { buildShareState, SHARE_TODAY } from "./fixtures/synthShare422.js";

const TODAY = "2026-07-18";
const targetsByMode = {
  cut: { k: 1570, p: 170, c: 119, f: 46 },
  maintain: { k: 2000, p: 170, c: 160, f: 60 },
};

function state() {
  const allDays = {
    "2026-07-15": { mode: "cut", meals: [{ n: "닭", k: 1570, p: 170, c: 119, f: 46, serving: 1 }], exercises: [{ n: "조깅", kcal: 300, duration: 30 }] },
    "2026-07-16": { mode: "cut", meals: [{ n: "치킨", k: 2500, p: 100, c: 200, f: 90, serving: 1 }], exercises: [] },
    "2026-07-17": { mode: "maintain", meals: [{ n: "밥", k: 2000, p: 170, c: 160, f: 60, serving: 1 }], exercises: [] },
    [TODAY]: { mode: "cut", meals: [{ n: "아침", k: 500, p: 40, c: 40, f: 15, serving: 1 }], exercises: [] },
    "2026-04-01": { mode: "cut", meals: [{ n: "옛날", k: 1500, p: 160, c: 110, f: 44, serving: 1 }], exercises: [] },
  };
  const bodyLog = [
    { date: "2026-07-10", weight: 78.0, muscle: 39.1, fatPct: 22.0, score: 86 },
    { date: "2026-07-17", weight: 77.5, muscle: 39.2, fatPct: 21.5, score: 88 },
  ];
  return {
    allDays, bodyLog,
    goals: {}, user: { height: 175, age: 42 },
    mode: "cut", targets: targetsByMode.cut, targetsByMode,
    // 실제 앱과 동일한 정합: appAdjust = adjustForDate(tdeeHistory, today)
    appAdjust: -55, tdeeHistory: [{ from: "2026-06-01", adjust: -55 }],
    healthEvents: [{ id: 1, type: "illness", label: "장염", start: "2026-07-16", end: "2026-07-16", exclude: true }],
  };
}

describe("resolvePeriod", () => {
  it("3개월 기본 91일, 격주 14일 (양끝 포함)", () => {
    const r = resolvePeriod("3m", TODAY, {});
    expect(r.end).toBe(TODAY);
    expect(r.start).toBe("2026-04-19"); // 91일간
    expect(resolvePeriod("2w", TODAY, {}).start).toBe("2026-07-05");
  });
  it("전체 = 첫 기록일부터, 직접 = 지정값(역순 자동 교정)", () => {
    expect(resolvePeriod("all", TODAY, state().allDays).start).toBe("2026-04-01");
    const r = resolvePeriod("custom", TODAY, {}, { start: "2026-07-10", end: "2026-07-01" });
    expect(r.start).toBe("2026-07-01");
    expect(r.end).toBe("2026-07-10");
  });
  it("기간 키 5종 존재(3m 기본 노출용)", () => {
    expect(PERIODS.map((p) => p.key)).toEqual(["2w", "1m", "3m", "all", "custom"]);
  });
});

describe("buildAnalysisPackage", () => {
  const range = { start: "2026-07-14", end: TODAY };
  const pkg = buildAnalysisPackage(state(), range, TODAY);

  it("지시문·프로필·규칙·보정 포함", () => {
    expect(pkg).toContain("# Body Plan 분석 요청 (2026-07-14 ~ 2026-07-18");
    expect(pkg).toContain("영양·운동 코치");
    expect(pkg).toContain("키 175cm · 나이 42");
    expect(pkg).toContain("감량(cut) · 목표 1,570kcal · P170 C119 F46");
    expect(pkg).toContain("-55kcal 적용 중");
    expect(pkg).toContain("운동 소모의 50%");
  });

  it("컨디션 이력 + 계산 제외 주석 + 일별 태그", () => {
    expect(pkg).toContain("## 컨디션 이력");
    expect(pkg).toContain("2026-07-16 ~ 2026-07-16 장염");
    expect(pkg).toContain("계산 제외 처리됨");
    expect(pkg).toContain("[장염]"); // 해당 일자 라인 태그
  });

  it("일별 판정 — 유효목표 병기 + ✓/✗ + 오늘은 진행중(판정 없음)", () => {
    // cut: tK=1570, ex 300 × 0.5 → 유효목표 1720. 판정 기준값이 라인에 그대로 보임(클로드 검증 가능)
    expect(pkg).toMatch(/07-15\s+1570\s+170\s+119\s+46\s+-300\s+1720\s+✓/);
    expect(pkg).toMatch(/07-16\s+2500\s+100\s+200\s+90\s+0\s+1570\s+✗/);   // 초과
    expect(pkg).toMatch(/07-17\s+2000\s+170\s+160\s+60\s+0\s+2000\s+✓/);   // 그날 maintain 스탬프 기준
    expect(pkg).toContain("(오늘, 진행중)");
    expect(pkg).not.toMatch(/07-18.*[✓✗]/); // 오늘은 판정 안 함
    expect(pkg).toContain("유효목표 = 그날 목표kcal + 운동반영분"); // 범례
  });

  it("체성분 — 골격근·체지방률·체지방량·점수까지 (기간 내 1건)", () => {
    expect(pkg).toContain("## 체성분 기록 (1건)");
    expect(pkg).toContain("07-17 77.5kg · 골격근 39.2kg · 체지방 21.5% = 16.7kg · 점수 88");
    expect(pkg).not.toContain("기간 변화:"); // 1건이면 변화량 없음
  });

  it("기간 내 2건 이상이면 체지방량·골격근 기간 변화 요약", () => {
    const wide = buildAnalysisPackage(state(), { start: "2026-07-09", end: TODAY }, TODAY);
    expect(wide).toContain("## 체성분 기록 (2건)");
    expect(wide).toContain("(기간 -0.5kg)"); // 프로필 줄: 78.0 → 77.5
    expect(wide).toContain("기간 변화: 체지방량 17.2→16.7kg (-0.5) · 골격근 39.1→39.2kg (+0.1)");
  });

  it("기간 밖 데이터는 미포함", () => {
    expect(pkg).not.toContain("04-01");
    expect(pkg).not.toContain("옛날");
  });
});

describe("packageMeta", () => {
  it("기록·체중·컨디션 건수와 KB", () => {
    const s = state();
    const range = { start: "2026-07-14", end: TODAY };
    const pkg = buildAnalysisPackage(s, range, TODAY);
    const m = packageMeta(pkg, s, range);
    expect(m.days).toBe(4);
    expect(m.weighs).toBe(1); // 07-17만 (07-10은 기간 밖)
    expect(m.conds).toBe(1);
    expect(m.kb).toBeGreaterThan(0);
  });
});

describe("2단계화 — 코치 요약본(기본) vs 정밀 상세본", () => {
  const range = { start: "2026-07-14", end: "2026-07-18" };
  const summary = buildAnalysisPackage(state(), range, "2026-07-18");
  const detail = buildAnalysisPackage(state(), range, "2026-07-18", { detail: true });

  it("요약본(기본)엔 끼니별 상세 없음 — 문서 비대화 방지", () => {
    expect(summary).not.toContain("식단: ");
    expect(summary).not.toContain("운동: 00시");
  });
  it("상세본엔 끼니별 식단·운동 세션 포함", () => {
    expect(detail).toContain("식단: 00시 닭 1570");
    expect(detail).toContain("운동: 00시 조깅 30분 300");
    expect(detail).toContain("치킨 2500"); // 07-16 상세
  });
  it("빈도 집계는 양쪽 모두 포함", () => {
    for (const pkg of [summary, detail]) {
      expect(pkg).toContain("## 자주 먹은 음식 TOP");
      expect(pkg).toContain("## 운동 종목별 집계");
      expect(pkg).toContain("- 조깅: 1회 · 총 30분 · 300kcal");
    }
  });
});

describe("P0~P1 신규 섹션", () => {
  const range = { start: "2026-07-14", end: "2026-07-18" };
  const pkg = buildAnalysisPackage(state(), range, "2026-07-18");

  it("설정 변경 이력 — 적응형 보정 전후값 + 모드 전환(운동반영률 연동)", () => {
    expect(pkg).toContain("## 설정 변경 이력");
    expect(pkg).toContain("- 2026-06-01 적응형 보정 0→-55kcal");
    expect(pkg).toContain("- 2026-07-17 모드 감량→유지 (운동반영 50%→100%)");
    expect(pkg).toContain("- 2026-07-18 모드 유지→감량 (운동반영 100%→50%)");
    expect(pkg).toContain("변경 이력으로 저장되지 않음"); // 목표 kcal 절대값 한계 명시
  });

  it("초과폭 — ✗에 기준 대비 +N 표기 (isCalOk와 동일 산식)", () => {
    expect(pkg).toContain("✗(+930)"); // 2500 - 1570
    expect(pkg).toContain("✗(+N) = 초과폭"); // 범례
  });

  it("운동 구성 (주간) — 유형 % + 주간 총kcal + 운동일·휴식일 (조깅=유산소)", () => {
    expect(pkg).toContain("## 운동 구성 (주간)");
    // 열 6종: 유산소·근력·상체·하체·코어·기타 (근력은 2026-08 감사 R-05에서 추가 —
    // 워치 자동 수신 근력이 '기타'로 떨어져 상·하체 0%가 거짓으로 읽히던 것을 분리)
    expect(pkg).toContain("유산소  근력  상체  하체  코어  기타(%)");
    expect(pkg).toMatch(/07\/13주\s+100\s+0\s+0\s+0\s+0\s+0\s+\| 총\s+300kcal \| 운동 1일 · 휴식 4일/);
    expect(pkg).toContain("주간 총kcal"); // 헤더에도 병기
    // 근력이 없는 기간에는 각주를 붙이지 않는다(과거 출력 보존)
    expect(pkg).not.toContain("부위 정보가 없어");
  });

  it("월별 집계에 평균C·평균F 열 (2개월 이상일 때)", () => {
    const s = state();
    s.allDays["2026-06-20"] = { mode: "cut", meals: [{ n: "유월", k: 1500, p: 150, c: 100, f: 40, serving: 1 }], exercises: [] };
    const wide = buildAnalysisPackage(s, { start: "2026-06-15", end: "2026-07-18" }, "2026-07-18");
    expect(wide).toContain("평균C");
    expect(wide).toContain("평균F");
    expect(wide).toMatch(/2026-06\s+1500\s+150\s+100\s+40/); // 6월 한 건 = 그대로 평균
  });

  it("기록 공백 — 3일 이상 무기록 구간 명시 (오늘 제외)", () => {
    const s = state();
    // 07-01~07-13 공백(13일), 07-14는 기록 없음이지만 기간 시작 이후 첫 기록 07-15 전까지 공백
    const wide = buildAnalysisPackage(s, { start: "2026-07-01", end: "2026-07-18" }, "2026-07-18");
    expect(wide).toContain("기록 공백: 07-01~07-14 (14일)");
  });

  it("운동 유형 분류기 — 대표 종목 스팟체크", () => {
    expect(exCategory("러닝 5분")).toBe("유산소");
    expect(exCategory("계단 오르기")).toBe("유산소");
    expect(exCategory("행잉 레그 레이즈")).toBe("코어"); // 코어가 하체(레그)보다 우선
    expect(exCategory("루마니안 데드리프트")).toBe("하체");
    expect(exCategory("벤치프레스(중강도)")).toBe("상체");
    expect(exCategory("투암 덤벨 로우")).toBe("상체");
    expect(exCategory("농사일")).toBe("기타");
    expect(exCategory("품롤러")).toBe("기타");
  });
});

describe("반복 입력 플래그 (≈)", () => {
  it("직전 기록일과 총량이 같으면 ≈, 첫날·다른 값은 없음", () => {
    const same = { mode: "cut", meals: [{ n: "도시락", k: 750, p: 60, c: 80, f: 20, serving: 1 }], exercises: [] };
    const s = { ...state(), allDays: { "2026-07-14": same, "2026-07-15": { ...same }, "2026-07-16": { ...same }, "2026-07-17": { mode: "cut", meals: [{ n: "다른것", k: 900, p: 70, c: 90, f: 25, serving: 1 }], exercises: [] } } };
    const pkg = buildAnalysisPackage(s, { start: "2026-07-14", end: "2026-07-17" }, "2026-07-20");
    expect(pkg).not.toMatch(/07-14.*≈/); // 첫날은 비교 대상 없음
    expect(pkg).toMatch(/07-15.*✓? ?≈|07-15.*≈/);
    expect(pkg).toMatch(/07-16.*≈/);
    expect(pkg).not.toMatch(/07-17.*≈/); // 값이 달라짐
    expect(pkg).toContain("일괄 입력 가능성"); // 범례
  });
});

describe("내결함성 — 오염 데이터에도 절대 빈 문서를 반환하지 않음", () => {
  it("정상 데이터엔 실패 마커가 없고 생성정보 footer가 붙음", () => {
    const pkg = buildAnalysisPackage(state(), { start: "2026-07-14", end: TODAY }, TODAY);
    expect(pkg).not.toContain("[생성 실패");
    expect(pkg).toContain("(생성정보: 내보내기 v2.2");
    expect(pkg).toContain("코치 요약본");
  });

  it("meals가 배열이 아닌 날(오염) → 그 날짜만 실패 마커, 다른 날·다른 섹션은 생존", () => {
    const s = state();
    s.allDays["2026-07-16"] = { mode: "cut", meals: {}, exercises: [{ n: "조깅", kcal: 100, duration: 10 }] }; // 오염
    const pkg = buildAnalysisPackage(s, { start: "2026-07-14", end: TODAY }, TODAY);
    expect(pkg.length).toBeGreaterThan(500);          // 빈 문서 아님
    expect(pkg).toContain("07-16  [생성 실패:");       // 오염된 날짜만 마커
    expect(pkg).toMatch(/07-15\s+1570.*✓/);           // 이전 날짜 정상
    expect(pkg).toMatch(/07-17\s+2000.*✓/);           // 이후 날짜도 계속 생성 (뒤가 안 막힘)
    expect(pkg).toContain("## 체성분 기록");           // 뒤 섹션 생존
    expect(pkg).toContain("(생성정보:");
  });

  it("healthEvents/bodyLog의 null 필드(오염) → throw 없이 필터로 걸러짐", () => {
    const s = state();
    s.healthEvents = [{ id: 9, type: "illness", start: null, end: null }, ...s.healthEvents];
    s.bodyLog = [{ date: null, weight: 70 }, ...s.bodyLog];
    const pkg = buildAnalysisPackage(s, { start: "2026-07-14", end: TODAY }, TODAY);
    expect(pkg).not.toContain("[생성 실패");
    expect(pkg).toContain("장염"); // 정상 이벤트는 유지
  });

  it("state 자체가 비정상이어도 빈 문자열은 반환하지 않음 (최후 방어)", () => {
    const pkg = buildAnalysisPackage(null, { start: "2026-07-14", end: TODAY }, TODAY);
    expect(typeof pkg).toBe("string");
    expect(pkg.length).toBeGreaterThan(50);
    expect(pkg).toContain("(생성정보:");
  });
});

/* 공유 링크 경고 — 감사 R-22.
   링크는 로그인 없이 열리는 URL이고, 패키지에는 사용자가 직접 쓴 컨디션 메모가 그대로 실린다.
   기존 안내("공유 시점 스냅샷이 저장됩니다")에는 그 사실이 빠져 있었다. */
describe("sharePrivacyNotice — 무엇이 누구에게 보이는지", () => {
  it("자유 서술이 있으면 건수와 함께 경고한다", () => {
    const msg = sharePrivacyNotice({ condNotes: 3 });
    expect(msg).toContain("로그인 없이");
    expect(msg).toContain("3건");
  });
  it("자유 서술이 없어도 로그인 없이 열린다는 사실은 반드시 알린다", () => {
    const msg = sharePrivacyNotice({ condNotes: 0 });
    expect(msg).toContain("로그인 없이");
    expect(msg).not.toContain("컨디션 메모");
  });
  it("meta가 비어도 안전하게 문장을 만든다", () => {
    expect(sharePrivacyNotice(null)).toContain("로그인 없이");
    expect(sharePrivacyNotice({})).toContain("로그인 없이");
  });
});

describe("packageMeta — condNotes(자유 서술 건수) 집계", () => {
  const range = { start: "2026-07-01", end: "2026-07-31" };
  it("라벨·메모가 있는 컨디션만 센다 (빈 칸은 제외)", () => {
    const healthEvents = [
      { start: "2026-07-05", end: "2026-07-06", type: "injury", note: "왼쪽 무릎" },
      { start: "2026-07-10", end: "2026-07-11", type: "illness", label: "몸살" },
      { start: "2026-07-20", end: "2026-07-21", type: "other" },              // 자유 서술 없음
      { start: "2026-07-22", end: "2026-07-23", type: "other", note: "   " }, // 공백만 — 제외
    ];
    const m = packageMeta("x".repeat(2048), { allDays: {}, bodyLog: [], healthEvents }, range);
    expect(m.conds).toBe(4);
    expect(m.condNotes).toBe(2);
  });
  it("기간 밖 컨디션은 세지 않는다", () => {
    const healthEvents = [{ start: "2026-06-01", end: "2026-06-02", type: "injury", note: "지난달" }];
    const m = packageMeta("x".repeat(1024), { allDays: {}, bodyLog: [], healthEvents }, range);
    expect(m.conds).toBe(0);
    expect(m.condNotes).toBe(0);
  });
});

/* v2.2 — 공유 글을 AI 웹 리더가 읽기 좋게 (2026-12).
   Claude 웹 리더는 앞 ~36,000자에서 자른다(2026-11-29 실측: 전체 ~274KB, 체성분 기록이 맨 끝이라 못 읽음).
   그래서 ① 체성분 요약을 맨 앞에 ② 일별 줄은 최근 4주만, 그 전은 주간 요약 ③ 맨 앞 구성 안내 + 맨 끝 표시. */
describe("v2.2 순서 — 체성분 요약 맨 앞, 끝 표시 맨 끝", () => {
  const pkg = buildAnalysisPackage(state(), { start: "2026-07-09", end: TODAY }, TODAY);
  it("둘째 줄 = 구성 안내(끝 표시 문구 포함), 마지막 줄 = 끝 표시", () => {
    const lines = pkg.split("\n");
    expect(lines[1]).toContain("이 글의 구성: 체성분 요약 → 프로필·규칙 → 컨디션 → 일별 →");
    // 4주 이하 기간이라 '그 이전 주간 요약'은 없다 — 없는 절은 안내하지 않는다(감사 #122 F8)
    expect(lines[1]).not.toContain("주간 요약");
    expect(lines[1]).toContain(END_MARKER);
    expect(lines[lines.length - 1]).toBe(END_MARKER);
  });
  it("체성분 요약 → 프로필 → 컨디션 → 일별 → … → 체성분 전체 기록 순서", () => {
    const at = (h) => pkg.indexOf(h);
    expect(at("## 체성분 요약 (먼저 읽을 것)")).toBeGreaterThan(0);
    expect(at("## 체성분 요약 (먼저 읽을 것)")).toBeLessThan(at("## 내 프로필·규칙"));
    expect(at("## 내 프로필·규칙")).toBeLessThan(at("## 컨디션 이력"));
    expect(at("## 컨디션 이력")).toBeLessThan(at("## 일별 요약"));
    expect(at("## 일별 요약")).toBeLessThan(at("## 설정 변경 이력"));
    expect(at("## 설정 변경 이력")).toBeLessThan(at("## 체성분 기록"));
  });
  it("요약 숫자 — 최근 측정·7일 평균·변화 (07-10 78.0 / 07-17 77.5)", () => {
    expect(pkg).toContain("- 최근 측정: 2026-07-17 · 체중 77.5kg · 골격근 39.2kg · 체지방 21.5% = 16.7kg");
    expect(pkg).toContain("- 7일 평균(07-17 기준, 측정 1건): 체중 77.5kg · 골격근 39.2kg · 체지방률 21.5% · 체지방량 16.7kg");
    expect(pkg).toContain("- 7일 평균 변화(7일 전 측정과 비교): 체중 -0.5 · 골격근 +0.1 · 체지방량 -0.5 (kg)");
    expect(pkg).toContain("주간 기울기: 마지막 측정 앞 4주 측정이 부족");
    // 앱은 하루 1건 저장(다시 재면 마지막 측정) — "아침 값만"이라고 적지 않는다(감사 #122 F1)
    expect(pkg).toContain("(기준: 하루 1건 — 앱은 같은 날 다시 재면 마지막 측정을 그날 값으로 저장한다");
    expect(pkg).not.toContain("아침) 측정만");
    // 기간 시작(07-09)부터 첫 측정(07-10) 전 무측정 1일은 공백 아님(7일 미만)
    expect(pkg).toContain("- 측정 공백(7일 이상 측정 없음): 없음");
    expect(pkg).toContain("07-17  --:--    77.5   39.2    21.5     16.7  |        77.5    39.2     16.7"); // 최근 4주 표
  });
  it("기간 내 측정이 없으면 요약에 그 사실을 적는다", () => {
    const s = state();
    s.bodyLog = [];
    expect(buildAnalysisPackage(s, { start: "2026-07-14", end: TODAY }, TODAY)).toContain("(기간 내 측정 없음 — 측정 공백은 통제 공백이다");
  });
});

describe("v2.2 같은 날 2건(백업 병합 등) — 요약은 이른 측정, 전체 기록은 모두", () => {
  it("같은 날 2건이면 요약 최근 측정은 이른 값, 맨 뒤 체성분 기록엔 둘 다", () => {
    const s = state();
    const kst = (hhmm) => Date.parse(`2026-07-17T${hhmm}:00+09:00`);
    s.bodyLog = [
      { date: "2026-07-17", weight: 77.5, muscle: 39.2, fatPct: 21.5, sampleTs: kst("06:30"), auto: true },
      { date: "2026-07-17", weight: 78.4, muscle: 39.2, fatPct: 21.5, sampleTs: kst("21:05"), auto: true },
    ];
    const pkg = buildAnalysisPackage(s, { start: "2026-07-14", end: TODAY }, TODAY);
    expect(pkg).toContain("- 최근 측정: 2026-07-17 06:30 · 체중 77.5kg");
    expect(pkg).toContain("기록에 같은 날 2건 이상인 날 1일(백업 병합 등) → 요약은 그중 이른 측정");
    expect(pkg).toContain("## 체성분 기록 (2건)");
    expect(pkg).toContain("07-17 21:05 78.4kg");
  });
});

describe("v2.2 최근 4주만 일별 — 그 전은 주간 요약", () => {
  // 07-18 기준 최근 4주 = 06-21 ~ 07-18. 06-10·06-12(수요일·금요일)는 그 이전.
  const s = state();
  s.allDays["2026-06-10"] = { mode: "cut", meals: [{ n: "유월초", k: 1500, p: 150, c: 100, f: 40, serving: 1 }], exercises: [{ n: "조깅", kcal: 200, duration: 20 }] };
  s.allDays["2026-06-12"] = { mode: "cut", meals: [{ n: "과식", k: 2100, p: 120, c: 200, f: 80, serving: 1 }], exercises: [] };
  const range = { start: "2026-06-08", end: TODAY };
  const summary = buildAnalysisPackage(s, range, TODAY);
  const detail = buildAnalysisPackage(s, range, TODAY, { detail: true });

  it("최근 4주 헤더·안내, 오래된 날짜는 일별 줄이 없다", () => {
    expect(summary).toContain("## 일별 요약 — 최근 4주 06-21~07-18 (기록 4일 / 28일");
    expect(summary).toContain("(그 이전 2일은 아래 '이전 기간 주간 요약'에 주 단위로 줄였다)");
    expect(summary).not.toMatch(/^06-10 /m);
    expect(summary).not.toMatch(/^06-12 /m);
    expect(summary).toMatch(/^07-16\s+2500.*✗\(\+930\)/m); // 최근 날짜는 그대로
  });
  it("주간 요약 한 줄 — 평균·적정·최대초과·운동일 (06-08 주)", () => {
    expect(summary).toContain("## 이전 기간 주간 요약 (2026-06-10 ~ 2026-06-20, 주 = 월요일 시작)");
    // 평균 kcal (1500+2100)/2 = 1800 · 목표 1570(보정 −55는 06-01부터 상쇄) · 06-10: 1500 ≤ 1570+100 ✓
    // · 06-12: 2100−1570 = +530 ✗ · 운동 1일 · 그 주 측정 없음(—)
    expect(summary).toMatch(/^26-06-08 {4}2 {5}1800 {4}135 {4}150 {5}60 {4}1\/2 {5}\+530 {6}1 {8}— {11}—$/m);
  });
  it("상세본도 끼니 상세는 최근 4주만", () => {
    expect(detail).not.toContain("유월초 1500"); // 끼니 상세 줄(이름 + kcal)이 없다 — 음식 TOP에는 이름만 남음
    expect(detail).not.toContain("과식 2100");
    expect(detail).toContain("식단: 00시 치킨 2500");
  });
  it("기간이 4주 이하면 주간 요약 섹션이 없다", () => {
    const short = buildAnalysisPackage(state(), { start: "2026-07-14", end: TODAY }, TODAY);
    expect(short).not.toContain("이전 기간 주간 요약");
    expect(short).not.toContain("(그 이전");
  });
});

describe("v2.2 크기 — 422일 합성 데이터에서 핵심이 앞 36,000자 안", () => {
  // 웹 리더가 앞 ~36,000자에서 자른다. 핵심 = 체성분 요약 + 최근 4주 일별(상세본이면 끼니까지).
  // 핵심의 끝 = '이전 기간 주간 요약' 제목 직전. HTML 머리말 여유 1,000자를 뺀 35,000자로 검사한다.
  const st = buildShareState();
  const range = resolvePeriod("all", SHARE_TODAY, st.allDays);
  for (const detail of [false, true]) {
    it(`${detail ? "상세본" : "요약본"}: 체성분 요약·최근 4주가 35,000자 안, 끝 표시는 맨 끝`, () => {
      const pkg = buildAnalysisPackage(st, range, SHARE_TODAY, { detail });
      const coreEnd = pkg.indexOf("## 이전 기간 주간 요약");
      expect(pkg.indexOf("## 체성분 요약 (먼저 읽을 것)")).toBeLessThan(1000);
      expect(pkg.indexOf("### 최근 4주 인바디")).toBeGreaterThan(0);
      expect(coreEnd).toBeGreaterThan(0);
      expect(coreEnd).toBeLessThan(35000);
      expect(pkg).not.toContain("[생성 실패");
      expect(pkg.endsWith(END_MARKER)).toBe(true);
    });
  }
});

describe("v2.2 감사 #122 고침 — 오후 표시·기간 앞 공백·부분 주·상세본 안내", () => {
  const kst = (d, hhmm) => Date.parse(`${d}T${hhmm}:00+09:00`);
  it("저장된 그날 값이 오후 측정이면 최근 측정 줄과 표 줄 끝에 (오후)", () => {
    const s = state();
    s.bodyLog = [
      { date: "2026-07-16", weight: 77.4, muscle: 39.2, fatPct: 21.5, sampleTs: kst("2026-07-16", "06:40"), auto: true },
      { date: "2026-07-17", weight: 78.4, muscle: 39.2, fatPct: 21.5, sampleTs: kst("2026-07-17", "21:05"), auto: true },
    ];
    const pkg = buildAnalysisPackage(s, { start: "2026-07-14", end: TODAY }, TODAY);
    expect(pkg).toContain("- 최근 측정: 2026-07-17 21:05 · 체중 78.4kg · 골격근 39.2kg · 체지방 21.5% = 16.9kg (오후 측정 — 비공복이라 높게 나올 수 있음)");
    expect(pkg).toContain("최근 4주 표에 오후 측정 1건");
    expect(pkg).toMatch(/^07-17 {2}21:05 .*\[자동확정\] \(오후\)$/m);
    expect(pkg).toMatch(/^07-16 {2}06:40 .*\[자동확정\]$/m); // 아침 줄엔 표시 없음
  });
  it("기간 앞쪽에 7일 이상 측정이 없으면 그것도 측정 공백", () => {
    const s = state();
    const pkg = buildAnalysisPackage(s, { start: "2026-06-20", end: TODAY }, TODAY);
    // 06-20 ~ 07-09 (20일) 무측정 → 07-10 첫 측정
    expect(pkg).toContain("- 측정 공백(7일 이상 측정 없음): 26-06-20~26-07-09 (20일)");
  });
  it("주간 요약 — 경계에 걸린 주는 '부분 주(N일)', 제목 앞 빈 줄", () => {
    const s = state();
    s.allDays["2026-06-10"] = { mode: "cut", meals: [{ n: "a", k: 1500, p: 150, c: 100, f: 40, serving: 1 }], exercises: [] };
    s.allDays["2026-06-18"] = { mode: "cut", meals: [{ n: "b", k: 1500, p: 150, c: 100, f: 40, serving: 1 }], exercises: [] };
    // 최근 4주 = 06-21~ → 06-15 주는 06-15~06-20 (6일), 기간 시작 06-10(수) → 06-08 주는 06-10~06-14 (5일)
    const pkg = buildAnalysisPackage(s, { start: "2026-06-10", end: TODAY }, TODAY);
    expect(pkg).toMatch(/^26-06-08 .*부분 주\(5일\)$/m);
    expect(pkg).toMatch(/^26-06-15 .*부분 주\(6일\)$/m);
    expect(pkg).toMatch(/\n\n## 이전 기간 주간 요약/);
  });
  it("상세본은 4주 이전 끼니·운동이 없다는 안내를 글 안에 적는다", () => {
    const s = state();
    s.allDays["2026-06-10"] = { mode: "cut", meals: [{ n: "a", k: 1500, p: 150, c: 100, f: 40, serving: 1 }], exercises: [] };
    const range = { start: "2026-06-08", end: TODAY };
    expect(buildAnalysisPackage(s, range, TODAY, { detail: true })).toContain("상세본이어도 끼니·운동 상세는 최근 4주만 싣는다");
    expect(buildAnalysisPackage(s, range, TODAY)).not.toContain("상세본이어도");
  });
  it("월별 집계에 평균 기준 한 줄", () => {
    const s = state();
    s.allDays["2026-06-20"] = { mode: "cut", meals: [{ n: "유월", k: 1500, p: 150, c: 100, f: 40, serving: 1 }], exercises: [] };
    expect(buildAnalysisPackage(s, { start: "2026-06-15", end: TODAY }, TODAY)).toContain("(평균 = 그달 식단을 적은 날로 나눈 값. 운동만 한 날은 운동 회수에만 셈)");
  });
});
