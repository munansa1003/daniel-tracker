# 시연 페이지 소스 (병합 금지 브랜치 전용)

`/api/demo` 에서 보이는 전/후 시연의 원본이다. `public/demo/demo.js` 는 이 폴더를 미리 묶은 결과물이다.

- `full.jsx` — 전/후 전환 껍데기. `/api/` 로 가는 요청을 모두 막는다.
- `mock/` — 가짜 인증·저장소·샘플 데이터. 메모리 안에서만 돌고 서버와 통신하지 않는다.
- `HomeAfter.jsx` — 홈 화면에 다듬기 9단계를 전부 적용한 예시(디자인 참고용).
- "전" 화면은 `src/App.jsx` 를 그대로 쓰되 `auth.js`·`store.js` 만 `mock/` 으로 바꿔 묶는다.

묶는 법(저장소 루트에서, 이 폴더를 `pv/` 로 복사한 뒤): `npx vite build -c pv/vite.full.config.js`
