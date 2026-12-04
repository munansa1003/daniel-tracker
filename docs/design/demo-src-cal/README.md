# 달력·머리줄 컨셉 시연 소스 (병합 금지 브랜치 전용)

`/api/demo` 에서 보이는 달력·머리줄 새 모양 컨셉(지금 · A · B · C · D)의 원본이다.
`public/demo/demo.js` 는 이 폴더를 미리 묶은 결과물이다. 주소 끝 `?v=a|b|c|d|now` 로 원하는 안부터 열 수 있다.

- `cal.jsx` — 컨셉 껍데기. 판정(적정/초과·휴식일·목표)은 `src/utils.js` 의 실제 함수를 그대로 부르고, `/api/` 요청은 모두 막는다.
- `sample.js` — 지어낸 샘플 70일치. 실데이터·Firestore·다른 API는 읽지도 쓰지도 않는다.
- "지금" 칸은 main(`b6865d6`) `src/App.jsx` 의 머리줄·링 캘린더를 모양 그대로 옮긴 것이다.
- B의 "이 달 평균" 링은 시연용 표시 계산이다(구현하게 되면 순수 함수 + 검사로 따로 만든다).

묶는 법(저장소 루트에서):

```
npx vite build -c docs/design/demo-src-cal/vite.config.js
```
