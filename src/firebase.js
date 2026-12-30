import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { initializeAppCheck, ReCaptchaV3Provider } from "firebase/app-check";

const firebaseConfig = {
  apiKey: "AIzaSyDnY73MnZviHLP1W-hE7fsamOqL35lpyRc",
  authDomain: "daniel-tracker-cb781.firebaseapp.com",
  projectId: "daniel-tracker-cb781",
  storageBucket: "daniel-tracker-cb781.firebasestorage.app",
  messagingSenderId: "418220594110",
  appId: "1:418220594110:web:9304a8af3673a917939fef"
};

const app = initializeApp(firebaseConfig);

// App Check (reCAPTCHA v3) — 외부 SDK 직접 호출 차단
// 환경변수 VITE_RECAPTCHA_SITE_KEY가 빌드 시 주입되어야 활성화됨
const RECAPTCHA_SITE_KEY = import.meta.env.VITE_RECAPTCHA_SITE_KEY;

// 개발 환경에선 디버그 토큰 활성화 (브라우저 콘솔에 토큰 출력 → Firebase 콘솔에 등록)
if (import.meta.env.DEV) {
  self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
}

// 서버가 사용자 대신 Firestore를 읽을 때(초대 확인, #135 교차 검수 3) 이 앱의 App Check 토큰을 함께 보낸다
// (콘솔에서 Firestore 의 App Check 시행을 켜면 토큰 없는 요청은 거절된다) — 그래서 인스턴스를 내보낸다. 키가 없으면 null.
export let appCheck = null;
if (RECAPTCHA_SITE_KEY) {
  try {
    appCheck = initializeAppCheck(app, {
      provider: new ReCaptchaV3Provider(RECAPTCHA_SITE_KEY),
      isTokenAutoRefreshEnabled: true,
    });
  } catch (e) {
    console.error("App Check init failed:", e);
  }
} else if (import.meta.env.PROD) {
  console.warn("VITE_RECAPTCHA_SITE_KEY not set — App Check disabled");
}

export const db = getFirestore(app);
// Firebase Auth (경로 B: 프로필 선택 → 진짜 로그인). 세션은 기본 indexedDB 지속 —
// 오프라인 재시작 시에도 onAuthStateChanged가 저장된 사용자를 복원한다.
export const auth = getAuth(app);
