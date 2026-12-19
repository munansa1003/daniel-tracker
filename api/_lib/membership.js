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

// appCheckToken: 앱이 보낸 App Check 토큰. 보안 규칙의 signedIn()이 request.app != null 을 요구해서, 이 토큰
// 없이 읽으면 늘 403(→ "모름" → 통과)이었다(#135 교차 검수 3). 헤더 X-Firebase-AppCheck 로 함께 보낸다
// (Firebase SDK가 Firestore에 보내는 것과 같은 헤더). 토큰이 없으면 예전처럼 "모름"이 될 수 있다.
// 반환: true(멤버) | false(확실히 아님) | null(확인 못 함)
export async function isMember(uid, idToken, appCheckToken) {
  if (!uid || typeof uid !== "string" || !idToken || typeof idToken !== "string") return null;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid)) return null;
  const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/members/${uid}`;
  const ctrl = typeof AbortController === "function" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), TIMEOUT_MS) : null;
  try {
    const headers = { Authorization: `Bearer ${idToken}` };
    if (typeof appCheckToken === "string" && appCheckToken && appCheckToken.length < 4096) headers["X-Firebase-AppCheck"] = appCheckToken;
    const r = await fetch(url, { headers, ...(ctrl ? { signal: ctrl.signal } : {}) });
    if (r.status === 200) return true;
    if (r.status === 404) return false;
    // 운영 로그에서 확인할 수 있게 상태와 App Check 토큰 유무를 남긴다(토큰 값은 남기지 않음)
    console.error("[membership] 확인 못 함 — status", r.status, "appCheck", !!headers["X-Firebase-AppCheck"]);
    return null;
  } catch (e) {
    console.error("[membership] 확인 오류:", e?.name || e);
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
