// client.ts — API client for the local Beso backend.
// The mobile app talks to the same REST API as the parent dashboard
// (server/), so parent and dashboard always see the same data.
//
// Configure in .env (git-ignored):
//   EXPO_PUBLIC_API_URL=http://localhost:3000
// On a real phone, localhost is the phone itself — point it at the Mac
// running the server instead, e.g. http://192.168.1.10:3000
// (the Mac's LAN address; the server binds 127.0.0.1 by default, so set
// HOST=0.0.0.0 in server/.env only on a trusted home network).
//
// Auth tokens are kept in SecureStore, never in plain AsyncStorage.
// The Supabase client is NOT used here; this is the local backend.
// When Shaun moves to production, the same endpoint shapes map onto
// Supabase (see src/backend/README.md) — the schema.sql version of
// the schema is unchanged.

import * as SecureStore from 'expo-secure-store';
import type { BroadPlace, Child, WatchWordAlert } from '../lib/types';
import type { ChildRow, PairingCodeRow, PlaceRow, RuleRow, WatchWordRow } from './api';

const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000').replace(/\/$/, '');
const TOKEN_KEY = 'cnc_api_token';

export async function setToken(token: string | null): Promise<void> {
  if (token) await SecureStore.setItemAsync(TOKEN_KEY, token);
  else await SecureStore.deleteItemAsync(TOKEN_KEY);
}

export async function getToken(): Promise<string | null> {
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function requestWithToken<T>(path: string, token: string | null, opts: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(opts.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error || `Request failed (${res.status})`);
  return data as T;
}

/** Parent-token request (dashboard-shaped endpoints). */
async function request<T>(path: string, opts: RequestInit = {}): Promise<T> {
  return requestWithToken<T>(path, await getToken(), opts);
}

/** Child device-token request (the /api/child/* endpoints). The
 *  device token is issued at pairing and stored separately — a
 *  child's phone never holds a parent token. */
async function childRequest<T>(path: string, opts: RequestInit = {}): Promise<T> {
  return requestWithToken<T>(path, await getDeviceToken(), opts);
}

const get = <T>(path: string) => request<T>(path);
const post = <T>(path: string, body: unknown = {}) =>
  request<T>(path, { method: 'POST', body: JSON.stringify(body) });
const patch = <T>(path: string, body: unknown) =>
  request<T>(path, { method: 'PATCH', body: JSON.stringify(body) });
const del = <T>(path: string) => request<T>(path, { method: 'DELETE' });

// ---------------------------------------------------------------- auth
export interface AuthResult {
  token: string;
  expiresAt: string;
  parent: { id: string; email: string };
  family: { id: string; name: string };
}

export async function signup(email: string, password: string, familyName?: string): Promise<AuthResult> {
  const result = await post<AuthResult>('/api/auth/signup', { email, password, familyName });
  await setToken(result.token);
  return result;
}

export async function login(email: string, password: string): Promise<AuthResult> {
  const result = await post<AuthResult>('/api/auth/login', { email, password });
  await setToken(result.token);
  return result;
}

export async function logout(): Promise<void> {
  try { await post('/api/auth/logout'); } finally { await setToken(null); }
}

export async function health(): Promise<{ ok: boolean }> {
  return get('/api/health');
}

// ---------------------------------------------------------------- families & children
export async function listChildren(): Promise<ChildRow[]> {
  return get('/api/children');
}

export interface ChildDetail extends ChildRow {
  usageToday: { appName: string; category: string; minutesToday: number; limitMinutes: number | null; lastUsed: string }[];
  totalMinutesToday: number;
  latestArrival: { placeName: string; placeAddress: string; arrivedAt: string } | null;
  unacknowledgedAlerts: number;
}

export async function getChild(id: string): Promise<ChildDetail> {
  return get(`/api/children/${id}`);
}

export async function addChild(input: {
  name: string; age: number; device: Child['device']; dailyLimitMinutes?: number;
}): Promise<ChildRow> {
  return post('/api/children', input);
}

export async function updateChild(
  id: string,
  input: Partial<Pick<Child, 'name' | 'age' | 'device' | 'dailyLimitMinutes' | 'internetOn' | 'downtimeStart' | 'downtimeEnd'>>,
): Promise<ChildRow> {
  return patch(`/api/children/${id}`, input);
}

/** Two-tap remove in the UI; this is the second tap. */
export async function removeChild(id: string): Promise<{ ok: boolean }> {
  return del(`/api/children/${id}`);
}

// ---------------------------------------------------------------- rules
export async function listRules(childId: string): Promise<RuleRow[]> {
  return get(`/api/children/${childId}/rules`);
}

export async function addRule(
  childId: string,
  input: { appName?: string; appToken?: string; androidPackage?: string; limitMinutes?: number | null; blocked?: boolean },
): Promise<RuleRow> {
  return post(`/api/children/${childId}/rules`, input);
}

export async function updateRule(id: string, input: { limitMinutes?: number | null; blocked?: boolean; appName?: string }): Promise<{ ok: boolean }> {
  return patch(`/api/rules/${id}`, input);
}

export async function deleteRule(id: string): Promise<{ ok: boolean }> {
  return del(`/api/rules/${id}`);
}

// ---------------------------------------------------------------- alerts
// Notification-only: { word, childId, time, broadPlace, tier, groupId }.
// The server rejects any message text / sender / recipient fields.
export async function createAlert(input: {
  childId: string; word: string; broadPlace: BroadPlace;
  tier: 'red' | 'amber'; groupId: string; time?: string;
}): Promise<WatchWordAlert> {
  return post('/api/alerts', input);
}

export async function listAlerts(params?: { childId?: string; acknowledged?: boolean; tier?: string }): Promise<WatchWordAlert[]> {
  const q = new URLSearchParams();
  if (params?.childId) q.set('childId', params.childId);
  if (params?.acknowledged !== undefined) q.set('acknowledged', String(params.acknowledged));
  if (params?.tier) q.set('tier', params.tier);
  const suffix = q.toString() ? `?${q}` : '';
  return get(`/api/alerts${suffix}`);
}

export async function acknowledgeAlert(id: string): Promise<WatchWordAlert> {
  return post(`/api/alerts/${id}/acknowledge`);
}

export async function deleteAlert(id: string): Promise<{ ok: boolean }> {
  // Permanent — the alert leaves the list and the badge count.
  return del(`/api/alerts/${id}`);
}

export async function deleteArrival(id: string): Promise<{ ok: boolean }> {
  // Same for an arrival notice on the Alerts tab.
  return del(`/api/arrivals/${id}`);
}

// ---------------------------------------------------------------- parent messages
// Parent-written messages to a child. Status: sent -> delivered -> read.
// The child's app fetches them (marks delivered) and the child tapping
// "Got it" marks them read — that tap is the read receipt.
export interface ParentMessage {
  id: string; childId: string; text: string; status: 'sent' | 'delivered' | 'read';
  createdAt: string; deliveredAt: string | null; readAt: string | null;
}

export async function sendMessage(childId: string, text: string): Promise<ParentMessage> {
  return post(`/api/children/${childId}/messages`, { text });
}

export async function listMessages(childId: string): Promise<ParentMessage[]> {
  return get(`/api/children/${childId}/messages`);
}

/** Child side: fetch my messages (marks them delivered). Uses the device token. */
export async function fetchMyMessages(): Promise<ParentMessage[]> {
  return childRequest<ParentMessage[]>('/api/child/messages');
}

export async function markMessageRead(childId: string, messageId: string): Promise<ParentMessage> {
  // The child's "Got it" tap, with the device token. Falls back to a
  // parent token only for the dashboard's labelled demo preview.
  const deviceToken = await getDeviceToken();
  if (deviceToken) {
    return requestWithToken<ParentMessage>(
      `/api/children/${childId}/messages/${messageId}/read`,
      deviceToken,
      { method: 'POST', body: JSON.stringify({}) },
    );
  }
  return post(`/api/children/${childId}/messages/${messageId}/read`);
}

// ---------------------------------------------------------------- help
// "I need help" (Shaun, 2026-12-22). The record is ONLY which child
// and when — no message content is sent or stored. Permanent, like
// alerts and arrivals; the parent sees it at the top of Alerts.
export interface HelpRequest {
  id: string;
  childId: string;
  childName?: string;
  createdAt: string;
}

/** Child side: tell my parent I need help. Uses the device token.
 *  Resolves only when the server has recorded it, so the help screen
 *  can honestly say "Your parent has been told". */
export async function requestHelp(): Promise<{ ok: boolean } & HelpRequest> {
  return childRequest('/api/child/help', { method: 'POST', body: JSON.stringify({}) });
}

/** Parent side: help requests for my family, newest first. */
export async function listHelpRequests(): Promise<HelpRequest[]> {
  return get('/api/help-requests');
}

// ---------------------------------------------------------------- test tools
// TEST ONLY (Shaun, 2026-12-22): clearly-labelled simulation that
// stands in for real on-device monitoring, which is still stubbed.
// Nothing here watches a real app. Simulated text is checked on
// the server and never stored; the response never reveals which
// watch word matched (the list is confidential from the child).
export interface ChildAppToday {
  appName: string;
  limitMinutes: number | null;
  usedMinutes: number;
  blocked: boolean;
}

/** Child side (test): my apps today with limits and simulated use. */
export async function fetchMyApps(): Promise<{ date: string; apps: ChildAppToday[] }> {
  return childRequest('/api/child/apps');
}

/** Child side (test): pretend I typed this. Neutral result only. */
export async function simulateTyping(text: string): Promise<{ ok: boolean; matched: boolean; count: number }> {
  return childRequest('/api/child/simulate-typing', { method: 'POST', body: JSON.stringify({ text }) });
}

/** Child side (test): pretend I used an app for N more minutes. */
export async function simulateUsage(appName: string, minutes: number): Promise<{
  ok: boolean; appName: string; usedMinutes: number;
  limitMinutes: number | null; overLimit: boolean; limitAlertCreated: boolean;
}> {
  return childRequest('/api/child/simulate-usage', { method: 'POST', body: JSON.stringify({ appName, minutes }) });
}

export interface LimitAlert {
  id: string;
  childId: string;
  childName?: string;
  appName: string;
  limitMinutes: number;
  usedMinutes: number;
  createdAt: string;
}

/** Parent side: time-limit alerts for my family, newest first. */
export async function listLimitAlerts(): Promise<LimitAlert[]> {
  return get('/api/limit-alerts');
}

// ---------------------------------------------------------------- watch words
export async function listWatchWords(): Promise<WatchWordRow[]> {
  return get('/api/watch-words');
}

export async function addWatchWord(word: string, groupId: string, tier: 'red' | 'amber'): Promise<WatchWordRow> {
  return post('/api/watch-words', { word, groupId, tier });
}

export async function setWatchWordEnabled(id: string, enabled: boolean): Promise<WatchWordRow> {
  return patch(`/api/watch-words/${id}`, { enabled });
}

export async function updateWatchWord(
  id: string,
  input: { word?: string; groupId?: string; tier?: 'red' | 'amber'; enabled?: boolean },
): Promise<WatchWordRow> {
  return patch(`/api/watch-words/${id}`, input);
}

export async function removeWatchWord(id: string): Promise<{ ok: boolean }> {
  return del(`/api/watch-words/${id}`);
}

export async function restoreDefaultWatchWords(groupId?: string): Promise<{ ok: boolean; restored: number }> {
  return post('/api/watch-words/restore-defaults', { groupId });
}

// ---------------------------------------------------------------- places & locations
export async function listPlaces(childId: string): Promise<PlaceRow[]> {
  return get(`/api/children/${childId}/places`);
}

export async function addPlace(
  childId: string,
  input: { name: string; address: string; radiusMetres?: number },
): Promise<PlaceRow> {
  return post(`/api/children/${childId}/places`, input);
}

export async function deletePlace(id: string): Promise<{ ok: boolean }> {
  return del(`/api/places/${id}`);
}

export async function updatePlace(
  id: string,
  input: { name?: string; address?: string; radiusMetres?: number },
): Promise<PlaceRow> {
  // Fix a safe place's name, address or radius without deleting it
  // (and losing its arrival history). A changed address is looked up
  // again in the background so arrival alerts keep working.
  return patch(`/api/places/${id}`, input);
}

/** Child side: see my safe places. Read-only — there is no child
 *  endpoint that can add, change or delete a place; only a parent
 *  token can call addPlace / deletePlace above. */
export async function fetchMyPlaces(): Promise<PlaceRow[]> {
  return childRequest<PlaceRow[]>('/api/child/places');
}

export async function reportLocation(childId: string, latitude: number, longitude: number): Promise<{ ok: boolean }> {
  // Called with the child's device token (issued at pairing) or a parent token.
  // The server checks the position against the child's safe places in
  // the background and records an arrival if the child has just got
  // to one — the parent is notified, and no coordinates are shown.
  return post(`/api/children/${childId}/locations`, { latitude, longitude });
}

// ---------------------------------------------------------------- arrivals
// When a child gets to any nominated safe place, the parent is notified.
export interface Arrival {
  id: string;
  childId: string;
  childName: string;
  placeId: string;
  placeName: string;
  placeAddress: string;
  arrivedAt: string;
}

export async function listArrivals(childId?: string): Promise<Arrival[]> {
  return get(childId ? `/api/arrivals?childId=${childId}` : '/api/arrivals');
}

export async function latestLocation(childId: string): Promise<{ latitude: number; longitude: number; recordedAt: string } | null> {
  return get(`/api/children/${childId}/location/latest`);
}

export async function removeAppFromToday(childId: string, appName: string): Promise<{ ok: boolean; removed: boolean }> {
  // Removes the app from the child's Today list and from Per-app
  // rules as well, so the two lists stay in sync. To block an app
  // without removing it, use the Block button on its rule instead.
  return post(`/api/children/${childId}/usage/remove`, { appName });
}

export async function setAppLimit(childId: string, appName: string, limitMinutes: number): Promise<{ ok: boolean; limitMinutes: number }> {
  // + / − in the Today list, in 5-minute steps. Sets the time allowed
  // on that app (0 = no time allowed).
  return post(`/api/children/${childId}/usage/limit`, { appName, limitMinutes });
}

export async function resetLimits(childId: string): Promise<{ ok: boolean; dailyLimitMinutes: number; youTubeLimitMinutes: number }> {
  // Reset limits button: daily limit back to 180 minutes (3 hours),
  // YouTube to 60 minutes allowed, every other app unlimited and
  // unblocked. Today's usage figures are left alone.
  return post(`/api/children/${childId}/usage/reset-limits`, {});
}

export async function saveAppOrder(childId: string, order: string[]): Promise<{ ok: boolean; order: string[] }> {
  // The parent's own order for the app list: hold an app and move it
  // up or down. The live app uses a press-and-hold drag list and
  // sends the whole list in its new order to this endpoint; the
  // Today list is then shown in that order.
  return post(`/api/children/${childId}/app-order`, { order });
}

// ---------------------------------------------------------------- usage
export async function usageToday(childId: string, date?: string): Promise<{
  date: string; totalMinutes: number;
  apps: { appName: string; category: string; minutesToday: number; limitMinutes: number | null }[];
}> {
  return get(`/api/children/${childId}/usage${date ? `?date=${date}` : ''}`);
}

export async function usageWeek(childId: string): Promise<{ date: string; totalMinutes: number }[]> {
  return get(`/api/children/${childId}/usage/week`);
}

export async function reportUsage(
  childId: string,
  input: { appName: string; category?: string; minutesToday: number; limitMinutes?: number | null; date?: string },
): Promise<{ ok: boolean }> {
  return post(`/api/children/${childId}/usage`, input);
}

// ---------------------------------------------------------------- pairing
export interface PairingGenerated {
  pairingId: string; childId: string; code: string; formattedCode: string;
  expiresAt: string; attemptsAllowed: number;
}

/** Parent side: generate a code to read out to the child. */
export async function generatePairingCode(childId: string): Promise<PairingGenerated> {
  return post(`/api/children/${childId}/pairing/generate`);
}

export interface PairingVerified {
  ok: boolean; childId: string; childName: string;
  familyId: string; deviceToken: string;
}

/** Child side: verify the code the child typed. Code only — a child
 *  does not know their childId (Shaun, 2026-12-22); childId is still
 *  accepted by the server for back-compatibility. No parent token
 *  needed: the child has no account yet. The server checks the code
 *  hash, 10-minute expiry and single-use. */
export async function verifyPairingCode(code: string, childId?: string): Promise<PairingVerified> {
  const res = await fetch(`${API_URL}/api/pairing/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(childId ? { childId, code } : { code }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error || `Pairing failed (${res.status})`);
  return data as PairingVerified;
}

/** Store the device token after pairing, so the child device can report
 *  usage / locations and create alerts for itself. */
export async function setDeviceToken(token: string): Promise<void> {
  await SecureStore.setItemAsync('cnc_device_token', token);
}

export async function getDeviceToken(): Promise<string | null> {
  return SecureStore.getItemAsync('cnc_device_token');
}
