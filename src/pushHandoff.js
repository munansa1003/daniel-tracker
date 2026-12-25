// src/pushHandoff.js — 로그아웃 버튼 없이 계정이 바뀌었을 때 앞 계정의 알림 끊기.
// 알림 주소(구독)는 계정이 아니라 브라우저에 하나다. 앞 계정 이름으로 서버에 남아 있으면, 새 계정이 쓰는 이 기기에
// 앞사람의 밤 8시 알림과 주간 성적표가 계속 온다. (push.js 와 나눈 이유는 pushStatus.js 머리말과 같다)
import { swReady } from "./pushStatus.js";
import { getCurrentUserId } from "./store.js";

let running = Promise.resolve();
const usedBy = new Map(); // 앱을 켠 뒤 이 브라우저의 알림 주소를 쓰다 떠난 계정 → 그때의 주소
const addressOf = (sub) => sub.toJSON().endpoint;

// 새 계정이 알림 주소를 올리기 전에 이것을 기다린다 — 앞 계정이 곧바로 돌아왔을 때 늦게 끝난 지우기가
// 방금 다시 올린 주소를 지우지 않게.
export const handoffDone = () => running;

// user: 앞 계정의 Firebase user. 모르면(앱을 껐다 켠 사이에 바뀜) null
// isBack: 기다리는 사이 앞 계정이 돌아왔는가
export function dropPreviousPush(user, isBack = () => false) {
  running = running.then(() => drop(user, isBack)).catch(() => {});
  return running;
}

async function drop(user, isBack) {
  if (typeof window === "undefined" || !("PushManager" in window)) return;
  const reg = await swReady(4000);
  const sub = await reg?.pushManager?.getSubscription();
  // 이 브라우저에 알림 주소가 없으면 서버에 있는 것은 앞 계정의 다른 기기 것이다 — 건드리지 않는다
  if (!sub) return;
  if (user) usedBy.set(user.uid, addressOf(sub));
  if (isBack()) return;
  if (user && await removeFromServer(user)) return;
  // 서버에서 못 지웠으면(연결 끊김·로그인 만료·누구였는지 모름) 주소 자체를 없앤다. 서버에 남은 값은 죽은 주소가
  // 되고, 다음 발송 때 푸시 서비스가 404/410 을 돌려주면 크론이 지운다
  // 단, 지금 계정이 바로 이 주소를 쓰다 돌아온 계정이면 남긴다(가 → 나 → 가) — 없애면 그 계정의 밤 8시 알림이
  // 안내 없이 멈춘다. 대신 못 지운 계정의 알림도 이 기기에 올 수 있다(DECISIONS.md 2026-12-25)
  if (usedBy.get(getCurrentUserId()) === addressOf(sub)) return;
  await sub.unsubscribe();
}

// 지금 로그인한 계정이 아니라 **앞 계정**의 토큰으로 보내야 서버가 받아 준다
async function removeFromServer(user) {
  const send = async () => {
    const idToken = await user.getIdToken();
    const r = await fetch("/api/push-sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ uid: user.uid, enabled: false, idToken }),
    });
    return r.ok;
  };
  return Promise.race([send().catch(() => false), new Promise((res) => setTimeout(() => res(false), 8000))]);
}
