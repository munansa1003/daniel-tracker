// 시연용 가짜 인증 — 실제 로그인·서버와 통신하지 않는다.
const U = { uid: "demo-user", email: "demo@example.invalid", displayName: "샘플" };
export const OWNER_EMAIL = "owner@example.invalid";
export const isOwnerEmail = () => false;
export const watchAuth = (cb) => { setTimeout(() => cb(U), 0); return () => {}; };
export const signInWithGoogle = async () => {};
export const signOutUser = async () => {};
export const getIdToken = async () => null;
