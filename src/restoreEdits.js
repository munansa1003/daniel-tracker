// 끊긴 복원 위에 새로 적은 기록 가려내기(순수 함수, restore-offline-edit.test.jsx)
//
// 복원이 중간에 끊긴 폰에는 "백업의 옛 값"이 남아 있고, 사용자는 그 위에 새 끼니를 적는다. 통째로 보내면 옛 값이
// 다른 기기의 새 기록을 덮고(#132), 통째로 버리면 새 끼니가 사라진다. 그래서 문서를 항목으로 나눠
// **내가 손댄 항목만** 기억했다가, 보낼 때 그 항목은 내 값으로·나머지는 서버 값으로 합친다.
//
// 항목 = 하루 기록의 음식·운동 한 줄, 체성분 하루, 초안 하루, 직접 추가 음식 하나, 목표·프로필의 한 칸.
// 손댄 표시 = { 항목 이름: [손대기 전 모습(JSON) …] } — 지운 항목은 서버의 것이 "내가 본 그 모습"일 때만 지운다.

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
// 칸 순서와 상관없는 JSON — 서버가 칸 순서를 바꿔 저장해도 같은 것으로 본다
export const stableJson = (v) => (isObj(v)
  ? "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + stableJson(v[k])).join(",") + "}"
  : Array.isArray(v) ? "[" + v.map(stableJson).join(",") + "]" : String(JSON.stringify(v)));
export const dayItemId = (m) => (m && m.ts != null ? `${m.n ?? m.name ?? ""}|${m.ts}` : stableJson(m));

const DAY_LISTS = ["meals", "exercises"];
const listId = (key, x) => {
  if (key === "bodylog") return x && typeof x.date === "string" ? x.date : stableJson(x);
  if (key.startsWith("custom-")) return ((x && x.n) || "").trim().toLowerCase() || stableJson(x);
  return dayItemId(x);
};

// 값 → 항목 목록 Map(이름 → { list, value }). list = 목록 이름("" 은 문서 자체가 목록), null = 문서의 한 칸.
// 같은 이름이 여러 개면 #2, #3 … 으로 센다.
function partsOf(key, value) {
  const out = new Map();
  const addList = (list, arr) => {
    const seen = new Map();
    for (const x of arr) {
      const id = listId(key, x);
      const n = (seen.get(id) || 0) + 1;
      seen.set(id, n);
      out.set(`${list}/${id}${n > 1 ? "#" + n : ""}`, { list, value: x });
    }
  };
  if (Array.isArray(value)) addList("", value);
  else if (isObj(value)) {
    for (const [f, v] of Object.entries(value)) {
      if (key.startsWith("day:") && DAY_LISTS.includes(f)) addList(f, Array.isArray(v) ? v : []);
      else out.set("." + f, { list: null, field: f, value: v });
    }
  }
  return out;
}

// prev(화면이 갖고 있던 값) → next(새로 저장하는 값)에서 손댄 항목을 edits 에 더한 새 표시
export function noteEdits(key, prev, next, edits = {}) {
  const a = partsOf(key, prev), b = partsOf(key, next);
  const out = { ...edits };
  for (const id of new Set([...a.keys(), ...b.keys()])) {
    const before = a.has(id) ? stableJson(a.get(id).value) : null;
    const after = b.has(id) ? stableJson(b.get(id).value) : null;
    if (before === after) continue;
    const seen = Object.prototype.hasOwnProperty.call(out, id) ? out[id] : [];
    out[id] = before === null || seen.includes(before) ? seen : [...seen, before];
  }
  return out;
}

/* 서버 값과 합치기 — 손댄 항목은 이 기기, 나머지는 서버. 이 기기에만 있는 항목은 남긴다(기록을 잃지 않는 쪽).
   pick(이 기기 항목, 서버 항목, 칸 이름): 둘 다 있는 손댄 항목을 고르는 규칙(체성분·초안의 "사람 손이 이긴다" 등). */
export function mergeEdits(key, local, remote, edits, pick = (l) => l) {
  if (remote === undefined || remote === null) return local;
  if (Array.isArray(local) !== Array.isArray(remote) || isObj(local) !== isObj(remote)) return local;
  const l = partsOf(key, local), r = partsOf(key, remote);
  const touched = (id) => Object.prototype.hasOwnProperty.call(edits, id);
  const kept = [];
  for (const [id, part] of r) {
    if (!touched(id)) kept.push(part);
    else if (l.has(id)) kept.push({ ...part, value: pick(l.get(id).value, part.value, part.field) });
    else if (!edits[id].includes(stableJson(part.value))) kept.push(part); // 지웠지만 그 사이 다른 기기가 고쳤다
  }
  for (const [id, part] of l) if (!r.has(id)) kept.push(part);
  if (Array.isArray(local)) {
    const arr = kept.map((p) => p.value);
    return key === "bodylog" ? arr.sort((x, y) => String(x?.date).localeCompare(String(y?.date))) : arr;
  }
  if (!isObj(local)) return local;
  const out = key.startsWith("day:") ? { meals: [], exercises: [] } : {};
  for (const p of kept) { if (p.list === null) out[p.field] = p.value; else out[p.list].push(p.value); }
  return out;
}
