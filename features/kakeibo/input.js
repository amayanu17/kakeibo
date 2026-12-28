import { confirmModal, escapeHtml, formatMoney, showError, todayStr } from "../../core/ui.js";

const TEMPLATE = `
<h1 data-ref="form-title">支出・収入を登録</h1>

<div class="card hidden" data-ref="fav-picker-card">
  <h2>お気に入りから呼び出す</h2>
  <div class="fav-picker" data-ref="fav-picker"></div>
</div>

<div class="card">
  <form data-ref="form">
    <div class="kind-toggle">
      <button type="button" class="active" data-kind="expense">支出</button>
      <button type="button" data-kind="income">収入</button>
    </div>

    <label for="entry-date">日付</label>
    <input id="entry-date" data-ref="date" type="date" required>

    <label for="entry-tag">種別タグ</label>
    <select id="entry-tag" data-ref="tag" required></select>

    <label for="entry-item">項目</label>
    <input id="entry-item" data-ref="item" type="text" required maxlength="100" placeholder="例: スーパーで買い物">

    <label for="entry-amount">金額</label>
    <input id="entry-amount" data-ref="amount" type="number" required min="1" step="1" inputmode="numeric" placeholder="1200">

    <label for="entry-memo">備考</label>
    <textarea id="entry-memo" data-ref="memo" rows="2" maxlength="500"></textarea>

    <button type="submit" class="btn-primary" data-ref="submit">登録</button>
    <button type="button" class="btn-secondary btn-block hidden" data-ref="cancel">編集をキャンセル</button>
  </form>
</div>

<div class="card">
  <h2>登録内容</h2>
  <div class="filter-row">
    <div>
      <label for="list-start">開始日</label>
      <input id="list-start" data-ref="list-start" type="date">
    </div>
    <div>
      <label for="list-end">終了日</label>
      <input id="list-end" data-ref="list-end" type="date">
    </div>
    <div>
      <button type="button" class="btn-secondary btn-block" data-ref="filter">期間で表示</button>
    </div>
  </div>
  <p><button type="button" class="btn-secondary" data-ref="reset">直近10件に戻す</button></p>
  <div data-ref="list"></div>
</div>
`;

/**
 * @brief 入力画面（FR-101〜103, 107）を組み立てる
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
  let entryCache = [];
  let favCache = [];
  let filtered = false;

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
    ref("date").value = todayStr();
    setKind("expense");
    ref("submit").textContent = "登録";
    ref("form-title").textContent = "支出・収入を登録";
    ref("cancel").classList.add("hidden");
  }

  /**
   * @brief 入力欄に値を入れる
   * @param {object} src 収支またはお気に入り
   * @param {string} date 日付
   */
  function fillForm(src, date) {
    ref("date").value = date;
    ref("item").value = src.item;
    ref("amount").value = src.amount;
    ref("memo").value = src.memo || "";
    setKind(src.kind, src.tag_id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /**
   * @brief 登録済みの収支を編集状態にする
   * @param {object} entry 収支
   */
  function startEdit(entry) {
    editingId = entry.id;
    fillForm(entry, entry.date);
    ref("submit").textContent = "更新";
    ref("form-title").textContent = "登録内容を編集";
    ref("cancel").classList.remove("hidden");
  }

  /**
   * @brief お気に入りの内容を、今日の日付で新規登録の入力欄に入れる
   * @param {object} fav お気に入り
   */
  function applyFavorite(fav) {
    editingId = null;
    ref("submit").textContent = "登録";
    ref("form-title").textContent = "支出・収入を登録";
    ref("cancel").classList.add("hidden");
    fillForm(fav, todayStr());
  }

  /**
   * @brief 登録内容の一覧を表示する
   */
  async function loadEntryList() {
    const container = ref("list");
    let path = "/api/v1/entries?limit=10";
    const start = ref("list-start").value;
    const end = ref("list-end").value;
    if (filtered && start && end) path = `/api/v1/entries?start=${start}&end=${end}`;
    try {
      entryCache = await api(path);
    } catch (err) {
      showError("一覧を読めません", err);
      return;
    }
    if (entryCache.length === 0) {
      container.innerHTML = `<p class="muted">登録がありません</p>`;
      return;
    }
    container.innerHTML = `
      <div class="table-scroll">
        <table>
          <thead><tr><th>日付</th><th>タグ</th><th>項目</th><th class="amount">金額</th><th></th></tr></thead>
          <tbody>
            ${entryCache
              .map(
                (e) => `
              <tr>
                <td>${e.date}</td>
                <td class="tag-${e.kind}">${escapeHtml(e.tag_name)}</td>
                <td>${escapeHtml(e.item)}</td>
                <td class="amount">${e.kind === "income" ? "+" : "-"}${formatMoney(e.amount)}</td>
                <td class="row-actions">
                  <button class="btn-secondary" data-act="edit" data-id="${e.id}">編集</button>
                  <button class="btn-danger" data-act="delete" data-id="${e.id}">削除</button>
                </td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    `;
  }

  /**
   * @brief お気に入りの呼び出しボタンを表示する。お気に入りがなければ枠ごと隠す
   */
  async function loadFavPicker() {
    try {
      favCache = await api("/api/v1/favorites");
    } catch (err) {
      showError("お気に入りを読めません", err);
      return;
    }
    ref("fav-picker-card").classList.toggle("hidden", favCache.length === 0);
    ref("fav-picker").innerHTML = favCache
      .map((f) => `<button type="button" data-id="${f.id}">${escapeHtml(f.name)}</button>`)
      .join("");
  }

  el.querySelectorAll(".kind-toggle button").forEach((b) => b.addEventListener("click", () => setKind(b.dataset.kind)));
  ref("cancel").addEventListener("click", resetForm);

  ref("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
      date: ref("date").value,
      kind: currentKind,
      tag_id: Number(ref("tag").value),
      item: ref("item").value,
      amount: Number(ref("amount").value),
      memo: ref("memo").value || null,
    };
    try {
      if (editingId) {
        await api(`/api/v1/entries/${editingId}`, { method: "PUT", body: payload });
      } else {
        await api("/api/v1/entries", { method: "POST", body: payload });
      }
      resetForm();
      loadEntryList();
    } catch (err) {
      showError("登録に失敗しました", err);
    }
  });

  ref("list").addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-act]");
    if (!btn) return;
    const entry = entryCache.find((x) => x.id === Number(btn.dataset.id));
    if (!entry) return;
    if (btn.dataset.act === "edit") {
      startEdit(entry);
      return;
    }
    const ok = await confirmModal(`「${entry.item}」(${formatMoney(entry.amount)})を削除しますか？`);
    if (!ok) return;
    try {
      await api(`/api/v1/entries/${entry.id}`, { method: "DELETE" });
      loadEntryList();
    } catch (err) {
      showError("削除に失敗しました", err);
    }
  });

  ref("filter").addEventListener("click", () => {
    if (!ref("list-start").value || !ref("list-end").value) {
      alert("開始日と終了日を両方指定してください");
      return;
    }
    filtered = true;
    loadEntryList();
  });

  ref("reset").addEventListener("click", () => {
    ref("list-start").value = "";
    ref("list-end").value = "";
    filtered = false;
    loadEntryList();
  });

  ref("fav-picker").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-id]");
    const fav = btn && favCache.find((f) => f.id === Number(btn.dataset.id));
    if (fav) applyFavorite(fav);
  });

  ref("date").value = todayStr();

  return {
    /**
     * @brief 画面を開くたびに呼ぶ。タグやお気に入りは他の画面で変わるので読み直す
     */
    onShow() {
      loadTags(currentKind);
      loadEntryList();
      loadFavPicker();
    },
  };
}

export default { id: "input", title: "入力", mount };
