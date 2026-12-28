# 친구 가입 화면 시연 소스 (병합 금지 브랜치 전용)

`/api/demo` 에서 로그인 없이 열리는 시연의 원본. `public/demo/demo.js` 는 이 폴더를 미리 묶은 결과물이다.

- 화면과 계산은 PR #143 의 `src/App.jsx` 를 **그대로** 부른다. 로그인·저장소·알림 모듈만 가짜로 바꿔 끼운다.
- `?v=new|friend|old` = 이제 가입하는 친구 · 한 달 쓴 친구 · 기존 프로필.
- `sample.js` 는 전부 지어낸 샘플이다. 적은 것은 화면 메모리에만 있고 새로 고치면 사라진다. 서버 요청은 CSP 와 코드로 이중으로 막는다.

`page/` 는 같은 시연을 Vercel 밖 비공개 페이지로 올릴 때 쓴 껍데기다(`demo.js` 를 옆에 두고 연다).

묶는 법(저장소 루트에서): `npx vite build -c docs/design/demo-src-friend/vite.config.js`
