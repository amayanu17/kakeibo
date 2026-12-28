import { AuthError, ConnectionError, api, lastEndpoint, loadEndpoint, setHandlers } from "./connection.js";
import { getToken, initLoginScreen } from "./auth.js";
import { formatDateTime } from "./ui.js";
import input from "../features/kakeibo/input.js";
import confirm from "../features/kakeibo/confirm.js";
import tags from "../features/kakeibo/tags.js";
import favorites from "../features/kakeibo/favorites.js";

// 画面を足すときは、features/ にファイルを1つ加えてここに1行書く（NFR-10）
const FEATURES = [input, confirm, favorites, tags];

const SCREENS = ["connecting", "login", "offline", "main"];
// 組み立て済みの画面（機能のID → mount() の戻り値）
const instances = new Map();

/**
 * @brief 指定した画面だけを表示する
 * @param {string} name 画面名（connecting / login / offline / main）
 */
function showScreen(name) {
  for (const s of SCREENS) {
    document.getElementById(`screen-${s}`).classList.toggle("hidden", s !== name);
  }
  if (name !== "main") document.body.dataset.page = name;
}

/**
 * @brief 接続不可画面を出す。最終確認日時があれば添える（FR-09）
 */
function showOffline() {
  const endpoint = lastEndpoint();
  const suffix = endpoint?.checked_at ? `（最終確認：${formatDateTime(endpoint.checked_at)}）` : "";
  document.getElementById("offline-message").textContent = `サーバーに接続できません${suffix}`;
  showScreen("offline");
}

/**
 * @brief 下部タブと各画面の入れ物を作る
 */
function buildTabs() {
  const nav = document.getElementById("tab-bar");
  const views = document.getElementById("feature-views");
  for (const f of FEATURES) {
    const tab = document.createElement("a");
    tab.href = `#${f.id}`;
    tab.dataset.feature = f.id;
    tab.textContent = f.title;
    nav.appendChild(tab);

    const view = document.createElement("div");
    view.id = `view-${f.id}`;
    view.className = "hidden";
    views.appendChild(view);
  }
  window.addEventListener("hashchange", () => openFeature(location.hash.slice(1)));
}

/**
 * @brief 機能の画面を開く。初めて開くときだけ組み立てる
 * @param {string} id 機能のID（例: input）。不明なら最初の機能
 */
function openFeature(id) {
  const feature = FEATURES.find((f) => f.id === id) || FEATURES[0];
  document.body.dataset.page = feature.id;
  for (const f of FEATURES) {
    document.getElementById(`view-${f.id}`).classList.toggle("hidden", f !== feature);
    document.querySelector(`#tab-bar a[data-feature="${f.id}"]`).classList.toggle("active", f === feature);
  }
  if (!instances.has(feature.id)) {
    instances.set(feature.id, feature.mount(document.getElementById(`view-${feature.id}`), api));
  }
  instances.get(feature.id)?.onShow?.();
  window.scrollTo(0, 0);
}

/**
 * @brief メイン画面を出す
 */
function showMain() {
  showScreen("main");
  openFeature(location.hash.slice(1));
}

/**
 * @brief 起動時の処理。Gistを読み、ログイン状態を確かめてから画面を決める（FR-07）
 */
async function start() {
  showScreen("connecting");
  try {
    await loadEndpoint();
  } catch (e) {
    showOffline();
    return;
  }
  if (!getToken()) {
    showScreen("login");
    return;
  }
  try {
    await api("/api/auth/check");
    showMain();
  } catch (e) {
    if (e instanceof ConnectionError || e instanceof AuthError) return;
    showOffline();
  }
}

setHandlers({ onConnectionLost: showOffline, onAuthLost: () => showScreen("login") });
initLoginScreen(showMain);
document.getElementById("offline-retry-btn").addEventListener("click", start);
buildTabs();
start();
