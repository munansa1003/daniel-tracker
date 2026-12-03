// 시연용 가짜 저장소 — 메모리 안에서만 돈다. 새로고침하면 처음 샘플로 돌아간다.
import { buildSample } from "./sample.js";
const mem = buildSample();
const store = {
  getLocalAll: () => ({ ...mem }),
  getAllData: async () => ({ ...mem }),
  get: async (k) => (k in mem ? mem[k] : null),
  set: async (k, v) => { mem[k] = v; },
  delete: async (k) => { delete mem[k]; },
  migrateFrom: async () => 0,
  flushPendingSync: async () => 0,
};
export default store;
export const MERGEABLE_KEYS = new Set(["bodylog", "body-drafts"]);
export const mergeForFlush = (k, l) => l;
export const mergeMigrated = (k, l, c) => c;
export const getCurrentUserId = () => "demo-user";
export const setUserId = () => {};
export const logout = () => {};
export const getMembership = async () => ({ email: "demo@example.invalid", joinedAt: "2026-01-01T00:00:00.000Z" });
export const joinWithInvite = async () => ({ ok: true });
export const getMigratedMark = () => null;
export const getSharedFoods = async () => [];
export const addSharedFood = async () => [];
export const deleteSharedFood = async () => [];
export const getSharedExercises = async () => [];
export const addSharedExercise = async () => [];
export const listProgressPhotos = async () => [];
export const saveProgressPhoto = async () => {};
export const deleteProgressPhoto = async () => {};
