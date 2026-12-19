// 전체 조회 결과에 "조회를 시작한 뒤 화면이 저장한 키"의 폰 값을 덮어 넣는다(#131 Codex 3).
// 서버 값(조회 시작 무렵 것)으로 되돌리면 방금 적은 끼니가 화면에서 사라지고, 다음 저장이 서버에서도 지웠다.
// 서버에 아직 없던 키(오늘 첫 끼니 등)도 본다 — 서버 목록만 보면 그날이 화면에서 통째로 빠졌다(Codex 재확인).
export function keepLocalWritten(remote, local, writtenSince) {
  if (!remote || !local || typeof writtenSince !== "function") return remote;
  for (const k of new Set([...Object.keys(remote), ...Object.keys(local)])) {
    if (writtenSince(k) && local[k] !== undefined) remote[k] = local[k];
  }
  return remote;
}
