// api/_lib/security.js — 공통 보안 유틸 (Vercel은 _ 접두사 디렉토리를 라우트로 노출하지 않음)
// 모든 API 핸들러는 이 모듈의 checkOrigin / rateLimit / safeEqual을 import해서 사용
import { timingSafeEqual } from "node:crypto";

// 허용 origin 목록 — 프로덕션 도메인(들) (env에서 주입) + 운영이 아닐 때만 로컬 dev·자기 배포 주소
// PRODUCTION_ORIGIN은 콤마(,)로 구분된 여러 origin 지원 (예: 커스텀 도메인 + Vercel 기본 도메인)
//
// 운영(VERCEL_ENV=production)에서 좁힌 것 — 보안 감사 2026-09 P0-11:
//   - 예전에는 운영에서도 localhost 두 개와 VERCEL_URL(배포마다 생기는 고유 주소
//     `<프로젝트>-<해시>.vercel.app`)을 무조건 허용했다. 운영 앱은 이 주소들을 쓰지 않는다.
//   - 대신 VERCEL_PROJECT_PRODUCTION_URL(Vercel이 넣어 주는 "이 프로젝트의 운영 도메인")을
//     안전망으로 더한다 — PRODUCTION_ORIGIN 설정이 어긋나도 운영 주소의 API가 끊기지 않게.
//   - 미리보기(preview)·로컬·테스트(VERCEL_ENV 없음)는 예전과 똑같다.
//   - 알아 둘 것: 운영 배포를 배포 고유 주소(Vercel 대시보드의 "Visit" 링크)로 열면 AI·푸시·공유
//     만들기가 403이다. 운영 주소(PRODUCTION_ORIGIN)로 열면 무관하다. (독립 감사 #124 F6)
//   - Vercel의 "시스템 환경변수 노출" 설정이 꺼져 VERCEL_ENV가 없으면 이 좁히기는 조용히 적용되지
//     않고 예전과 같다(해는 없음). 확인: 운영 주소에 Origin: http://localhost:5173 으로 요청 → 403
//   ⚠️ 이 코드만으로 옛 미리보기 주소가 닫히지는 않는다(그 주소는 옛 코드로 돈다).
//      그 부분은 Vercel 콘솔의 미리보기 보호·비밀값 범위 설정(사람 일)으로 닫는다.
function getAllowedOrigins() {
  const env = process.env;
  const isProd = env.VERCEL_ENV === "production";
  const list = isProd ? [] : [
    "http://localhost:5173",  // vite dev
    "http://localhost:4173",  // vite preview
  ];
  const prod = env.PRODUCTION_ORIGIN;
  if (prod) {
    prod.split(",").map(s => s.trim()).filter(Boolean).forEach(o => list.push(o));
  }
  if (isProd) {
    if (env.VERCEL_PROJECT_PRODUCTION_URL) list.push(`https://${env.VERCEL_PROJECT_PRODUCTION_URL}`);
  } else if (env.VERCEL_URL) {
    // Vercel preview 배포 (브랜치별 자동 도메인) — VERCEL_URL은 자동 주입됨
    list.push(`https://${env.VERCEL_URL}`);
  }
  return list;
}

export function checkOrigin(req, res) {
  const origin = req.headers.origin || "";
  const allowed = getAllowedOrigins();
  if (!allowed.includes(origin)) {
    res.status(403).json({ error: "Forbidden origin" });
    return false;
  }
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  return true;
}

// 비밀값 비교 — 길이가 달라도 던지지 않고, 같은 길이면 바이트 수와 무관하게 같은 시간이 걸린다.
// (=== 는 첫 불일치에서 빠져나와 "앞 몇 글자가 맞았는지"가 응답 시간에 새어나갈 수 있다)
export function safeEqual(a, b) {
  const A = Buffer.from(String(a ?? ""), "utf8");
  const B = Buffer.from(String(b ?? ""), "utf8");
  // 길이 자체가 다르면 timingSafeEqual이 던지므로, 길이 비교는 따로 하고 본문은 항상 비교한다
  // (길이가 다를 때 즉시 false를 반환해도 새는 정보는 "길이"뿐 — 비밀값 내용은 새지 않는다)
  if (A.length !== B.length) return false;
  return timingSafeEqual(A, B);
}

// IP 추출 (Vercel은 x-forwarded-for 첫 항목이 실제 클라이언트)
function getClientIp(req) {
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.length > 0) return xff.split(",")[0].trim();
  return req.headers["x-real-ip"] || "unknown";
}

// Upstash Redis REST API 기반 분당 rate limit
// (Vercel 마켓플레이스의 Upstash 통합 시 KV_REST_* 또는 UPSTASH_REDIS_REST_* env 자동 주입)
// KV 미설정 시: 프로덕션에선 경고 후 통과(fail-open) — 가용성 우선, 추후 강제 가능
export async function rateLimit(req, res, { key, max, windowSec = 60 }) {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    if (process.env.NODE_ENV === "production") {
      console.warn(`[rateLimit] KV not configured — bypassed for ${key}`);
    }
    return true;
  }

  const ip = getClientIp(req);
  const fullKey = `rl:${key}:${ip}`;

  try {
    const incRes = await fetch(`${url}/incr/${encodeURIComponent(fullKey)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!incRes.ok) throw new Error(`KV incr ${incRes.status}`);
    const { result: count } = await incRes.json();

    // 첫 호출일 때만 TTL 설정 (이후 요청은 같은 윈도우 안에서 카운트만 증가)
    if (count === 1) {
      await fetch(`${url}/expire/${encodeURIComponent(fullKey)}/${windowSec}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
    }

    if (count > max) {
      res.setHeader("Retry-After", String(windowSec));
      res.status(429).json({ error: "Too many requests", retryAfter: windowSec });
      return false;
    }
    return true;
  } catch (e) {
    console.error("[rateLimit] error:", e);
    return true; // KV 장애 시 fail-open
  }
}
