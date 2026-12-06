// api/_lib/push-subscription.js — 웹푸시 구독 정보 검사. 보안 감사 2026-09 P0-4.
//
// 왜: 예전 push-sync 는 subscription.endpoint 가 "있기만 하면" 저장했다. 누군가 응답을 끝없이
// 미루는 자기 서버 주소를 등록하면, 밤 8시 크론이 그 주소에서 멈춰 뒤쪽 사람들의 푸시가 끊겼다.
// 여기서는 브라우저가 실제로 쓰는 푸시 서비스 주소(https)만 받는다.
//
//   크롬·안드로이드·삼성 인터넷 → fcm.googleapis.com (Google)
//   파이어폭스                  → updates.push.services.mozilla.com (Mozilla)
//   엣지(윈도우)                 → *.notify.windows.com (Microsoft)
//   사파리·아이폰 홈 화면 앱      → web.push.apple.com (Apple)
//
// 검사 방식: 호스트 이름이 아래 4개 도메인 "자신이거나 그 하위 도메인"이면 통과(점 경계 접미사).
// 그래서 위 주소보다 넓다 — 예: storage.googleapis.com 같은 다른 구글 주소도 통과한다
// (모두 회사가 운영하는 서버라 느린 서버로 크론을 묶는 공격에는 쓰기 어렵다).
// 반대로 크롬 시험용 푸시 주소(예: jmt17.google.com)는 google.com 이라 막힌다. (독립 감사 #124 F4)
//
// 주의: 이 검사는 "새로 올라오는" 구독에만 걸린다. 이미 저장된 구독은 건드리지 않는다.

export const PUSH_HOST_SUFFIXES = [
  "googleapis.com",
  "mozilla.com",
  "notify.windows.com",
  "push.apple.com",
];

const MAX_ENDPOINT_LEN = 2048;
const MAX_KEY_LEN = 256;
const B64URL = /^[A-Za-z0-9_\-=+/]+$/;

function hostAllowed(hostname) {
  const h = String(hostname || "").toLowerCase();
  return PUSH_HOST_SUFFIXES.some(d => h === d || h.endsWith(`.${d}`));
}

// 통과면 { ok: true }, 아니면 { ok: false, reason }.
export function checkSubscription(sub) {
  if (!sub || typeof sub !== "object" || Array.isArray(sub)) return { ok: false, reason: "not-object" };
  const { endpoint, keys } = sub;
  if (typeof endpoint !== "string" || !endpoint || endpoint.length > MAX_ENDPOINT_LEN) {
    return { ok: false, reason: "endpoint" };
  }
  let u;
  try { u = new URL(endpoint); } catch { return { ok: false, reason: "endpoint" }; }
  if (u.protocol !== "https:" || u.port || u.username || u.password) return { ok: false, reason: "endpoint" };
  if (!hostAllowed(u.hostname)) return { ok: false, reason: "host" };
  // 내용을 담아 보내려면 keys(p256dh·auth)가 꼭 있어야 한다 — 형식만 가볍게 본다
  if (!keys || typeof keys !== "object") return { ok: false, reason: "keys" };
  for (const k of ["p256dh", "auth"]) {
    const v = keys[k];
    if (typeof v !== "string" || !v || v.length > MAX_KEY_LEN || !B64URL.test(v)) return { ok: false, reason: "keys" };
  }
  return { ok: true };
}
