// 알림 상태 보내기 문지기 — "보낸 내용"과 "지금 내용"을 따로 기억해, 같은 내용은 다시 보내지 않고
// 늦게 끝난 옛 전송이 지금과 다르면 지금 내용을 다시 보내게 한다(#134 재검수 3차 10·4차 4).
//  켬(성공) → 끔(응답 느림) → 켬: 세 번째는 "보낸 내용 = 켬"이라 안 보내는데, 끔이 늦게 성공하면
//  서버는 꺼짐으로 남았다. 끔이 끝났을 때 지금 내용(켬)과 다르면 retry 를 부른다.
export function createPushSyncGate({ send, retry }) {
  let lastSent = null; // 서버에 성공적으로 보낸 내용
  let now = null;      // 화면의 지금 내용
  // 실패·결과 모름 — 서버에 무엇이 남았는지 모르므로 "보낸 내용" 기억을 지워 다음 update 가 꼭 다시 보내게 한다.
  //  켬(성공) → 끔(서버엔 저장됐지만 응답 끊김) → 켬: 예전엔 "보낸 내용 = 켬"이라 안 보내 서버가 꺼짐으로 남았다(#134 Codex P2-1)
  const forget = (sig) => {
    lastSent = null;
    if (now !== sig) retry();
  };
  return {
    update(sig, payload) {
      now = sig;
      if (sig === lastSent) return false;
      Promise.resolve()
        .then(() => send(payload))
        .then((ok) => {
          if (ok !== true) { forget(sig); return; }
          lastSent = sig;
          if (now !== sig) retry();
        })
        .catch(() => forget(sig));
      return true;
    },
  };
}
