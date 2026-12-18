// 복원 보내기 — 키마다 store.set 을 기다리되 20초가 넘으면 실패로 센다(오프라인에서 setDoc 은
// 끝나지 않는다). 동시에 8개씩. 백업에 없는 날 지우기도 같은 방식. (코드 검수 #7)
export const RESTORE_TIMEOUT_MS = 20000;
const RESTORE_CONCURRENCY = 8;
export async function restoreSend(store, writes, staleDays, { timeoutMs = RESTORE_TIMEOUT_MS } = {}) {
  // 성공 = 끝났고 false 가 아님(가짜 store 처럼 undefined 를 돌려줘도 성공). 던지거나 시간 초과면 실패.
  const within = (start) => {
    let t;
    const timer = new Promise((res) => { t = setTimeout(() => res(false), timeoutMs); });
    const job = Promise.resolve().then(start).then((v) => v !== false, () => false);
    return Promise.race([job, timer]).finally(() => clearTimeout(t));
  };
  const run = async (items, fn) => {
    let fail = 0, i = 0;
    const worker = async () => { while (i < items.length) { const it = items[i++]; if (!(await within(() => fn(it)))) fail++; } };
    await Promise.all(Array.from({ length: Math.min(RESTORE_CONCURRENCY, items.length) }, worker));
    return fail;
  };
  const setFail = await run(writes, ([k, v]) => store.set(k, v));
  const delFail = await run(staleDays, (k) => store.delete(`day:${k}`));
  return { setFail, delFail };
}

