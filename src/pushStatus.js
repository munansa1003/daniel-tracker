// src/pushStatus.js — 알림 화면용 보조 함수(코드 검수 2026-12-17 #8·#23).
// push.js 와 나눈 이유: 기존 앱 시험들이 push.js 를 통째로 가짜로 바꾸므로, 새 함수를 거기 두면
// 가짜 모듈마다 고쳐야 한다. 이 파일은 store·auth 에 기대지 않는다.

const VAPID_PUBLIC = import.meta.env.VITE_VAPID_PUBLIC_KEY;
const pushConfigured = () => typeof window !== "undefined" && "Notification" in window &&
  typeof navigator !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && !!VAPID_PUBLIC;

// 서비스워커 준비를 기다리되 끝없이 기다리지 않는다 — 등록이 막힌 브라우저에서는 ready 가
// 영원히 안 끝난다(MDN: ServiceWorkerContainer.ready 는 활성 워커가 생길 때까지 대기).
export function swReady(ms = 4000) {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return Promise.resolve(null);
  return Promise.race([
    navigator.serviceWorker.ready.catch(() => null),
    new Promise((res) => setTimeout(() => res(null), ms)),
  ]);
}

// 이 기기에 푸시 구독이 실제로 있는지(코드 검수 2026-12-17 #8). 브라우저 권한(granted)만 보면
// "알림 끄기"로 구독을 지운 뒤에도 "켜짐"으로 보이고 "알림 켜기" 버튼이 다시 안 나왔다.
// 반환: true | false | null(알 수 없음 — 미지원·워커 없음·오류)
export async function hasPushSubscription() {
  if (!pushConfigured()) return null;
  try {
    const reg = await swReady();
    if (!reg || !reg.pushManager) return null;
    return !!(await reg.pushManager.getSubscription());
  } catch { return null; }
}

// 테스트 알림 — 아이폰 홈 화면 앱은 new Notification() 을 지원하지 않아 아무 반응이 없었다(#8, agy).
// 서비스워커의 showNotification 을 먼저 쓰고, 없을 때만 new Notification.
export async function showTestNotification(title, body) {
  try {
    const reg = await swReady(2000);
    if (reg && typeof reg.showNotification === "function") { await reg.showNotification(title, { body }); return true; }
  } catch { /* 아래로 */ }
  try { new window.Notification(title, { body }); return true; } catch { return false; }
}

