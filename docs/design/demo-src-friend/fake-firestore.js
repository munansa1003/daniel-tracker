// 시연용 가짜 저장소 — 이 화면의 메모리에만 적는다. 새로 고치면 처음 샘플로 돌아간다.
const docs = new Map();
const copy = (v) => JSON.parse(JSON.stringify(v));
export const seed = (path, v) => docs.set(path, copy(v));
const snap = (path) => ({ id: path.split("/").pop(), exists: () => docs.has(path), data: () => (docs.has(path) ? copy(docs.get(path)) : undefined), metadata: { fromCache: false } });
export const doc = (_db, ...p) => p.join("/");
export const collection = (_db, ...p) => p.join("/");
export const getDoc = async (path) => snap(path);
export const setDoc = async (path, v) => { docs.set(path, copy(v)); };
export const deleteDoc = async (path) => { docs.delete(path); };
export const getDocs = async (path) => {
  const list = [...docs.keys()].filter((k) => k.startsWith(path + "/") && !k.slice(path.length + 1).includes("/")).map(snap);
  return { docs: list, forEach: (fn) => list.forEach(fn), empty: !list.length, size: list.length, metadata: { fromCache: false } };
};
export const runTransaction = async (_db, fn) => fn({ get: getDoc, set: (path, v) => { docs.set(path, copy(v)); }, delete: (path) => { docs.delete(path); } });
