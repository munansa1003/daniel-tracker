// 시연 전용(병합 금지 브랜치) — 로그인 없이 눌러 보는 친구 가입 화면(PR #143).
// 정적 껍데기만 돌려준다. 데이터 저장소·인증·다른 API를 읽거나 쓰지 않는다.
// 화면에 보이는 기록은 /demo/demo.js 안의 지어낸 샘플이다.
// /api/ 경로로 둔 이유: 서비스워커의 navigateFallback이 /api/ 를 건너뛰므로
// 앱 셸(로그인 화면)로 가로채이지 않는다.
const HEAD = `<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta name="robots" content="noindex" />
<meta name="theme-color" content="#161513" />
<title>Body Plan 친구 가입 시연</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" />
<style>* { box-sizing: border-box; margin: 0; padding: 0; } body { background: #161513; font-family: 'Pretendard Variable', 'Pretendard', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }`;

// 바깥 틀 — 위의 단추로 세 사람의 화면을 오간다. 한 번 연 화면은 그대로 남아 있어 돌아와도 이어진다.
const SHELL = `<!DOCTYPE html>
<html lang="ko">
<head>
${HEAD}
html, body { height: 100%; overflow: hidden; }
body { display: flex; flex-direction: column; height: 100vh; height: 100dvh; }
nav { display: flex; gap: 6px; padding: 6px 8px; background: #2e2b27; flex: none; }
nav button { flex: 1; min-height: 44px; border: 0; border-radius: 22px; background: transparent; color: #b0a99b; font: inherit; font-size: 13px; cursor: pointer; }
nav button[aria-pressed="true"] { background: #efe9de; color: #161513; font-weight: 600; }
nav #again { flex: none; padding: 0 12px; color: #d4af37; }
main { flex: 1; min-height: 0; position: relative; }
iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
</style>
</head>
<body>
<nav aria-label="시연 화면 고르기">
<button data-v="new">새 친구 가입</button><button data-v="friend">한 달 쓴 친구</button><button data-v="old">기존 프로필</button><button id="again">처음부터</button>
</nav>
<main></main>
<script>
(function () {
  var main = document.querySelector("main"), frames = {}, now;
  var tabs = [].slice.call(document.querySelectorAll("[data-v]"));
  function show(v) {
    now = v;
    if (!frames[v]) { var f = document.createElement("iframe"); f.title = "시연 앱 화면"; f.src = "/api/demo?who=" + v; main.appendChild(f); frames[v] = f; }
    Object.keys(frames).forEach(function (k) { frames[k].style.display = k === v ? "" : "none"; });
    tabs.forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === v)); });
  }
  tabs.forEach(function (b) { b.addEventListener("click", function () { show(b.dataset.v); }); });
  document.getElementById("again").addEventListener("click", function () { frames[now].remove(); delete frames[now]; show(now); });
  var v = new URLSearchParams(location.search).get("v");
  show(["new", "friend", "old"].indexOf(v) >= 0 ? v : "new");
})();
</script>
</body>
</html>`;

const FRAME = `<!DOCTYPE html>
<html lang="ko">
<head>
${HEAD}</style>
</head>
<body>
<div id="root"></div>
<script src="/demo/demo.js?b=143"></script>
</body>
</html>`;

export default function handler(req, res) {
  const inFrame = /[?&]who=/.test(req.url || "");
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  // 앱 화면에서는 서버로 나가는 연결을 브라우저가 막는다
  if (inFrame) res.setHeader("Content-Security-Policy", "connect-src 'none'; form-action 'none'");
  res.status(200).send(inFrame ? FRAME : SHELL);
}
