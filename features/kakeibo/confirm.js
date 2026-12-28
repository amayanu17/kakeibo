import { escapeHtml, firstDayOfMonthStr, formatMoney, showError, todayStr } from "../../core/ui.js";

const PALETTE = ["#3b82f6", "#f5a623", "#2ea86f", "#e5484d", "#a855f7", "#22c1c3", "#e07b39", "#6fd3d3", "#e879b9", "#8a93a6"];

const TEMPLATE = `
<h1>集計確認</h1>

<div class="card">
  <div class="kind-toggle">
    <button type="button" class="active" data-kind="expense">支出</button>
    <button type="button" data-kind="income">収入</button>
  </div>
  <div class="filter-row">
    <div>
      <label for="c-start">開始日</label>
      <input id="c-start" data-ref="start" type="date">
    </div>
    <div>
      <label for="c-end">終了日</label>
      <input id="c-end" data-ref="end" type="date">
    </div>
    <div>
      <button type="button" class="btn-secondary btn-block" data-ref="show">表示</button>
    </div>
  </div>
  <p class="muted" data-ref="total"></p>
</div>

<div class="card">
  <h2>タグ別合計(棒グラフ)</h2>
  <div class="chart-wrap"><canvas data-ref="bar"></canvas></div>
</div>

<div class="card">
  <h2>タグ別割合(円グラフ)</h2>
  <div class="chart-wrap"><canvas data-ref="pie"></canvas></div>
</div>

<div class="card">
  <h2>内訳</h2>
  <div data-ref="table"></div>
</div>
`;

/**
 * @brief 確認画面（FR-102, 104）を組み立てる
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
  let barChart = null;
  let pieChart = null;

  Chart.defaults.color = "#c5c9d0";
  Chart.defaults.borderColor = "#2e323a";

  /**
   * @brief 棒グラフと円グラフを描き直す
   * @param {Array<object>} data タグ別集計
   */
  function drawCharts(data) {
    const labels = data.map((d) => d.tag_name);
    const values = data.map((d) => d.total);
    const colors = data.map((_, i) => PALETTE[i % PALETTE.length]);

    barChart?.destroy();
    barChart = new Chart(ref("bar"), {
      type: "bar",
      data: { labels, datasets: [{ label: "金額", data: values, backgroundColor: colors }] },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true } },
      },
    });

    pieChart?.destroy();
    pieChart = new Chart(ref("pie"), {
      type: "pie",
      data: { labels, datasets: [{ data: values, backgroundColor: colors }] },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const d = data[ctx.dataIndex];
                return `${d.tag_name}: ${formatMoney(d.total)} (${d.percentage}%)`;
              },
            },
          },
        },
      },
    });
  }

  /**
   * @brief 内訳の表を描き直す
   * @param {Array<object>} data タグ別集計
   */
  function drawTable(data) {
    if (data.length === 0) {
      ref("table").innerHTML = `<p class="muted">データがありません</p>`;
      return;
    }
    ref("table").innerHTML = `
      <div class="table-scroll">
        <table class="narrow">
          <thead><tr><th>タグ</th><th class="amount">金額</th><th class="amount">割合</th></tr></thead>
          <tbody>
            ${data
              .map(
                (d) =>
                  `<tr><td>${escapeHtml(d.tag_name)}</td><td class="amount">${formatMoney(d.total)}</td><td class="amount">${d.percentage}%</td></tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    `;
  }

  /**
   * @brief 指定期間・種別の集計を読み、表示する
   */
  async function loadSummary() {
    const start = ref("start").value;
    const end = ref("end").value;
    if (!start || !end) return;
    let data;
    try {
      data = await api(`/api/v1/entries/summary?start=${start}&end=${end}&kind=${currentKind}`);
    } catch (err) {
      showError("集計を読めません", err);
      return;
    }
    const total = data.reduce((sum, d) => sum + d.total, 0);
    ref("total").textContent = `期間合計: ${formatMoney(total)}(${data.length}タグ)`;
    drawCharts(data);
    drawTable(data);
  }

  el.querySelectorAll(".kind-toggle button").forEach((btn) => {
    btn.addEventListener("click", () => {
      currentKind = btn.dataset.kind;
      el.querySelectorAll(".kind-toggle button").forEach((b) => b.classList.toggle("active", b === btn));
      loadSummary();
    });
  });
  ref("show").addEventListener("click", loadSummary);

  ref("start").value = firstDayOfMonthStr();
  ref("end").value = todayStr();

  return { onShow: loadSummary };
}

export default { id: "confirm", title: "確認", mount };
