// 복원 보내기 — 키마다 store.set 을 기다리되 20초가 넘으면 실패로 센다(오프라인에서 setDoc 은
// 끝나지 않는다). 동시에 8개씩. 백업에 없는 날 지우기도 같은 방식. (코드 검수 #7)
//
// #132 검수 반영:
//  1 복원 시작 뒤에 사용자가 그 키에 새로 적었으면 백업 값으로 덮지(지우지) 않고 건너뛴다.
//    writes 항목 = [키, 값, 순번], staleDays 항목 = 날짜 또는 [날짜, 순번]. 순번은 복원 시작 때
//    store.writeSeq(키) 값이다. 보내기 직전 순번이 달라졌으면 그 사이 새 쓰기가 있었다.
//  6 시간 초과가 3번 이어지면(통신 끊김) 새로 보내기를 멈추고 남은 건수를 돌려준다 — 예전에는 20초씩
//    쌓여 80건이면 몇 분을 아무 표시 없이 기다렸다. 남은 키는 재전송 목록에 있어 다음 시작에 보낸다.
//  onProgress(done, total) 로 진행을 알린다.
//
// #132 재검수 2차:
//  5 멈춰서 시도도 못 한 "지우기"는 지우기 실패로 센다 — 지우기는 재전송 목록에 없어 자동으로 다시 되지 않는다.
//    unsent 는 이제 "저장"만 센다(재전송 목록에 있어 다음 시작에 보냄).
//  6 멈춘 순간 이미 기다리던 요청도 더 기다리지 않는다 — 예전에는 그 요청들의 20초를 한 번 더 기다려 약 40초가 걸렸다.
export const RESTORE_TIMEOUT_MS = 20000;
const RESTORE_CONCURRENCY = 8;
const MAX_TIMEOUT_STREAK = 3;
const SKIP = Symbol("skip");
const TIMEOUT = Symbol("timeout");
const STOPPED = Symbol("stopped");

export async function restoreSend(store, writes, staleDays, { timeoutMs = RESTORE_TIMEOUT_MS, onProgress } = {}) {
  // 결과: true(성공) | false(실패) | SKIP | TIMEOUT. 성공 = 끝났고 false 가 아님(가짜 store 처럼 undefined 도 성공).
  let stopNow;
  const stopSignal = new Promise((res) => { stopNow = () => res(STOPPED); });
  const within = (start) => {
    let t;
    const timer = new Promise((res) => { t = setTimeout(() => res(TIMEOUT), timeoutMs); });
    const job = Promise.resolve().then(start).then((v) => (v === SKIP ? SKIP : v !== false), () => false);
    return Promise.race([job, timer, stopSignal]).finally(() => clearTimeout(t));
  };
  const total = writes.length + staleDays.length;
  let done = 0, streak = 0, stopped = false;
  const tick = () => { done++; if (onProgress) { try { onProgress(done, total); } catch { /* 표시 실패 무시 */ } } };
  const run = async (items, fn) => {
    let fail = 0, skipped = 0, unsent = 0, i = 0;
    const worker = async () => {
      while (i < items.length) {
        const it = items[i++];
        if (stopped) { unsent++; tick(); continue; }
        const r = await within(() => fn(it));
        if (r === SKIP) { skipped++; streak = 0; }
        else if (r === STOPPED) unsent++;
        else if (r === TIMEOUT) { fail++; if (++streak >= MAX_TIMEOUT_STREAK && !stopped) { stopped = true; stopNow(); } }
        else if (r === true) streak = 0;
        else { fail++; streak = 0; }
        tick();
      }
    };
    await Promise.all(Array.from({ length: Math.min(RESTORE_CONCURRENCY, items.length) }, worker));
    return { fail, skipped, unsent };
  };
  const changedSince = (key, seq) =>
    seq !== undefined && typeof store.writeSeq === "function" && store.writeSeq(key) !== seq;
  const sets = await run(writes, ([k, v, seq]) => (changedSince(k, seq) ? SKIP : store.set(k, v)));
  const dels = await run(staleDays, (item) => {
    const [d, seq] = Array.isArray(item) ? item : [item, undefined];
    const key = `day:${d}`;
    return changedSince(key, seq) ? SKIP : store.delete(key);
  });
  return {
    setFail: sets.fail, delFail: dels.fail + dels.unsent,
    skipped: sets.skipped + dels.skipped,
    unsent: sets.unsent,
    stopped,
  };
}
