import { GIST_FILE, GIST_ID } from "./config.js";
import { clearToken, getToken } from "./auth.js";

const ENDPOINT_KEY = "kakeibo.endpoint";
const TIMEOUT_MS = 10000;
// トンネルが落ちているときにCloudflareが返すコード
const TUNNEL_DOWN_STATUSES = [502, 530];

/** @brief サーバーにつながらないときのエラー */
export class ConnectionError extends Error {}

/** @brief ログインが切れたとき（401）のエラー */
export class AuthError extends Error {}

/** @brief APIがエラーを返したときのエラー */
export class ApiError extends Error {
  /**
   * @brief 応答の内容を持たせる
   * @param {number} status HTTPのステータスコード
   * @param {string} detail エラーの理由
   * @param {object|null} body 応答の本文
   */
  constructor(status, detail, body) {
    super(detail);
    this.status = status;
    this.body = body;
  }
}

let baseUrl = null;
const handlers = { onConnectionLost: () => {}, onAuthLost: () => {} };

/**
 * @brief 接続不可とログイン切れのときに呼ぶ処理を登録する
 * @param {{onConnectionLost: Function, onAuthLost: Function}} h 呼ぶ処理
 */
export function setHandlers(h) {
  Object.assign(handlers, h);
}

/**
 * @brief 最後にGistから読んだ内容を返す
 * @returns {{url: string, checked_at: string}|null} 保存した内容。なければ null
 */
export function lastEndpoint() {
  try {
    return JSON.parse(localStorage.getItem(ENDPOINT_KEY));
  } catch (e) {
    return null;
  }
}

/**
 * @brief 時間制限つきで fetch する
 * @param {string} url 送り先
 * @param {object} options fetch のオプション
 * @returns {Promise<Response>} 応答
 * @throws {Error} 通信エラーまたは10秒の時間切れ
 */
async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * @brief Gistからサーバーのアドレスと最終確認日時を読み、保存する（FR-07）
 * @returns {Promise<{url: string, checked_at: string}>} Gistに書かれた内容
 * @throws {ConnectionError} GitHubに届かない、または中身が読めないとき
 */
export async function loadEndpoint() {
  let endpoint;
  try {
    const res = await fetchWithTimeout(`https://api.github.com/gists/${GIST_ID}`, {
      cache: "no-store",
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!res.ok) throw new Error(`GitHub ${res.status}`);
    const gist = await res.json();
    endpoint = JSON.parse(gist.files[GIST_FILE].content);
  } catch (e) {
    throw new ConnectionError(`Gistを読めません: ${e.message}`);
  }
  if (!endpoint.url) throw new ConnectionError("Gistにアドレスがありません");
  localStorage.setItem(ENDPOINT_KEY, JSON.stringify(endpoint));
  baseUrl = endpoint.url;
  return endpoint;
}

/**
 * @brief 現在のアドレスにリクエストを1回送る
 * @param {string} path APIのパス
 * @param {object} init fetch のオプション
 * @returns {Promise<Response|null>} 応答。トンネルに届かなければ null
 */
async function sendOnce(path, init) {
  try {
    const res = await fetchWithTimeout(baseUrl + path, init);
    return TUNNEL_DOWN_STATUSES.includes(res.status) ? null : res;
  } catch (e) {
    return null;
  }
}

/**
 * @brief サーバーのAPIを呼ぶ。通信の失敗とログイン切れはここでまとめて扱う（FR-08, 09）
 *
 * 届かなければGistを読み直し、アドレスが変わっていれば1回だけやり直す。
 * @param {string} path APIのパス（例: /api/v1/entries）
 * @param {{method?: string, body?: object, auth?: boolean}} options 送り方。auth が false ならトークンを付けない
 * @returns {Promise<any>} 応答の本文（JSON）
 * @throws {ConnectionError} やり直してもつながらないとき
 * @throws {AuthError} 401が返ったとき（auth が true の場合）
 * @throws {ApiError} それ以外のエラーが返ったとき
 */
export async function api(path, { method = "GET", body, auth = true } = {}) {
  const headers = { "Content-Type": "application/json" };
  const token = getToken();
  if (auth && token) headers.Authorization = `Bearer ${token}`;
  const init = { method, headers, body: body === undefined ? undefined : JSON.stringify(body) };

  if (!baseUrl) await loadEndpointOrFail();
  let res = await sendOnce(path, init);
  if (res === null) {
    const previous = baseUrl;
    await loadEndpointOrFail();
    if (baseUrl !== previous) res = await sendOnce(path, init);
  }
  if (res === null) {
    handlers.onConnectionLost();
    throw new ConnectionError("サーバーに接続できません");
  }

  let data = null;
  try {
    data = await res.json();
  } catch (e) {}

  if (res.status === 401 && auth) {
    clearToken();
    handlers.onAuthLost();
    throw new AuthError("ログインが切れました");
  }
  if (!res.ok) {
    const detail = typeof data?.detail === "string" ? data.detail : res.statusText || String(res.status);
    throw new ApiError(res.status, detail, data);
  }
  return data;
}

/**
 * @brief Gistを読み、失敗したら接続不可として扱う
 * @throws {ConnectionError} Gistを読めないとき
 */
async function loadEndpointOrFail() {
  try {
    await loadEndpoint();
  } catch (e) {
    handlers.onConnectionLost();
    throw e;
  }
}
