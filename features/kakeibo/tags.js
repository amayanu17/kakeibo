import { escapeHtml, showError } from "../../core/ui.js";

const KINDS = [
  { kind: "expense", label: "支出タグ", placeholder: "例: 医療費" },
  { kind: "income", label: "収入タグ", placeholder: "例: 副業収入" },
];

/**
 * @brief 種別ごとのカードのHTMLを作る
 * @param {{kind: string, label: string, placeholder: string}} k 種別の情報
 * @returns {string} HTML
 */
function cardHtml(k) {
  return `
    <div class="card">
      <h2>${k.label}</h2>
      <div data-list="${k.kind}"></div>
      <form data-form="${k.kind}">
        <label for="${k.kind}-tag-name">新しいタグ名</label>
        <input id="${k.kind}-tag-name" type="text" required maxlength="50" placeholder="${k.placeholder}">
        <button type="submit" class="btn-primary">${k.label}を追加</button>
      </form>
    </div>
  `;
}

/**
 * @brief タグ画面（FR-105）を組み立てる
 * @param {HTMLElement} el 画面の入れ物
 * @param {Function} api サーバーのAPIを呼ぶ関数
 * @returns {{onShow: Function}} 画面を開くたびに呼ぶ処理
 */
function mount(el, api) {
  el.innerHTML = `<h1>タグ管理</h1>${KINDS.map(cardHtml).join("")}`;

  /**
   * @brief 種別ごとのタグ一覧（無効なタグも含む）を表示する
   * @param {string} kind 種別
   */
  async function renderTagList(kind) {
    const container = el.querySelector(`[data-list="${kind}"]`);
    let tags;
    try {
      tags = await api(`/api/v1/tags/${kind}?include_inactive=true`);
    } catch (err) {
      showError("タグを読めません", err);
      return;
    }
    if (tags.length === 0) {
      container.innerHTML = `<p class="muted">タグがありません</p>`;
      return;
    }
    container.innerHTML = tags
      .map(
        (t) => `
        <div class="tag-list-item ${t.is_active ? "" : "inactive"}">
          <span>${escapeHtml(t.name)}${t.is_active ? "" : ' <span class="muted">(無効)</span>'}</span>
          <span>
            <button class="btn-secondary" data-act="edit" data-kind="${kind}" data-id="${t.id}" data-name="${escapeHtml(t.name)}">編集</button>
            <button class="${t.is_active ? "btn-danger" : "btn-secondary"}" data-act="toggle" data-kind="${kind}" data-id="${t.id}">${t.is_active ? "無効化" : "有効化"}</button>
          </span>
        </div>`
      )
      .join("");
  }

  /**
   * @brief 両方の種別の一覧を表示し直す
   */
  async function refreshAll() {
    await Promise.all(KINDS.map((k) => renderTagList(k.kind)));
  }

  el.addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-act]");
    if (!btn) return;
    const { act, kind, id, name } = btn.dataset;
    try {
      if (act === "edit") {
        const newName = window.prompt("新しいタグ名", name);
        if (!newName || newName === name) return;
        await api(`/api/v1/tags/${kind}/${id}`, { method: "PUT", body: { name: newName } });
      } else if (act === "toggle") {
        await api(`/api/v1/tags/${kind}/${id}/toggle`, { method: "POST" });
      }
      refreshAll();
    } catch (err) {
      showError("変更に失敗しました", err);
    }
  });

  el.querySelectorAll("form[data-form]").forEach((form) => {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const input = form.querySelector("input");
      try {
        await api(`/api/v1/tags/${form.dataset.form}`, { method: "POST", body: { name: input.value } });
        input.value = "";
        refreshAll();
      } catch (err) {
        showError("追加に失敗しました", err);
      }
    });
  });

  return { onShow: refreshAll };
}

export default { id: "tags", title: "タグ", mount };
