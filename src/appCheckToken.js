// App Check 토큰 꺼내기 — 서버(share-create)가 사용자 대신 Firestore의 초대 문서(members/{uid})를 읽을 때
// 함께 보낸다(#135 교차 검수 3). 보안 규칙이 App Check 표시(request.app)를 요구해서, 토큰 없이 읽으면 늘
// 거절(403)되고 서버는 그것을 "모름"으로 보고 통과시켰다 — 초대 확인이 실제로는 아무것도 막지 못했다.
// 실패·미설정이면 null(서버는 예전처럼 "모름"으로 처리). firebase 모듈을 늦게 불러 시험 환경에서도 안전하다.
export async function getAppCheckToken(timeoutMs = 3000) {
  try {
    const [fb, ac] = await Promise.all([import("./firebase.js"), import("firebase/app-check")]);
    const inst = fb && fb.appCheck;
    if (!inst) return null;
    const r = await Promise.race([ac.getToken(inst, false), new Promise((res) => setTimeout(() => res(null), timeoutMs))]);
    return r && typeof r.token === "string" ? r.token : null;
  } catch {
    return null;
  }
}
