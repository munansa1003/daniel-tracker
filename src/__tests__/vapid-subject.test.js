// VAPID subject 기본값 — 공개 저장소에서 실제 메일 주소를 뺀 변경을 고정한다.
//
// 푸시 서비스는 JWT의 sub(연락처)가 mailto: 또는 https: URL이 아니면 거절한다
// (RFC 8292 §2.1, Apple 문서의 BadJwtToken). 기본값이 이 형식을 벗어나면 환경변수가 없는
// 배포에서 크론 푸시가 전부 실패하므로, 진짜 web-push 라이브러리로 JWT를 만들어 본다.
import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Buffer } from "node:buffer";
import webpush from "web-push";
import { DEFAULT_VAPID_SUBJECT } from "../../api/cron-reminders.js";

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");

describe("VAPID subject 기본값", () => {
  afterEach(() => vi.restoreAllMocks());

  it("운영 앱의 https 주소다 (localhost 아님)", () => {
    const u = new URL(DEFAULT_VAPID_SUBJECT);
    expect(u.protocol).toBe("https:");
    expect(u.hostname).toBe("daniel-tracker.vercel.app");
  });

  it("진짜 web-push가 이 값으로 Apple용 VAPID 헤더를 만든다 (형식 검사 통과·경고 없음)", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { publicKey, privateKey } = webpush.generateVAPIDKeys();
    const headers = webpush.getVapidHeaders(
      "https://web.push.apple.com", DEFAULT_VAPID_SUBJECT, publicKey, privateKey, "aes128gcm",
    );
    expect(headers.Authorization).toMatch(/^vapid t=/);
    const jwt = headers.Authorization.slice("vapid t=".length).split(",")[0];
    const payload = JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString("utf8"));
    expect(payload.sub).toBe(DEFAULT_VAPID_SUBJECT);
    expect(payload.aud).toBe("https://web.push.apple.com");
    expect(warn).not.toHaveBeenCalled();
  });

  it("크론 파일에 메일 주소(기본값 등)가 다시 들어오지 않는다", () => {
    expect(read("../../api/cron-reminders.js")).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
  });
});
