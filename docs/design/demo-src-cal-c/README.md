# 달력 C안 전/후 시연 소스 (병합 금지 브랜치 전용)

`/api/demo` 에서 보이는 전/후 페이지의 원본. `public/demo/demo.js` 는 이 폴더를 미리 묶은 결과물이다. `?v=now|c` 로 원하는 쪽부터 연다.

- "전"은 PR #119 시연의 "지금" 칸(main `b6865d6` 모양 그대로)을 가져왔다.
- "후"는 구현 PR의 실제 부품 `src/components/CalendarSheet.jsx`(AppHeader·CalendarSheet·calDay)를 그대로 부른다.
- `sample.js` 는 지어낸 샘플이고 `/api/` 요청은 모두 막는다.

묶는 법(저장소 루트에서): `npx vite build -c docs/design/demo-src-cal-c/vite.config.js`
