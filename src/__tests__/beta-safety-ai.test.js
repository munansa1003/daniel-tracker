// 베타 안전 묶음 — AI 분석 API 입력 상한(보안 감사 P0-2) · 오류 응답에서 AI 원문 빼기(P1-17)
// · 운영에서 허용 주소 좁히기(P0-11).
//
// 여기서 고정하는 계약:
//   ① 앱이 실제로 보내는 값(짧은 음식 이름·800px 사진·숫자 체성분)은 예전과 똑같이 통과하고,
//      체성분 코칭 프롬프트는 예전 글과 한 글자도 다르지 않다.
//   ② 너무 긴 글·이상한 형식은 Anthropic을 부르기 전에 400으로 막힌다(돈이 들지 않는다).
//   ③ 오류 응답에 AI 원문(raw)·서버 예외 글(message)이 실리지 않는다.
//   ④ 운영(VERCEL_ENV=production)에서는 localhost·배포 고유 주소를 허용하지 않고,
//      미리보기·로컬·테스트는 예전과 같다.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { checkQuery, checkImage, checkBodyPayload, MAX_QUERY_LEN } from "../../api/_lib/ai-input.js";

function makeRes() {
  const res = {
    statusCode: 0, headers: {}, body: null,
    status(c) { res.statusCode = c; return res; },
    setHeader(k, v) { res.headers[k.toLowerCase()] = v; return res; },
    json(o) { res.body = o; return res; },
    end() { return res; },
  };
  return res;
}
const ORIGIN = "http://localhost:5173";
const makeReq = (body = {}, origin = ORIGIN) => ({ method: "POST", body, query: {}, headers: { origin } });

let anthropicCalls = [];
function stubAnthropic(text) {
  anthropicCalls = [];
  vi.stubGlobal("fetch", vi.fn(async (url, init) => {
    anthropicCalls.push(JSON.parse(init.body));
    return { ok: true, json: async () => ({ content: [{ text }] }) };
  }));
}
const load = async (route) => (await import(`../../api/${route}.js`)).default;

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  vi.stubEnv("AI_ALLOWED_UIDS", "");   // 로그인 확인 스위치 꺼짐(지금 운영과 같음)
  vi.stubEnv("KV_REST_API_URL", "");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  vi.stubEnv("VERCEL_ENV", "");
  vi.stubEnv("VERCEL_URL", "");
  vi.stubEnv("PRODUCTION_ORIGIN", "");
  vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("checkQuery — 음식·운동 이름", () => {
  it("평소 입력은 앞뒤 공백만 빼고 그대로 통과", () => {
    expect(checkQuery("  닭가슴살 200g  ")).toEqual({ ok: true, value: "닭가슴살 200g" });
    expect(checkQuery("가".repeat(MAX_QUERY_LEN)).ok).toBe(true);
  });
  it("500자 초과·문자열 아님·빈 값은 거절", () => {
    expect(checkQuery("가".repeat(MAX_QUERY_LEN + 1)).ok).toBe(false);
    expect(checkQuery(["사과"]).ok).toBe(false);
    expect(checkQuery({ a: 1 }).ok).toBe(false);
    expect(checkQuery("   ").ok).toBe(false);
    expect(checkQuery(undefined).ok).toBe(false);
  });
});

describe("checkImage — 사진", () => {
  it("형식이 없으면 예전처럼 image/jpeg, 4종은 통과", () => {
    expect(checkImage("abc", undefined)).toEqual({ ok: true, mediaType: "image/jpeg" });
    for (const t of ["image/jpeg", "image/png", "image/webp", "image/gif"]) expect(checkImage("abc", t).mediaType).toBe(t);
  });
  it("문자열 아님·이상한 형식·너무 큼은 거절", () => {
    expect(checkImage({ x: 1 }, "image/jpeg").ok).toBe(false);
    expect(checkImage("abc", "text/html").ok).toBe(false);
    expect(checkImage("a".repeat(6_000_001), "image/jpeg").ok).toBe(false);
  });
});

describe("checkBodyPayload — 체성분 코칭", () => {
  const appPayload = {
    current: { weight: 73.4, muscle: 34.1, fatPct: 18.5, score: 0 },
    previous: { date: "2026-11-29", weight: 73.6, muscle: 34.0, fatPct: 18.8 },
    dietSummary: { avgP: 150, avgK: 2100, days: 7 },
    exerciseSummary: { totalSessions: 5, avgBurn: 320 },
    goals: { weight: 70, fatPct: "15", muscle: 35 },
  };
  it("앱이 보내는 모양(숫자·날짜·빈 값·짧은 글)은 통과", () => {
    expect(checkBodyPayload(appPayload).ok).toBe(true);
    expect(checkBodyPayload({ current: { weight: 72 }, previous: null, dietSummary: null, exerciseSummary: null, goals: null }).ok).toBe(true);
  });
  it("current 없음은 예전 오류 그대로", () => {
    expect(checkBodyPayload({})).toEqual({ ok: false, error: "current body data required" });
  });
  it("칸에 긴 글·객체·배열이 들어오면 거절", () => {
    expect(checkBodyPayload({ current: { weight: "x".repeat(700_000) } }).ok).toBe(false);
    expect(checkBodyPayload({ current: { weight: { a: 1 } } }).ok).toBe(false);
    expect(checkBodyPayload({ current: { weight: 72 }, goals: { weight: [1, 2] } }).ok).toBe(false);
    expect(checkBodyPayload({ current: { weight: 72 }, previous: "문자열" }).ok).toBe(false);
    expect(checkBodyPayload({ current: { weight: Infinity } }).ok).toBe(false);
  });
});

describe("analyze-food", () => {
  it("평소 음식 이름 → 200, 프롬프트에 그 이름 그대로", async () => {
    stubAnthropic('{"n":"사과 1개","u":"1개","p":0,"c":25,"f":0,"k":100}');
    const res = makeRes();
    await (await load("analyze-food"))(makeReq({ query: " 사과 1개 " }), res);
    expect(res.statusCode).toBe(200);
    expect(anthropicCalls).toHaveLength(1);
    expect(anthropicCalls[0].messages[0].content).toContain('음식: "사과 1개"');
  });
  it("700KB 글 → 400, Anthropic은 부르지 않는다", async () => {
    stubAnthropic("{}");
    const res = makeRes();
    await (await load("analyze-food"))(makeReq({ query: "가".repeat(700_000) }), res);
    expect(res.statusCode).toBe(400);
    expect(anthropicCalls).toHaveLength(0);
  });
  it("문자열이 아닌 query → 400 (예전에는 서버가 터졌다)", async () => {
    stubAnthropic("{}");
    const res = makeRes();
    await (await load("analyze-food"))(makeReq({ query: { trim: 1 } }), res);
    expect(res.statusCode).toBe(400);
    expect(anthropicCalls).toHaveLength(0);
  });
  it("빈 값은 예전 오류 문구 그대로", async () => {
    stubAnthropic("{}");
    const res = makeRes();
    await (await load("analyze-food"))(makeReq({ query: "  " }), res);
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe("query or image is required");
  });
  it("사진: 앱처럼 jpeg → 그대로 전달, 이상한 형식 → 400", async () => {
    stubAnthropic('[{"n":"밥","u":"1공기","g":210,"p":5,"c":65,"f":1,"k":290}]');
    let res = makeRes();
    await (await load("analyze-food"))(makeReq({ image: "QUJD", mediaType: "image/jpeg" }), res);
    expect(res.statusCode).toBe(200);
    expect(anthropicCalls[0].messages[0].content[0].source.media_type).toBe("image/jpeg");

    stubAnthropic("[]");
    res = makeRes();
    await (await load("analyze-food"))(makeReq({ image: "QUJD", mediaType: "application/pdf" }), res);
    expect(res.statusCode).toBe(400);
    expect(anthropicCalls).toHaveLength(0);
  });
  it("AI가 산문으로 답해도 응답에 원문(raw)이 실리지 않는다 (P1-17)", async () => {
    stubAnthropic("비밀스러운 긴 산문 답변입니다");
    const res = makeRes();
    await (await load("analyze-food"))(makeReq({ query: "사과" }), res);
    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: "AI 응답 파싱 실패" });
    expect(JSON.stringify(res.body)).not.toContain("산문");
  });
  it("서버 예외의 message가 응답에 실리지 않는다 (P1-17)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("내부 비밀 경로"); }));
    const res = makeRes();
    await (await load("analyze-food"))(makeReq({ query: "사과" }), res);
    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: "서버 오류" });
  });
});

describe("analyze-exercise", () => {
  it("평소 운동 이름 → 200, 긴 글 → 400(호출 없음)", async () => {
    stubAnthropic('[{"n":"걷기","m":3.5}]');
    let res = makeRes();
    await (await load("analyze-exercise"))(makeReq({ query: "걷기 30분" }), res);
    expect(res.statusCode).toBe(200);
    expect(anthropicCalls[0].messages[0].content).toContain('운동: "걷기 30분"');

    stubAnthropic("[]");
    res = makeRes();
    await (await load("analyze-exercise"))(makeReq({ query: "a".repeat(501) }), res);
    expect(res.statusCode).toBe(400);
    expect(anthropicCalls).toHaveLength(0);
  });
  it("파싱 실패·데이터 없음 응답에 raw 없음", async () => {
    stubAnthropic('[{"n":"이상","m":99}]'); // MET 범위 밖 → 유효 데이터 없음
    const res = makeRes();
    await (await load("analyze-exercise"))(makeReq({ query: "걷기" }), res);
    expect(res.statusCode).toBe(500);
    expect(res.body.raw).toBeUndefined();
  });
});

describe("analyze-body", () => {
  it("앱 모양 입력 → 프롬프트가 예전 글과 한 글자도 같다", async () => {
    stubAnthropic('{"coaching":"좋아요"}');
    const body = {
      current: { weight: 73.4, muscle: 34.1, fatPct: 18.5, score: 0 },
      previous: { date: "2026-11-29", weight: 73.6, muscle: 34, fatPct: 18.8 },
      dietSummary: { avgP: 150, avgK: 2100, days: 7 },
      exerciseSummary: { totalSessions: 5, avgBurn: 320 },
      goals: { weight: 70, fatPct: 15, muscle: 35 },
    };
    const res = makeRes();
    await (await load("analyze-body"))(makeReq(body), res);
    expect(res.statusCode).toBe(200);
    const expected = `체성분 변화를 분석하고 한국어로 짧은 코칭 피드백을 주세요. 반드시 아래 JSON 형식만 반환하세요.

현재 측정: 체중 73.4kg, 골격근량 34.1kg, 체지방률 18.5%, 인바디 점수 없음
이전 측정 (2026-11-29): 체중 73.6kg, 골격근량 34kg, 체지방률 18.8%
측정 사이 식단: 일평균 단백질 150g, 칼로리 2100kcal, 기록일수 7일
측정 사이 운동: 총 5회, 일평균 소모 320kcal
목표: 체중 70kg, 체지방률 15%, 골격근량 35kg

JSON 형식:
{"coaching":"2~3문장 코칭 피드백 (변화 분석 + 식단운동 연계 + 조언)"}`;
    expect(anthropicCalls[0].messages[0].content).toBe(expected);
  });
  it("숫자 칸에 700KB 글 → 400, Anthropic 호출 없음", async () => {
    stubAnthropic("{}");
    const res = makeRes();
    await (await load("analyze-body"))(makeReq({ current: { weight: "x".repeat(700_000) } }), res);
    expect(res.statusCode).toBe(400);
    expect(anthropicCalls).toHaveLength(0);
  });
  it("파싱 실패 응답에 raw 없음", async () => {
    stubAnthropic("그냥 산문");
    const res = makeRes();
    await (await load("analyze-body"))(makeReq({ current: { weight: 72 } }), res);
    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: "AI 응답 파싱 실패" });
  });
});

describe("checkOrigin — 운영에서 허용 주소 좁히기 (P0-11)", () => {
  const PROD = "https://daniel-tracker.example.app";
  const DEPLOY = "proj-abc123.vercel.app";
  async function allowed(origin) {
    const { checkOrigin } = await import("../../api/_lib/security.js");
    return checkOrigin({ headers: { origin } }, makeRes());
  }

  it("운영: PRODUCTION_ORIGIN 통과, localhost·배포 고유 주소는 막힘", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("PRODUCTION_ORIGIN", PROD);
    vi.stubEnv("VERCEL_URL", DEPLOY);
    expect(await allowed(PROD)).toBe(true);
    expect(await allowed("http://localhost:5173")).toBe(false);
    expect(await allowed("http://localhost:4173")).toBe(false);
    expect(await allowed(`https://${DEPLOY}`)).toBe(false);
  });

  it("운영: VERCEL_PROJECT_PRODUCTION_URL은 안전망으로 통과(PRODUCTION_ORIGIN이 비어도 운영 주소는 안 끊김)", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "daniel-tracker.example.app");
    expect(await allowed(PROD)).toBe(true);
  });

  it("미리보기: 예전과 같다 — 자기 주소·localhost·PRODUCTION_ORIGIN 통과", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("PRODUCTION_ORIGIN", PROD);
    vi.stubEnv("VERCEL_URL", DEPLOY);
    expect(await allowed(`https://${DEPLOY}`)).toBe(true);
    expect(await allowed("http://localhost:5173")).toBe(true);
    expect(await allowed(PROD)).toBe(true);
  });

  it("VERCEL_ENV 없음(로컬·테스트): 예전과 같다", async () => {
    vi.stubEnv("VERCEL_URL", DEPLOY);
    expect(await allowed("http://localhost:5173")).toBe(true);
    expect(await allowed(`https://${DEPLOY}`)).toBe(true);
    expect(await allowed("https://evil.example")).toBe(false);
  });
});

// ── 감사 #124 F9 — 규칙을 하나씩 빼 보면 잡히지 않던 빈틈 보강 ──
// (감사 때 규칙 32개 중 23개만 시험이 잡았다. 아래는 나머지 규칙이 빠지면 실패한다)
describe("시험 빈틈 보강 (감사 #124 F9)", () => {
  it("체성분 칸의 짧은 글 경계: 32자 통과, 33자 거절", () => {
    expect(checkBodyPayload({ current: { weight: 72 }, previous: { date: "x".repeat(32) } }).ok).toBe(true);
    expect(checkBodyPayload({ current: { weight: 72 }, previous: { date: "x".repeat(33) } }).ok).toBe(false);
  });
  it("묶음 자리에 배열이 오면 거절(빈 배열도)", () => {
    expect(checkBodyPayload({ current: { weight: 72 }, previous: [] }).ok).toBe(false);
    expect(checkBodyPayload({ current: { weight: 72 }, dietSummary: [150, 2100, 7] }).ok).toBe(false);
  });
  it("current의 체중 말고 다른 칸(골격근·체지방률·점수)도 검사한다", () => {
    for (const k of ["muscle", "fatPct", "score"]) {
      expect(checkBodyPayload({ current: { weight: 72, [k]: "x".repeat(40) } }).ok, k).toBe(false);
      expect(checkBodyPayload({ current: { weight: 72, [k]: true } }).ok, k).toBe(false);
    }
  });
  it("사진 형식이 없으면 Anthropic에도 image/jpeg로 보낸다(검사 결과를 쓴다)", async () => {
    stubAnthropic('[{"n":"밥","u":"1공기","g":210,"p":5,"c":65,"f":1,"k":290}]');
    const res = makeRes();
    await (await load("analyze-food"))(makeReq({ image: "QUJD" }), res);
    expect(res.statusCode).toBe(200);
    expect(anthropicCalls[0].messages[0].content[0].source.media_type).toBe("image/jpeg");
  });

  // 오류 응답 모양 전부: { error } 만 — raw(AI 원문)·message(서버 예외 글)가 다시 붙으면 실패
  const cases = [
    ["analyze-food 사진 파싱 실패", "analyze-food", { image: "QUJD", mediaType: "image/jpeg" }, "사진을 못 읽었어요 산문", "AI 응답 파싱 실패"],
    ["analyze-food 영양 값 이상", "analyze-food", { query: "사과" }, '{"n":"사과","p":"많음"}', "잘못된 영양성분 데이터"],
    ["analyze-exercise 파싱 실패", "analyze-exercise", { query: "걷기" }, "그냥 산문 답변", "AI 응답 파싱 실패"],
    ["analyze-exercise 단일 값 이상", "analyze-exercise", { query: "걷기" }, '{"n":"걷기","m":"높음"}', "잘못된 운동 데이터"],
  ];
  for (const [name, route, body, aiText, error] of cases) {
    it(`${name} → 500, 응답은 { error } 뿐`, async () => {
      stubAnthropic(aiText);
      const res = makeRes();
      await (await load(route))(makeReq(body), res);
      expect(res.statusCode).toBe(500);
      expect(res.body).toEqual({ error });
    });
  }
  for (const route of ["analyze-exercise", "analyze-body"]) {
    it(`${route} 서버 예외 → { error: "서버 오류" } 뿐(message 없음)`, async () => {
      vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("내부 비밀 경로"); }));
      const res = makeRes();
      const body = route === "analyze-body" ? { current: { weight: 72 } } : { query: "걷기" };
      await (await load(route))(makeReq(body), res);
      expect(res.statusCode).toBe(500);
      expect(res.body).toEqual({ error: "서버 오류" });
    });
  }
});
