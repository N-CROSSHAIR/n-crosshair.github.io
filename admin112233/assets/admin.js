// N CROSSHAIR Admin Dashboard — vanilla JS SPA (CSP-safe: no inline handlers).
const API = "https://iihlwsgtrrdrezgwiafb.supabase.co/functions/v1";
const SUPABASE_URL = "https://iihlwsgtrrdrezgwiafb.supabase.co";
const ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlpaGx3c2d0cnJkcmV6Z3dpYWZiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1NzA5MTUsImV4cCI6MjExMjE0NjkxNX0.o0yyQ50vQsIYoRK-vGiXUGM2qoIxnc_M2ZTl4VEM2lg";
const state = { view: "overview", devicesPage: 1, devicesQuery: {}, timer: null };

const $ = (sel) => document.querySelector(sel);
const root = () => $("#view-root");
const reduceMotion = () =>
  window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const ICONS = {
  online: '<path d="M3 12h4l2.5 7 5-14L17 12h4"/>',
  download: '<path d="M12 3v12M7 11l5 5 5-5M4 20h16"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  devices: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 9h18M8 3v4M16 3v4"/>',
  chip: '<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"/>',
  shield: '<path d="M12 3l7 3v5c0 4.5-3 8-7 9-4-1-7-4.5-7-9V6l7-3z"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/>',
  activity: '<path d="M3 12h4l2.5 7 5-14L17 12h4"/>',
};

function fmt(n) {
  return new Intl.NumberFormat().format(Number(n) || 0);
}
function fmtDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d)) return "—";
  return d.toLocaleString(undefined, {
    year: "numeric", month: "short", day: "2-digit",
    hour: "2-digit", minute: "2-digit",
  });
}
function relTime(iso) {
  if (!iso) return "—";
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

async function api(path, opts = {}) {
  const res = await fetch(`${API}/${path}`, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", "Authorization": "Bearer " + (sessionStorage.getItem("ncx_admin_token") || ""), "apikey": ANON_KEY },
    ...opts,
  });
  let data = null;
  try { data = await res.json(); } catch { /* no body */ }
  if (!res.ok) {
    const err = new Error((data && data.error) || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

function toast(msg, isError = false) {
  const t = $("#toast");
  t.textContent = msg;
  t.className = "toast" + (isError ? " error" : "");
  t.hidden = false;
  clearTimeout(t._t);
  t._t = setTimeout(() => { t.hidden = true; }, 3200);
}

function setConn(online) {
  const dot = $("#conn-dot");
  const label = $("#conn-label");
  dot.className = "dot " + (online ? "online" : "offline");
  label.textContent = online ? "Connected" : "Disconnected";
}

// ---------- Auth ----------

function showDiagnostics(details) {
  let box = document.getElementById("login-diagnostics");
  if (!box) {
    box = document.createElement("div");
    box.id = "login-diagnostics";
    box.style.cssText = "margin-top:12px;padding:10px;border:1px solid #333;border-radius:8px;font-size:12px;color:#aaa;word-break:break-all;";
    const err = document.getElementById("login-error");
    if (err) err.after(box);
  }
  box.innerHTML = "<strong>Technical Details</strong><br>" + details.map(d => d.label + ": " + d.value).join("<br>") +
    '<br><button id="copy-diag" style="margin-top:8px;padding:4px 8px;cursor:pointer;">Copy Diagnostics</button>';
  const btn = document.getElementById("copy-diag");
  if (btn) btn.onclick = () => {
    navigator.clipboard.writeText(details.map(d => d.label + ": " + d.value).join("\n"));
    btn.textContent = "Copied!";
    setTimeout(() => btn.textContent = "Copy Diagnostics", 2000);
  };
  el.querySelectorAll("[data-del]").forEach(b=>b.onclick=async()=>{ if(!confirm("Delete?"))return; try{ await api("admin-notifications?id="+b.dataset.del,{method:"DELETE"}); toast("Deleted."); render(); }catch(e){toast(e.message||"Failed",true);} });
  el.querySelectorAll("[data-tog]").forEach(b=>b.onclick=async()=>{ const ns=b.dataset.st==="published"?"draft":"published"; try{ await api("admin-notifications",{method:"PATCH",body:JSON.stringify({id:b.dataset.tog,status:ns})}); toast("Updated."); render(); }catch(e){toast(e.message||"Failed",true);} });
}

function showLogin() {
  $("#app-view").hidden = true;
  $("#login-view").hidden = false;
}
function showApp() {
  $("#login-view").hidden = true;
  $("#app-view").hidden = false;
  navigate(state.view);
  startAutoRefresh();
}

async function checkSession() {
  const token = sessionStorage.getItem("ncx_admin_token");
  if (!token) { showLogin(); return; }
  try {
    try { await api("admin-auth"); } catch (e) { e.stage = "admin-auth Edge Function"; e.endpoint = API + "/admin-auth"; throw e; }
    showApp();
  } catch (e) {
    if (e.status === 503) {
      toast("Backend not configured (DATABASE_URL / admin password).", true);
    }
    showLogin();
  }
}

async function doLogin(e) {
  e.preventDefault();
  const btn = $("#login-button");
  const err = $("#login-error");
  err.hidden = true;
  btn.disabled = true;
  btn.textContent = "Signing in…";
  try {
    const email = $("#email") ? $("#email").value : "";
    const password = $("#password").value;
    let res;
    try {
      res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "apikey": ANON_KEY },
      body: JSON.stringify({ email, password }),
    });
    } catch (netErr) {
      const e = new Error(netErr.message || "Failed to fetch");
      e.name = netErr.name || "TypeError";
      e.stage = "Supabase Auth request (network/CORS)";
      e.endpoint = SUPABASE_URL + "/auth/v1/token";
      e.status = "N/A";
      throw e;
    }
    const data = await res.json();
    if (!res.ok || !data.access_token) throw new Error(data.error_description || data.msg || "Login failed.");
    sessionStorage.setItem("ncx_admin_token", data.access_token);
    $("#password").value = "";
    try { await api("admin-auth"); } catch (e) { e.stage = "admin-auth Edge Function"; e.endpoint = API + "/admin-auth"; throw e; }
    showApp();
  } catch (ex) {
    const stage = ex.stage || "Supabase Auth request";
    const endpoint = ex.endpoint || (stage.includes("admin-auth") ? API + "/admin-auth" : SUPABASE_URL + "/auth/v1/token");
    const msg = ex.message || "Login failed.";
    err.textContent = msg === "Failed to fetch" ? "Network/CORS error: could not reach Supabase Auth." : msg;
    err.hidden = false;
    showDiagnostics([
      { label: "Stage", value: stage },
      { label: "Endpoint", value: endpoint },
      { label: "Error", value: (ex.name || "Error") + ": " + msg },
      { label: "HTTP Status", value: ex.status || "N/A (network/CORS)" },
    ]);
  } finally {
    btn.disabled = false;
    btn.textContent = "Sign in";
  }
}

async function doLogout() {
  sessionStorage.removeItem("ncx_admin_token");
  try { await api("admin-auth", { method: "DELETE" }); } catch { /* ignore */ }
  stopAutoRefresh();
  showLogin();
  toast("Signed out.");
}

// ---------- Navigation ----------
const TITLES = {
  overview: "Overview", live: "Live Users", devices: "All Devices",
  hardware: "Hardware Analytics", downloads: "Downloads",
  versions: "Application Versions", activity: "Activity History", settings: "Settings",
};

function navigate(view) {
  if (view === "logout") { doLogout(); return; }
  state.view = view;
  document.querySelectorAll(".nav-item").forEach((b) =>
    b.classList.toggle("active", b.dataset.view === view)
  );
  $("#view-title").textContent = TITLES[view] || view;
  render();
}

// ---------- Render dispatch ----------
async function render() {
  const v = state.view;
  const el = root();
  el.classList.remove("view-enter");
  void el.offsetWidth;
  el.classList.add("view-enter");
  el.innerHTML = '<div class="loading"></div>';
  try {
    setConn(true);
    if (v === "overview") await renderOverview();
    else if (v === "live") await renderLive();
    else if (v === "devices") await renderDevices();
    else if (v === "hardware") await renderHardware();
    else if (v === "downloads") await renderDownloads();
    else if (v === "versions") await renderVersions();
    else if (v === "activity") await renderActivity();
    else if (v === "notifications") await renderNotifications();
    else if (v === "releases") await renderReleases();
    else if (v === "settings") renderSettings();
  } catch (e) {
    setConn(false);
    el.innerHTML = `<div class="card"><div class="empty">${
      e.status === 401 ? "Session expired. Please sign in again." : "Failed to load data."
    }</div></div>`;
    if (e.status === 401) setTimeout(showLogin, 1200);
  } finally {
    afterRender();
  }
}

function statCard(title, value, sub, icon) {
  const n = Number(value) || 0;
  return `<div class="card stat-card">
    <div class="stat-head"><h3>${title}</h3><span class="ic"><svg viewBox="0 0 24 24">${
      ICONS[icon] || ICONS.chip
    }</svg></span></div>
    <div class="stat-value" data-count="${n}">${fmt(n)}</div>
    <div class="stat-sub">${sub || ""}</div></div>`;
}

function afterRender() {
  requestAnimationFrame(() => {
    animateCounts(root());
    animateBars(root());
    const bell = $("#bell");
    if (bell) {
      bell.classList.remove("ring");
      void bell.offsetWidth;
      bell.classList.add("ring");
      setTimeout(() => bell.classList.remove("ring"), 800);
    }
  });
}

function animateCounts(scope) {
  const els = scope.querySelectorAll("[data-count]");
  if (reduceMotion()) {
    els.forEach((e) => (e.textContent = fmt(Number(e.dataset.count))));
    return;
  }
  els.forEach((el) => {
    const target = Number(el.dataset.count) || 0;
    const dur = 800;
    const start = performance.now();
    function tick(now) {
      const p = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = fmt(Math.round(target * eased));
      if (p < 1) requestAnimationFrame(tick);
      else el.textContent = fmt(target);
    }
    requestAnimationFrame(tick);
  });
}

function animateBars(scope) {
  scope.querySelectorAll(".bar-fill[data-w]").forEach((b) => {
    const w = b.dataset.w + "%";
    if (reduceMotion()) b.style.width = w;
    else requestAnimationFrame(() => (b.style.width = w));
  });
}

function setBell(on) {
  const d = $("#bell-dot");
  if (d) d.hidden = !on;
}

// ---------- Overview ----------
async function renderOverview() {
  const d = await api("admin-data?resource=overview");
  const versionBars = (d.versions || [])
    .map((v) => barRow(v.version, v.count, d.versions[0]?.count || 1))
    .join("") || '<div class="empty">No version data yet.</div>';
  root().innerHTML = `
    <div class="grid cols-4">
      ${statCard("Online Now", d.online_now, "Heartbeat < 3 min", "online")}
      ${statCard("Total Downloads", d.total_downloads, "All time", "download")}
      ${statCard("Downloads · 24h", d.downloads_24h, "Last 24 hours", "download")}
      ${statCard("Total Installations", d.total_installations, "Registered installs", "devices")}
      ${statCard("Active · 24h", d.active_24h, "Unique devices", "activity")}
      ${statCard("Weekly Active", d.active_7d, "Last 7 days", "calendar")}
      ${statCard("Monthly Active", d.active_30d, "Last 30 days", "calendar")}
      ${statCard("Registered Devices", d.registered_devices, "Consent given", "shield")}
    </div>
    <div class="section-title">Active Installations by Version</div>
    <div class="card"><div class="bar-list">${versionBars}</div></div>`;
  setBell(d.online_now > 0);
  $("#updated-at").textContent = "Updated " + relTime(d.generated_at);
}

// ---------- Live ----------
async function renderLive() {
  const d = await api("admin-data?resource=live");
  const rows = d.users.map((u) => `
    <tr>
      <td class="mono">${u.id.slice(0, 8)}…</td>
      <td>${esc(u.cpu_model)}</td>
      <td>${esc(u.gpu_model)}</td>
      <td>${u.ram_gb != null ? u.ram_gb + " GB" : "—"}</td>
      <td>${esc(u.os_version)}</td>
      <td>${esc(u.app_version)}</td>
      <td>${relTime(u.first_seen)}</td>
      <td>${relTime(u.last_seen)}</td>
      <td><span class="badge online">Online</span></td>
    </tr>`).join("");
  root().innerHTML = `
    <div class="card" style="margin-bottom:16px">
      <div class="stat-value" data-count="${d.count}">${fmt(d.count)}</div>
      <div class="stat-sub">Devices online right now (auto-refreshes)</div>
    </div>
    <div class="table-wrap"><table>
      <thead><tr><th>Device</th><th>CPU</th><th>GPU</th><th>RAM</th><th>Windows</th><th>Version</th><th>First seen</th><th>Last seen</th><th>Status</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="9"><div class="empty">No users online.</div></td></tr>`}</tbody>
    </table></div>`;
  setBell(d.count > 0);
  $("#updated-at").textContent = "Updated " + relTime(new Date().toISOString());
}

// ---------- Devices ----------
function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

async function renderDevices() {
  const q = state.devicesQuery;
  const qs = new URLSearchParams({ resource: "devices", page: state.devicesPage, limit: 50 });
  if (q.online) qs.set("online", q.online);
  if (q.version) qs.set("version", q.version);
  if (q.cpu) qs.set("cpu", q.cpu);
  if (q.gpu) qs.set("gpu", q.gpu);
  if (q.search) qs.set("search", q.search);
  const d = await api("admin-data?" + qs.toString());
  const rows = d.devices.map((x) => `
    <tr data-id="${x.id}" class="row-link">
      <td class="mono">${x.id.slice(0, 8)}…</td>
      <td>${esc(x.cpu_model)}</td>
      <td>${esc(x.gpu_model)}</td>
      <td>${x.ram_gb != null ? x.ram_gb + " GB" : "—"}</td>
      <td>${esc(x.os_version)}</td>
      <td>${esc(x.app_version)}</td>
      <td>${fmtDate(x.first_seen)}</td>
      <td>${relTime(x.last_seen)}</td>
      <td><span class="badge ${x.online ? "online" : "offline"}">${x.online ? "Online" : "Offline"}</span></td>
    </tr>`).join("");
  const totalPages = Math.max(1, Math.ceil(d.total / d.limit));
  root().innerHTML = `
    <div class="filters">
      <input class="input" id="f-search" placeholder="Search device id…" value="${esc(q.search || "")}" />
      <select class="input" id="f-online">
        <option value="">Any status</option>
        <option value="online" ${q.online === "online" ? "selected" : ""}>Online</option>
        <option value="offline" ${q.online === "offline" ? "selected" : ""}>Offline</option>
      </select>
      <button class="btn" id="f-apply">Apply</button>
    </div>
    <div class="table-wrap"><table>
      <thead><tr><th>Device</th><th>CPU</th><th>GPU</th><th>RAM</th><th>Windows</th><th>Version</th><th>First seen</th><th>Last seen</th><th>Status</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="9"><div class="empty">No devices match.</div></td></tr>`}</tbody>
    </table></div>
    <div style="display:flex;justify-content:space-between;align-items:center;margin-top:14px">
      <span class="muted">${fmt(d.total)} devices · page ${d.page} / ${totalPages}</span>
      <span>
        <button class="btn btn-ghost" id="f-prev" ${d.page <= 1 ? "disabled" : ""}>Prev</button>
        <button class="btn btn-ghost" id="f-next" ${d.page >= totalPages ? "disabled" : ""}>Next</button>
      </span>
    </div>`;
  $("#f-apply").addEventListener("click", () => {
    state.devicesQuery = { search: $("#f-search").value, online: $("#f-online").value };
    state.devicesPage = 1;
    render();
  });
  $("#f-prev").addEventListener("click", () => { state.devicesPage = Math.max(1, state.devicesPage - 1); render(); });
  $("#f-next").addEventListener("click", () => { state.devicesPage += 1; render(); });
  document.querySelectorAll(".row-link").forEach((tr) =>
    tr.addEventListener("click", () => openDevice(tr.dataset.id)));
  $("#updated-at").textContent = "Updated just now";
}

async function openDevice(id) {
  let d;
  try { d = await api("admin-data?resource=device&id=" + encodeURIComponent(id)); }
  catch { return toast("Could not load device.", true); }
  const dev = d.device;
  const overlay = document.createElement("div");
  overlay.className = "modal-backdrop";
  overlay.innerHTML = `<div class="card modal-card">
    <div class="modal-head">
      <h2>Device ${esc(dev.id.slice(0, 8))}…</h2>
      <button class="btn btn-ghost" id="dev-close">Close</button>
    </div>
    <div class="bar-list">
      ${detailRow("Status", dev.deleted_at ? "Deleted" : (new Date(dev.last_seen) > new Date(Date.now() - 180000) ? "Online" : "Offline"))}
      ${detailRow("App version", dev.app_version)}
      ${detailRow("CPU", dev.cpu_model)}
      ${detailRow("Cores / Logical", `${dev.cpu_cores ?? "—"} / ${dev.cpu_logical ?? "—"}`)}
      ${detailRow("GPU", dev.gpu_model)}
      ${detailRow("RAM", dev.ram_gb != null ? dev.ram_gb + " GB" : "—")}
      ${detailRow("Windows", `${dev.os_edition ?? ""} ${dev.os_version ?? ""}`.trim())}
      ${detailRow("Architecture", dev.os_arch)}
      ${detailRow("Display", dev.display_width ? `${dev.display_width}×${dev.display_height}` : "—")}
      ${detailRow("Consent", dev.consent ? "Granted" : "Not granted")}
      ${detailRow("First seen", fmtDate(dev.first_seen))}
      ${detailRow("Last seen", fmtDate(dev.last_seen))}
      ${detailRow("Launches", dev.launch_count)}
    </div>
  </div>`;
  document.body.appendChild(overlay);
  const close = () => overlay.remove();
  $("#dev-close").addEventListener("click", close);
  overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });
}
function detailRow(k, v) {
  return `<div style="display:flex;justify-content:space-between;gap:16px;padding:8px 0;border-bottom:1px solid var(--border)">
    <span class="muted">${k}</span><span style="text-align:right">${esc(v ?? "—")}</span></div>`;
}

// ---------- Hardware ----------
async function renderHardware() {
  const d = await api("admin-data?resource=hardware");
  const cats = d.categories.map((c) => barRow(c.category, c.count, Math.max(...d.categories.map((x) => x.count), 1))).join("");
  root().innerHTML = `
    <div class="card" style="margin-bottom:16px">
      <strong>Hardware capability categories</strong>
      <div class="stat-sub" style="margin-top:8px">${d.criteria.map(esc).join("<br>")}</div>
      <div class="stat-sub" style="margin-top:8px">${esc(d.disclaimer)}</div>
    </div>
    <div class="grid cols-2">
      <div class="card"><h3>Category distribution</h3><div class="bar-list">${cats || '<div class="empty">No data.</div>'}</div></div>
      <div class="card"><h3>RAM distribution</h3><div class="bar-list">${dist(d.ram, (x) => x.label + " GB")}</div></div>
      <div class="card"><h3>Top CPUs</h3><div class="bar-list">${dist(d.cpus)}</div></div>
      <div class="card"><h3>Top GPUs</h3><div class="bar-list">${dist(d.gpus)}</div></div>
      <div class="card"><h3>Windows versions</h3><div class="bar-list">${dist(d.windows)}</div></div>
      <div class="card"><h3>CPU core counts</h3><div class="bar-list">${dist(d.cores, (x) => x.label + " cores")}</div></div>
    </div>`;
  $("#updated-at").textContent = "Updated just now";
}
function dist(items, labelFn = (x) => x.label) {
  if (!items || !items.length) return '<div class="empty">No data yet.</div>';
  const max = Math.max(...items.map((x) => x.count), 1);
  return items.map((x) => barRow(labelFn(x), x.count, max)).join("");
}
function barRow(label, count, max) {
  const pct = Math.round((count / (max || 1)) * 100);
  return `<div class="bar-row">
    <span title="${esc(label)}">${esc(label)}</span>
    <span class="bar-track"><span class="bar-fill" data-w="${pct}"></span></span>
    <span class="bar-num">${fmt(count)}</span></div>`;
}

// ---------- Downloads ----------
async function renderDownloads() {
  const d = await api("admin-data?resource=downloads");
  const perDay = d.per_day.map((x) => barRow(x.day, x.count, Math.max(...d.per_day.map((y) => y.count), 1))).join("");
  const perVer = d.per_version.map((x) => barRow(x.version, x.count, d.per_version[0]?.count || 1)).join("");
  root().innerHTML = `
    <div class="grid cols-3">
      ${statCard("Total Downloads", d.per_version.reduce((a, b) => a + b.count, 0), "All time", "download")}
      ${statCard("Downloads · 24h", d.last_24h, "Last 24 hours", "download")}
      ${statCard("Releases tracked", d.per_version.length, "Distinct versions", "layers")}
    </div>
    <div class="section-title">Downloads per day (last 30 days)</div>
    <div class="card"><div class="bar-list">${perDay || '<div class="empty">No downloads recorded.</div>'}</div></div>
    <div class="section-title">Downloads per release</div>
    <div class="card"><div class="bar-list">${perVer || '<div class="empty">No downloads recorded.</div>'}</div></div>`;
  $("#updated-at").textContent = "Updated just now";
}

// ---------- Versions ----------
async function renderVersions() {
  const d = await api("admin-data?resource=versions");
  const rows = d.versions.map((v) => `
    <tr><td>${esc(v.version)}</td><td>${fmt(v.count)}</td><td>${fmt(v.online)}</td></tr>`).join("");
  root().innerHTML = `
    <div class="table-wrap"><table>
      <thead><tr><th>Version</th><th>Installations</th><th>Online now</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="3"><div class="empty">No version data.</div></td></tr>`}</tbody>
    </table></div>`;
  $("#updated-at").textContent = "Updated just now";
}

// ---------- Activity ----------
async function renderActivity() {
  const d = await api("admin-data?resource=activity");
  const launches = d.launches.map((x) => barRow(x.day, x.count, Math.max(...d.launches.map((y) => y.count), 1))).join("");
  const beats = d.heartbeats.map((x) => barRow(x.day, x.count, Math.max(...d.heartbeats.map((y) => y.count), 1))).join("");
  root().innerHTML = `
    <div class="section-title">Launches per day (last 30 days)</div>
    <div class="card"><div class="bar-list">${launches || '<div class="empty">No launches recorded.</div>'}</div></div>
    <div class="section-title">Heartbeats per day (last 30 days)</div>
    <div class="card"><div class="bar-list">${beats || '<div class="empty">No heartbeats recorded.</div>'}</div></div>`;
  $("#updated-at").textContent = "Updated just now";
}

// ---------- Settings ----------

async function renderNotifications() {
  const el = root();
  let list = [];
  try {
    const data = await api("admin-notifications");
    list = data.notifications || [];
  } catch (e) {
    el.innerHTML = `<div class="card"><div class="empty">Failed to load notifications.</div></div>`;
    return;
  }
  el.innerHTML = `<div class="card"><table><thead><tr><th>Title</th><th>Type</th><th>Status</th><th>Published</th></tr></thead><tbody>` +
    list.map(n => `<tr><td>${n.title}</td><td>${n.type}</td><td>${n.status}</td><td>${n.publish_at || "—"}</td><td><button class="btn-sm" data-del="${n.id}">Delete</button> <button class="btn-sm" data-tog="${n.id}" data-st="${n.status}">${n.status==="published"?"Unpublish":"Publish"}</button></td></tr>`).join("") +
    `</tbody></table></div>
    <div class="card" style="margin-top:16px;">
      <h3>Create Notification</h3>
      <form id="notif-form">
        <label class="field-label">Title</label>
        <input class="input" id="n-title" required />
        <label class="field-label">Message</label>
        <textarea class="input" id="n-msg" required></textarea>
        <label class="field-label">Type</label>
        <select class="input" id="n-type">
          <option value="announcement">Announcement</option>
          <option value="update">Update</option>
          <option value="release">Release</option>
          <option value="notice">Notice</option>
          <option value="maintenance">Maintenance</option>
          <option value="warning">Warning</option>
        </select>
        <label class="field-label">Status</label>
        <select class="input" id="n-status">
          <option value="draft">Draft</option>
          <option value="published">Published</option>
        </select>
        <button class="btn" type="submit" style="margin-top:12px;">Create</button>
      </form>
    </div>`;
  const form = document.getElementById("notif-form");
  if (form) form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api("admin-notifications", {
        method: "POST",
        body: JSON.stringify({
          title: document.getElementById("n-title").value,
          message: document.getElementById("n-msg").value,
          type: document.getElementById("n-type").value,
          status: document.getElementById("n-status").value,
        }),
      });
      toast("Notification created.");
      render();
    } catch (ex) { toast(ex.message || "Failed", true); }
  };
}


async function renderReleases() {
  const el = root();
  let list = [];
  try {
    const data = await api("admin-releases");
    list = data.releases || [];
  } catch (e) {
    el.innerHTML = `<div class="card"><div class="empty">Failed to load releases.</div></div>`;
    return;
  }
  el.innerHTML = `<div class="card"><table><thead><tr><th>Version</th><th>Title</th><th>Status</th><th>Date</th><th>Actions</th></tr></thead><tbody>` +
    list.map(r => `<tr><td>${r.version}</td><td>${r.title}</td><td>${r.status}</td><td>${r.release_date || "—"}</td><td><button class="btn-sm" data-delrel="${r.id}" data-st="${r.status}">Delete</button></td></tr>`).join("") +
    `</tbody></table></div>
    <div class="card" style="margin-top:16px;">
      <h3>Create Release (Draft)</h3>
      <form id="rel-form">
        <label class="field-label">Version</label>
        <input class="input" id="r-version" required />
        <label class="field-label">Title</label>
        <input class="input" id="r-title" required />
        <label class="field-label">Download URL</label>
        <input class="input" id="r-url" />
        <label class="field-label">Notes</label>
        <textarea class="input" id="r-notes"></textarea>
        <label class="field-label">Status</label>
        <select class="input" id="r-status">
          <option value="draft">Draft</option>
          <option value="published">Published</option>
        </select>
        <button class="btn" type="submit" style="margin-top:12px;">Create</button>
      </form>
    </div>`;
  const form = document.getElementById("rel-form");
  if (form) form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api("admin-releases", {
        method: "POST",
        body: JSON.stringify({
          version: document.getElementById("r-version").value,
          title: document.getElementById("r-title").value,
          download_url: document.getElementById("r-url").value || null,
          notes: document.getElementById("r-notes").value || null,
          status: document.getElementById("r-status").value,
          release_date: new Date().toISOString(),
        }),
      });
      toast("Release created.");
      render();
    } catch (ex) { toast(ex.message || "Failed", true); }
  };
  el.querySelectorAll("[data-delrel]").forEach(b => b.onclick = async () => {
    if (!confirm("Delete this draft release?")) return;
    try { await api("admin-releases?id=" + b.dataset.delrel, { method: "DELETE" }); toast("Deleted."); render(); }
    catch (e) { toast(e.message || "Failed", true); }
  });
}

function renderSettings() {
  root().innerHTML = `
    <div class="grid cols-2">
      <div class="card">
        <h3>Data & Privacy</h3>
        <div class="bar-list" style="margin-top:10px">
          ${detailRow("Telemetry", "Optional · consent required")}
          ${detailRow("Identifiers", "Random anonymous install UUID")}
          ${detailRow("Collected", "CPU, GPU, RAM, Windows, display, version")}
          ${detailRow("Not collected", "Names, IPs, MACs, serials, files")}
          ${detailRow("Retention", "Until user deletes or revokes consent")}
        </div>
      </div>
      <div class="card">
        <h3>Session</h3>
        <div class="bar-list" style="margin-top:10px">
          ${detailRow("Auth", "Server-side session · httpOnly cookie")}
          ${detailRow("Expiry", "8 hours")}
          ${detailRow("Protection", "Rate-limited login · bcrypt/env password")}
        </div>
        <button class="btn btn-ghost" id="settings-logout" style="margin-top:16px">Sign out</button>
      </div>
    </div>`;
  $("#settings-logout").addEventListener("click", doLogout);
  $("#updated-at").textContent = "";
}

// ---------- Auto refresh ----------
function startAutoRefresh() {
  stopAutoRefresh();
  state.timer = setInterval(() => {
    if (state.view === "overview" || state.view === "live") render();
  }, 15000);
}
function stopAutoRefresh() {
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
}

// ---------- Wire up ----------
function init() {
  $("#login-form").addEventListener("submit", doLogin);
  $("#refresh-btn").addEventListener("click", render);
  $("#nav").addEventListener("click", (e) => {
    const btn = e.target.closest(".nav-item");
    if (btn) navigate(btn.dataset.view);
  });
  checkSession();
}

init();