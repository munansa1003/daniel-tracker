// 앱 코드의 localStorage 는 묶을 때 이 메모리 저장소로 바뀐다(vite.config.js 의 define) — 기기에 아무것도 안 남는다.
const m = new Map();
globalThis.__bpDemoStorage = {
  get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null,
  getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); },
  removeItem: (k) => { m.delete(k); }, clear: () => m.clear(),
};
// 서버로 나가는 요청도 막는다(페이지의 CSP connect-src 'none' 과 이중 잠금)
const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
window.fetch = async (url) => (String(url).includes("/api/import-inbox") ? reply(200, { entries: [] }) : reply(503, { error: "시연 화면이라 서버에 연결하지 않아요" }));
