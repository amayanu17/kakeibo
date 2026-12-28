import { ApiError, api } from "./connection.js";

const TOKEN_KEY = "kakeibo.token";

/**
 * @brief 保存したトークンを返す
 * @returns {string|null} トークン。なければ null
 */
export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

/**
 * @brief トークンを保存する
 * @param {string} token ログインで受け取ったトークン
 */
function saveToken(token) {
  localStorage.setItem(TOKEN_KEY, token);
}

/**
 * @brief トークンを消す（401が返ったとき）
 */
export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

let countdownTimer = null;

/**
 * @brief ロックの残り時間を1秒ごとに数え下げ、0になるまでボタンを押せなくする
 * @param {number} seconds 残り秒数
 * @param {HTMLElement} message 表示先
 * @param {HTMLButtonElement} button ログインボタン
 */
function startCountdown(seconds, message, button) {
  clearInterval(countdownTimer);
  let remaining = seconds;
  /**
   * @brief 残り時間を表示する
   */
  const render = () => {
    const m = Math.floor(remaining / 60);
    const s = remaining % 60;
    message.textContent = `ロック中です。あと${m}分${s}秒`;
  };
  button.disabled = true;
  render();
  countdownTimer = setInterval(() => {
    remaining -= 1;
    if (remaining <= 0) {
      clearInterval(countdownTimer);
      button.disabled = false;
      message.textContent = "";
      return;
    }
    render();
  }, 1000);
}

/**
 * @brief ログイン画面の処理を組み込む（FR-10, 13）
 * @param {Function} onSuccess ログインに成功したときに呼ぶ処理
 */
export function initLoginScreen(onSuccess) {
  const form = document.getElementById("login-form");
  const input = document.getElementById("login-password");
  const button = document.getElementById("login-btn");
  const message = document.getElementById("login-message");

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    message.textContent = "";
    button.disabled = true;
    try {
      const res = await api("/api/auth/login", {
        method: "POST",
        body: { password: input.value },
        auth: false,
      });
      saveToken(res.token);
      input.value = "";
      button.disabled = false;
      onSuccess();
    } catch (err) {
      button.disabled = false;
      if (!(err instanceof ApiError)) return;
      if (err.status === 401) {
        message.textContent = "パスワードが違います";
      } else if (err.status === 429) {
        startCountdown(err.body?.retry_after ?? 900, message, button);
      } else if (err.status === 503) {
        message.textContent = "サーバーの設定を確認してください";
      } else {
        message.textContent = `ログインできません（${err.message}）`;
      }
    }
  });
}
