# R1 홈 시연 소스 (병합 금지 브랜치 전용)

`/api/demo` 에서 보이는 R1(공용 부품 + 홈 + 탭 메뉴) 전/후 시연의 원본이다.
`public/demo/demo.js` 는 이 폴더를 미리 묶은 결과물이다.

- `full.jsx` — 전/후 전환 껍데기. `/api/` 로 가는 요청을 모두 막는다.
  - 전 = main(`efbcf5c`)의 실제 앱, 후 = 이 브랜치의 실제 앱. 주소 끝 `?v=before` 로 전부터 열 수 있다.
- `mock/` — 가짜 인증·저장소·지어낸 샘플 데이터. 메모리 안에서만 돌고 서버와 통신하지 않는다(PR #111 것을 그대로 쓰고 컨디션 하나만 더함).
- 실데이터·Firestore·다른 API는 읽지도 쓰지도 않는다.

묶는 법(저장소 루트에서):

```
cp -r docs/design/demo-src-r1 pv
git worktree add /tmp/main-src efbcf5c && mkdir -p pv/before && cp -r /tmp/main-src/src pv/before/src
npx vite build -c pv/vite.config.js && cp pv/out/demo.js public/demo/demo.js
rm -rf pv   # pv/before 안의 옛 테스트가 vitest에 잡히지 않도록 반드시 지운다
```
