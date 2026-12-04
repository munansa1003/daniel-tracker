// 시연 전용(병합 금지 브랜치) — 로그인 없이 보는 달력·머리줄 새 모양 컨셉 페이지.
// 정적 껍데기만 돌려준다. 데이터 저장소·인증·다른 API를 읽거나 쓰지 않는다.
// 화면에 보이는 숫자는 /demo/demo.js 안의 지어낸 샘플이다.
// /api/ 경로로 둔 이유: 서비스워커의 navigateFallback이 /api/ 를 건너뛰므로
// 앱 셸(로그인 화면)로 가로채이지 않는다.
const HTML = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta name="robots" content="noindex" />
<meta name="theme-color" content="#161513" />
<title>Body Plan 달력 C안 전/후</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" />
<style>* { box-sizing: border-box; } body { margin: 0; background: #161513; font-family: 'Pretendard', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }</style>
</head>
<body>
<div id="root"></div>
<script src="/demo/demo.js"></script>
</body>
</html>`;

export default function handler(req, res) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  res.status(200).send(HTML);
}
