// api/_lib/membership.js — 초대받은 사용자(members/{uid} 문서가 있는 계정)인지 서버에서 확인.
// 코드 검수 2026-12-17 #20: 공유 링크 발급(share-create)은 "로그인"만 봤다. 그래서 초대받지 않은
// 아무 구글 계정이나 토큰만 있으면 공유 링크 저장소(KV)를 쓸 수 있었다.
//
// 방법: Admin SDK 없이, 사용자의 ID 토큰으로 Firestore REST에서 자기 members 문서를 읽는다.
// 보안 규칙이 이미 `members/{uid}`의 get을 본인에게만 열어 두었으므로(firestore.rules) 규칙 변경이 없다.
//   200 → 멤버 · 404 → 문서 없음 = 비멤버 · 그 밖(네트워크·403·5xx) → 모름
// "모름"은 막지 않는다(운영 앱을 끊지 않기 — 지금 유일한 사용자가 Firestore 장애 때 공유를 못 하는 일을 피함).
// 확실히 "문서 없음"일 때만 막는다.
const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || "daniel-tracker-cb781";
const TIMEOUT_MS = 5000;

// 반환: true(멤버) | false(확실히 아님) | null(확인 못 함)
export async function isMember(uid, idToken) {
  if (!uid || typeof uid !== "string" || !idToken || typeof idToken !== "string") return null;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid)) return null;
  const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/members/${uid}`;
  const ctrl = typeof AbortController === "function" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), TIMEOUT_MS) : null;
  try {
    const r = await fetch(url, { headers: { Authorization: `Bearer ${idToken}` }, ...(ctrl ? { signal: ctrl.signal } : {}) });
    if (r.status === 200) return true;
    if (r.status === 404) return false;
    console.error("[membership] 확인 못 함 — status", r.status);
    return null;
  } catch (e) {
    console.error("[membership] 확인 오류:", e?.name || e);
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
