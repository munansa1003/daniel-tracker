// new = 이제 가입하는 친구 · friend = 한 달 쓴 친구 · old = 지금까지의 프로필
const q = document.documentElement.dataset.who || new URLSearchParams(window.location.search).get("who");
export const WHO = ["new", "friend", "old"].includes(q) ? q : "new";
