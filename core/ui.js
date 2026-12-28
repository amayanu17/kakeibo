import { AuthError, ConnectionError } from "./connection.js";

/**
 * @brief 金額を「¥1,234」の形にする
 * @param {number} n 金額
 * @returns {string} 表示用の文字列
 */
export function formatMoney(n) {
  return "¥" + Number(n).toLocaleString("ja-JP");
}

/**
 * @brief HTMLに埋め込めるように文字列をエスケープする
 * @param {string|null|undefined} str 元の文字列
 * @returns {string} エスケープ後の文字列
 */
export function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str ?? "";
  return div.innerHTML;
}

/**
 * @brief 数字を2桁にそろえる
 * @param {number} n 数字
 * @returns {string} 2桁の文字列
 */
function pad(n) {
  return String(n).padStart(2, "0");
}

/**
 * @brief 今日の日付を返す
 * @returns {string} YYYY-MM-DD
 */
export function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * @brief 今月1日の日付を返す
 * @returns {string} YYYY-MM-01
 */
export function firstDayOfMonthStr() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`;
}

/**
 * @brief 日時を「12月24日 9時00分」の形にする
 * @param {string} iso ISO 8601の日時
 * @returns {string} 表示用の文字列。解釈できなければ元の文字列
 */
export function formatDateTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getMonth() + 1}月${d.getDate()}日 ${d.getHours()}時${pad(d.getMinutes())}分`;
}

/**
 * @brief 削除の確認ダイアログを出す
 * @param {string} message 確認の文
 * @returns {Promise<boolean>} 「削除する」を押せば true
 */
export function confirmModal(message) {
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay";
    overlay.innerHTML = `
      <div class="modal-box">
        <p>${escapeHtml(message)}</p>
        <div class="actions">
          <button class="btn-secondary" data-act="cancel">キャンセル</button>
          <button class="btn-danger" data-act="ok">削除する</button>
        </div>
      </div>
    `;
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay || e.target.dataset.act === "cancel") {
        overlay.remove();
        resolve(false);
      } else if (e.target.dataset.act === "ok") {
        overlay.remove();
        resolve(true);
      }
    });
    document.body.appendChild(overlay);
  });
}

/**
 * @brief API呼び出しの失敗を利用者に知らせる
 *
 * 接続不可とログイン切れは画面の切り替えで知らせるので、ここでは何もしない。
 * @param {string} prefix 文の頭に付ける説明（例: 「登録に失敗しました」）
 * @param {Error} err 発生したエラー
 */
export function showError(prefix, err) {
  if (err instanceof ConnectionError || err instanceof AuthError) return;
  alert(`${prefix}: ${err.message}`);
}
