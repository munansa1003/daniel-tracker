// 시연용 가짜 로그인 — 주소의 who 값으로 누구 화면인지 정한다. 구글·Firebase 에 연결하지 않는다.
import { WHO } from "./who.js";
const me = { uid: "demo-" + WHO, email: WHO + "@example.com", displayName: "" };
export const isOwnerEmail = (email) => email === "old@example.com";
export function watchAuth(cb) { const t = setTimeout(() => cb(me), 0); return () => clearTimeout(t); }
export async function signInWithGoogle() { window.location.reload(); }
export async function signOutUser() { window.location.reload(); }
export async function getIdToken() { return null; }
