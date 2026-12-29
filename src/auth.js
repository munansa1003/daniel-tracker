// src/auth.js — Firebase Auth 래퍼 (경로 B: 프로필 선택 → 진짜 로그인 전환).
// App.jsx·push.js가 firebase/auth를 직접 만지지 않고 이 모듈만 바라보게 하는 얇은 seam.
// (테스트는 이 모듈을 통째로 mock — happy-dom에서 firebase/auth를 로드하지 않기 위함)
import { auth } from "./firebase.js";
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  deleteUser,
  reauthenticateWithPopup,
  reauthenticateWithRedirect,
} from "firebase/auth";

// 운영자(관리자) 이메일 — 초대 코드 없이 가입되고, 공용 DB 쓰기·레거시 마이그레이션 권한을 가진다.
// firestore.rules의 isOwner()와 반드시 같은 값이어야 함 (규칙은 env를 못 읽어 하드코딩).
export const OWNER_EMAIL = import.meta.env.VITE_OWNER_EMAIL || "munansa@gmail.com";

export function isOwnerEmail(email) {
  return !!email && email.toLowerCase() === OWNER_EMAIL.toLowerCase();
}

// 로그인 상태 구독. cb(firebaseUser | null). 반환값은 해지 함수.
// 오프라인 재시작 시에도 indexedDB에 저장된 세션으로 즉시 발화한다(offline-first 유지).
// onError: 리다이렉트 폴백 복귀가 실패했을 때(네트워크 등) 로그인 화면에 표시할 기회 제공.
export function watchAuth(cb, onError) {
  // 리다이렉트 폴백 복귀 시 결과 소모(로그인 자체는 onAuthStateChanged가 반영)
  getRedirectResult(auth).catch((e) => {
    console.error("redirect login error:", e);
    if (onError) onError(e);
  });
  return onAuthStateChanged(auth, cb);
}

export async function signInWithGoogle() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  try {
    await signInWithPopup(auth, provider);
  } catch (e) {
    // 팝업이 불가능한 환경(iOS PWA 등)만 리다이렉트로 폴백. 사용자가 닫은 경우는 그대로 전파.
    if (e && (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment")) {
      await signInWithRedirect(auth, provider);
      return;
    }
    throw e;
  }
}

export function signOutUser() {
  return signOut(auth);
}

// 탈퇴의 마지막 — 로그인 계정 지우기. Firebase 는 로그인한 지 오래된 계정의 삭제를 거절한다(auth/requires-recent-login).
// 반환: "deleted"(로그아웃도 함께 된다) | "login"(다시 로그인해야 함) | "failed"
export async function deleteAccount(uid) {
  const u = auth.currentUser;
  if (!u || u.uid !== uid) return "failed";
  try { await deleteUser(u); return "deleted"; }
  catch (e) {
    console.error("deleteAccount error:", e && e.code);
    return e && e.code === "auth/requires-recent-login" ? "login" : "failed";
  }
}

// 같은 계정으로 다시 로그인. 반환: "ok" | "cancelled"(창을 닫음) | "failed"
// 팝업이 안 되는 환경은 페이지를 옮겨 로그인한다 — 돌아오면 앱이 새로 켜지고 탈퇴 화면이 이어서 열린다.
export async function reauthWithGoogle(uid) {
  const u = auth.currentUser;
  if (!u || u.uid !== uid) return "failed";
  const provider = new GoogleAuthProvider();
  if (u.email) provider.setCustomParameters({ login_hint: u.email });
  try { await reauthenticateWithPopup(u, provider); return "ok"; }
  catch (e) {
    const code = e && e.code;
    if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request" || code === "auth/user-cancelled") return "cancelled";
    if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
      try { await reauthenticateWithRedirect(u, provider); return "ok"; } catch (e2) { console.error("reauth redirect error:", e2 && e2.code); return "failed"; }
    }
    console.error("reauth error:", code);
    return "failed";
  }
}

// 서버(푸시 등)에 보낼 ID 토큰. 미로그인/오프라인 갱신 실패면 null (호출측은 조용히 스킵).
export async function getIdToken() {
  try {
    return auth.currentUser ? await auth.currentUser.getIdToken() : null;
  } catch {
    return null;
  }
}
