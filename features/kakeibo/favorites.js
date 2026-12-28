import { confirmModal, escapeHtml, formatMoney, showError } from "../../core/ui.js";

const TEMPLATE = `
<h1 data-ref="form-title">お気に入りを登録</h1>

<div class="card">
  <form data-ref="form">
    <label for="fav-name">お気に入り名</label>
    <input id="fav-name" data-ref="name" type="text" required maxlength="50" placeholder="例: ランチ">

    <div class="kind-toggle">
      <button type="button" class="active" data-kind="expense">支出</button>
      <button type="button" data-kind="income">収入</button>
    </div>

    <label for="fav-tag">種別タグ</label>
    <select id="fav-tag" data-ref="tag" required></select>

    <label for="fav-item">項目</label>
    <input id="fav-item" data-ref="item" type="text" required maxlength="100" placeholder="例: ランチ代">

    <label for="fav-amount">金額</label>
    <input id="fav-amount" data-ref="amount" type="number" required min="1" step="1" inputmode="numeric">

    <label for="fav-memo">備考</label>
    <textarea id="fav-memo" data-ref="memo" rows="2" maxlength="500"></textarea>

    <button type="submit" class="btn-primary" data-ref="submit">登録</button>
    <button type="button" class="btn-secondary btn-block hidden" data-ref="cancel">編集をキャンセル</button>
  </form>
</div>

<div class="card">
  <h2>登録済みのお気に入り</h2>
  <p class="muted">呼び出しは入力画面から行えます</p>
  <div data-ref="list"></div>
</div>
`;

/**
 * @brief お気に入り画面（FR-107）を組み立てる
 * @param {HTMLElement} el 画面の入れ物
 * @param {Function} api サーバーのAPIを呼ぶ関数
 * @returns {{onShow: Function}} 画面を開くたびに呼ぶ処理
 */
function mount(el, api) {
  el.innerHTML = TEMPLATE;
  /**
   * @brief 画面内の data-ref で要素を探す
   * @param {string} name data-ref の値
   * @returns {HTMLElement} 見つかった要素
   */
  const ref = (name) => el.querySelector(`[data-ref="${name}"]`);
  let currentKind = "expense";
  let editingId = null;
  let favCache = [];

  /**
   * @brief 種別に合うタグを選択肢に入れる。選んでいたタグは残す
   * @param {string} kind 種別
   * @param {number|null} selectId 選んでおくタグのID
   */
  async function loadTags(kind, selectId = null) {
    const select = ref("tag");
    const prev = selectId ?? select.value;
    try {
      const tags = await api(`/api/v1/tags/${kind}`);
      select.innerHTML = tags.map((t) => `<option value="${t.id}">${escapeHtml(t.name)}</option>`).join("");
      if (tags.some((t) => String(t.id) === String(prev))) select.value = prev;
    } catch (err) {
      showError("タグを読めません", err);
    }
  }

  /**
   * @brief 支出・収入を切り替える
   * @param {string} kind 種別
   * @param {number|null} selectId 選んでおくタグのID
   */
  function setKind(kind, selectId = null) {
    currentKind = kind;
    el.querySelectorAll(".kind-toggle button").forEach((b) => b.classList.toggle("active", b.dataset.kind === kind));
    return loadTags(kind, selectId);
  }

  /**
   * @brief 入力欄を空の登録状態に戻す
   */
  function resetForm() {
    editingId = null;
    ref("form").reset();
    setKind("expense");
    ref("submit").textContent = "登録";
    ref("form-title").textContent = "お気に入りを登録";
    ref("cancel").classList.add("hidden");
  }

  /**
   * @brief 登録済みのお気に入りを編集状態にする
   * @param {object} fav お気に入り
   */
  function startEdit(fav) {
    editingId = fav.id;
    ref("name").value = fav.name;
    ref("item").value = fav.item;
    ref("amount").value = fav.amount;
    ref("memo").value = fav.memo || "";
    setKind(fav.kind, fav.tag_id);
    ref("submit").textContent = "更新";
    ref("form-title").textContent = "お気に入りを編集";
    ref("cancel").classList.remove("hidden");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /**
   * @brief お気に入りの一覧を表示する
   */
  async function loadFavList() {
    const container = ref("list");
    try {
      favCache = await api("/api/v1/favorites");
    } catch (err) {
      showError("お気に入りを読めません", err);
      return;
    }
    if (favCache.length === 0) {
      container.innerHTML = `<p class="muted">お気に入りがありません</p>`;
      return;
    }
    container.innerHTML = favCache
      .map(
        (f) => `
        <div class="fav-list-item">
          <span>
            <strong>${escapeHtml(f.name)}</strong><br>
            <span class="tag-${f.kind}">${escapeHtml(f.tag_name)}</span>
            ・${escapeHtml(f.item)}・${formatMoney(f.amount)}
          </span>
          <span>
            <button class="btn-secondary" data-act="edit" data-id="${f.id}">編集</button>
            <button class="btn-danger" data-act="delete" data-id="${f.id}">削除</button>
          </span>
        </div>`
      )
      .join("");
  }

  el.querySelectorAll(".kind-toggle button").forEach((b) => b.addEventListener("click", () => setKind(b.dataset.kind)));
  ref("cancel").addEventListener("click", resetForm);

  ref("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
      name: ref("name").value,
      kind: currentKind,
      tag_id: Number(ref("tag").value),
      item: ref("item").value,
      amount: Number(ref("amount").value),
      memo: ref("memo").value || null,
    };
    try {
      if (editingId) {
        await api(`/api/v1/favorites/${editingId}`, { method: "PUT", body: payload });
      } else {
        await api("/api/v1/favorites", { method: "POST", body: payload });
      }
      resetForm();
      loadFavList();
    } catch (err) {
      showError("登録に失敗しました", err);
    }
  });

  ref("list").addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-act]");
    if (!btn) return;
    const fav = favCache.find((x) => x.id === Number(btn.dataset.id));
    if (!fav) return;
    if (btn.dataset.act === "edit") {
      startEdit(fav);
      return;
    }
    const ok = await confirmModal(`お気に入り「${fav.name}」を削除しますか？`);
    if (!ok) return;
    try {
      await api(`/api/v1/favorites/${fav.id}`, { method: "DELETE" });
      loadFavList();
    } catch (err) {
      showError("削除に失敗しました", err);
    }
  });

  return {
    /**
     * @brief 画面を開くたびに呼ぶ。タグは他の画面で変わるので読み直す
     */
    onShow() {
      loadTags(currentKind);
      loadFavList();
    },
  };
}

export default { id: "favorites", title: "お気に入り", mount };
