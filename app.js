"use strict";
/* MultiTask Hub — app quản lý tổng hợp: Việc / Ghi chú / Lịch / Bài đăng.
   Dữ liệu localStorage; cấu trúc item sẵn sàng đồng bộ Supabase sau này. */

const TYPES = ["task", "note", "event", "post"];
const TYPE_LABEL = { task: "Việc", note: "Ghi chú", event: "Lịch hẹn", post: "Bài đăng" };
const TASK_STATUS = { chua_lam: "Chưa làm", dang_lam: "Đang làm", xong: "Xong" };
const POST_STATUS = { y_tuong: "Ý tưởng", dang_lam: "Đang làm", cho_dang: "Chờ đăng", da_dang: "Đã đăng", tam_dung: "Tạm dừng" };
const CHECK_ITEMS = [
  ["hook", "Hook 3 giây đầu rõ một điểm nóng"],
  ["format", "Full màn hình 9:16, không viền đen"],
  ["caption", "Caption xong"],
  ["hashtag", "Hashtag đủ và đúng chủ đề"],
  ["cover", "Ảnh bìa xong"],
  ["review", "Xem lại toàn bộ trước khi đăng"],
];

function uid() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}
function nowIso() { return new Date().toISOString(); }
function stripAccents(s) {
  return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
}
function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function safeUrl(u) { return /^https?:\/\//i.test(String(u || "")) ? String(u) : ""; }
function numOrNull(v) {
  if (v === "" || v == null) return null;
  const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : null;
}

/* Ngày dạng YYYY-MM-DD là ngày lịch địa phương, KHÔNG phải mốc UTC.
   Tách rõ với timestamp có giờ/múi giờ để tránh lùi 1 ngày ở múi giờ âm UTC. */
const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
function isDateOnly(s) {
  if (typeof s !== "string") return false;
  const m = DATE_ONLY_RE.exec(s);
  if (!m) return false;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return d.getFullYear() === +m[1] && d.getMonth() === +m[2] - 1 && d.getDate() === +m[3];
}
function parseLocalDate(s) {
  if (s instanceof Date) return s;
  if (isDateOnly(s)) { const m = DATE_ONLY_RE.exec(s); return new Date(+m[1], +m[2] - 1, +m[3]); }
  return new Date(s);
}
function dateKey(d) {
  if (isDateOnly(d)) return d;
  const x = parseLocalDate(d);
  if (isNaN(x)) return "";
  return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
}
/* Cộng ngày lịch, giữ nguyên giờ địa phương (không lệch qua mốc DST). */
function addDaysCalendar(date, days) {
  const d = parseLocalDate(date);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days,
    d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
}
function startOfDay(date) {
  const d = parseLocalDate(date);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/* Trường extra hợp lệ theo từng loại; đổi loại thì trường cũ bị dọn. */
const EXTRA_KEYS = {
  task: ["note"],
  note: ["pinned", "note"],
  event: ["location", "repeatWeekly", "note"],
  post: ["topic", "scheduledDate", "date", "durationSec", "coverUrl", "caption",
    "hashtags", "views", "likes", "comments", "shares", "newFollowers", "checks", "note"],
};
const EXTRA_NUMERIC = ["durationSec", "views", "likes", "comments", "shares", "newFollowers"];
function cleanExtra(type, rawExtra) {
  const src = (rawExtra && typeof rawExtra === "object" && !Array.isArray(rawExtra)) ? rawExtra : {};
  const extra = {};
  for (const k of EXTRA_KEYS[type] || []) {
    if (!(k in src)) continue;
    if (EXTRA_NUMERIC.includes(k)) extra[k] = numOrNull(src[k]);
    else if (k === "pinned" || k === "repeatWeekly") extra[k] = !!src[k];
    else if (k === "scheduledDate" || k === "date") extra[k] = isDateOnly(src[k]) ? src[k] : "";
    else if (k === "coverUrl") extra[k] = safeUrl(String(src[k] || "").trim());
    else if (k === "checks") {
      extra.checks = {};
      if (src.checks && typeof src.checks === "object" && !Array.isArray(src.checks))
        for (const [ck] of CHECK_ITEMS) extra.checks[ck] = !!src.checks[ck];
    } else extra[k] = String(src[k] == null ? "" : src[k]);
  }
  return extra;
}

function normalizeItem(raw) {
  const type = TYPES.includes(raw && raw.type) ? raw.type : "note";
  const extra = cleanExtra(type, raw && raw.extra);
  let status = String((raw && raw.status) || "");
  if (type === "task" && !TASK_STATUS[status]) status = "chua_lam";
  if (type === "post" && !POST_STATUS[status]) status = "y_tuong";
  if (type === "note" || type === "event") status = status || "active";
  return {
    id: String((raw && raw.id) || uid()),
    type,
    title: String((raw && raw.title) || "").slice(0, 200),
    body: String((raw && raw.body) || ""),
    status,
    start_at: (raw && raw.start_at) || null,
    due_at: (raw && raw.due_at) || null,
    priority: ["cao", "thap"].includes(raw && raw.priority) ? raw.priority : "",
    tags: Array.isArray(raw && raw.tags) ? raw.tags.map(String).filter(Boolean) : [],
    extra,
    created_at: (raw && raw.created_at) || nowIso(),
    updated_at: (raw && raw.updated_at) || nowIso(),
  };
}

function addItem(items, raw) {
  const it = normalizeItem(raw);
  if (!it.title.trim()) throw new Error("Thiếu tiêu đề");
  return [...items, it];
}
function updateItem(items, id, patch) {
  return items.map(it => it.id === id
    ? normalizeItem({ ...it, ...patch, id: it.id, created_at: it.created_at, updated_at: nowIso() })
    : it);
}
function deleteItem(items, id) { return items.filter(it => it.id !== id); }

function itemSearchText(it) {
  const e = it.extra || {};
  return stripAccents([it.title, it.body, (it.tags || []).join(" "),
    e.topic, e.caption, e.hashtags, e.location, e.note].join(" "));
}
function searchItems(items, query) {
  const words = stripAccents(query).split(/\s+/).filter(Boolean);
  if (!words.length) return items.slice();
  return items.filter(it => { const t = itemSearchText(it); return words.every(w => t.includes(w)); });
}

/* Mở rộng hẹn lặp hằng tuần thành các lần xuất hiện trong [from, to].
   Cộng 7 ngày lịch (không cộng ms cố định) để giữ giờ địa phương qua DST. */
function expandEvents(items, from, to) {
  const out = [];
  for (const it of items) {
    if (it.type !== "event" || !it.start_at) continue;
    let at = parseLocalDate(it.start_at);
    if (isNaN(at)) continue;
    if (it.extra && it.extra.repeatWeekly) {
      if (at < from) {
        const weeks = Math.floor((startOfDay(from) - startOfDay(at)) / (7 * 24 * 3600 * 1000));
        if (weeks > 0) at = addDaysCalendar(at, weeks * 7);
        while (at < from) at = addDaysCalendar(at, 7);
      }
      while (at <= to) { out.push({ item: it, at }); at = addDaysCalendar(at, 7); }
    } else if (at >= from && at <= to) {
      out.push({ item: it, at });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}
/* Hẹn sắp tới tính từ đầu hôm nay, không bỏ sót hẹn sáng nay đã qua giờ. */
function upcomingEvents(items, now = new Date(), days = 30) {
  return expandEvents(items, startOfDay(now), addDaysCalendar(startOfDay(now), days));
}
function isLatePost(it, today = new Date()) {
  return !!(it && it.type === "post" && it.status !== "da_dang" &&
    it.extra && isDateOnly(it.extra.scheduledDate) && it.extra.scheduledDate < dateKey(today));
}

function todayBuckets(items, today = new Date()) {
  const tk = dateKey(today);
  const dayStart = startOfDay(today);
  const dayEnd = new Date(addDaysCalendar(dayStart, 1).getTime() - 1);
  const tasksDue = items.filter(it => it.type === "task" && it.status !== "xong" && it.due_at && dateKey(it.due_at) <= tk)
    .sort((a, b) => String(a.due_at).localeCompare(String(b.due_at)));
  const eventsToday = expandEvents(items, dayStart, dayEnd);
  /* Gồm cả bài trễ lịch (quá ngày dự kiến, chưa đăng) để không bị quên. */
  const scheduled = items.filter(it => it.type === "post" && it.status !== "da_dang" &&
      it.extra && isDateOnly(it.extra.scheduledDate))
    .sort((a, b) => a.extra.scheduledDate.localeCompare(b.extra.scheduledDate));
  const postsSoon = [...scheduled.filter(it => it.extra.scheduledDate < tk),
    ...scheduled.filter(it => it.extra.scheduledDate >= tk).slice(0, 7)];
  const pinnedNotes = items.filter(it => it.type === "note" && it.extra && it.extra.pinned);
  return { tasksDue, eventsToday, postsSoon, pinnedNotes };
}

function serializeBackup(items) {
  return JSON.stringify({ app: "multitask-hub", version: 1, exported_at: nowIso(), items }, null, 2);
}
const BACKUP_ERROR = "File không đúng định dạng backup MultiTask Hub. Dữ liệu hiện tại được giữ nguyên.";
function isPlainObject(v) { return !!v && typeof v === "object" && !Array.isArray(v); }
function isValidBackupItem(it) {
  if (!isPlainObject(it)) return false;
  if (!TYPES.includes(it.type)) return false;
  if (typeof it.title !== "string" || !it.title.trim()) return false;
  for (const k of ["body", "status", "priority", "created_at", "updated_at"])
    if (it[k] != null && typeof it[k] !== "string") return false;
  for (const k of ["start_at", "due_at"]) {
    if (it[k] == null || it[k] === "") continue;
    if (typeof it[k] !== "string" || (!isDateOnly(it[k]) && isNaN(parseLocalDate(it[k])))) return false;
  }
  if (it.id != null && typeof it.id !== "string" && typeof it.id !== "number") return false;
  if (it.tags != null && (!Array.isArray(it.tags) || it.tags.some(t => typeof t !== "string"))) return false;
  if (it.extra != null && !isPlainObject(it.extra)) return false;
  return true;
}
function parseBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch (e) { throw new Error(BACKUP_ERROR); }
  if (!isPlainObject(data) || data.app !== "multitask-hub" || !Array.isArray(data.items))
    throw new Error(BACKUP_ERROR);
  if (data.version != null && data.version !== 1) throw new Error(BACKUP_ERROR);
  if (!data.items.every(isValidBackupItem)) throw new Error(BACKUP_ERROR);
  const seenIds = new Set();
  for (const it of data.items) {
    if (it.id == null || it.id === "") continue;
    const id = String(it.id);
    if (seenIds.has(id))
      throw new Error(`File backup có mục trùng id "${id}". Dữ liệu hiện tại được giữ nguyên.`);
    seenIds.add(id);
  }
  return data.items.map(normalizeItem);
}
function csvCell(v) {
  let s = String(v == null ? "" : v);
  if (/^\s*[=+\-@]/.test(s) || /^[\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}
function toCsv(items) {
  const extraCols = ["location", "repeatWeekly", "pinned", "topic", "scheduledDate", "date",
    "durationSec", "coverUrl", "caption", "hashtags", "views", "likes", "comments",
    "shares", "newFollowers", "checks"];
  const head = ["type", "title", "status", "priority", "start_at", "due_at", "tags", "body",
    ...extraCols, "created_at", "updated_at"];
  const rows = items.map(it => {
    const e = it.extra || {};
    const extraVals = extraCols.map(k => {
      if (k === "checks") return e.checks ? CHECK_ITEMS.filter(([ck]) => e.checks[ck]).map(([ck]) => ck).join("; ") : "";
      if (k === "repeatWeekly" || k === "pinned") return e[k] ? "true" : "";
      return e[k] == null ? "" : e[k];
    });
    return [it.type, it.title, it.status, it.priority, it.start_at || "", it.due_at || "",
      (it.tags || []).join("; "), it.body, ...extraVals, it.created_at, it.updated_at]
      .map(csvCell).join(",");
  });
  return [head.join(","), ...rows].join("\n");
}
/* Lưu vào storage, bắt lỗi đầy/bị chặn thay vì ném lỗi thô. */
function saveToStorage(storage, key, items) {
  try {
    storage.setItem(key, serializeBackup(items));
    return { ok: true };
  } catch (e) {
    return { ok: false, error: "Không lưu được dữ liệu vào trình duyệt (bộ nhớ đầy hoặc bị chặn). " +
      "Hãy bấm Backup JSON để sao lưu ngay, rồi xóa bớt dữ liệu trang cũ." };
  }
}
/* Ghi thay đổi theo kiểu giao dịch: chỉ nhận trạng thái mới khi lưu thành công.
   Lưu thất bại (đầy/bị chặn) thì giữ nguyên trạng thái cũ trong bộ nhớ,
   tránh cảnh màn hình báo thành công giả mà dữ liệu thực tế chưa được lưu. */
function commitItems(current, next, storage, key) {
  const r = saveToStorage(storage, key, next);
  return r.ok ? { ok: true, items: next } : { ok: false, items: current, error: r.error };
}
function checkProgress(it) {
  const checks = (it.extra && it.extra.checks) || {};
  const done = CHECK_ITEMS.filter(([k]) => checks[k]).length;
  return { done, total: CHECK_ITEMS.length };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { TYPES, TASK_STATUS, POST_STATUS, CHECK_ITEMS, uid, stripAccents, normalizeItem,
    addItem, updateItem, deleteItem, searchItems, expandEvents, upcomingEvents, todayBuckets,
    serializeBackup, parseBackup, toCsv, csvCell, checkProgress, dateKey, isDateOnly,
    parseLocalDate, addDaysCalendar, startOfDay, isLatePost, saveToStorage, commitItems, safeUrl };
}

/* ===== Giao diện (chỉ chạy trong trình duyệt) ===== */
if (typeof document !== "undefined") {
  const cfg = window.APP_CONFIG || {};
  const STORAGE_KEY = cfg.storageKey || "multitask-hub-v1";
  let items = load();
  let tab = "today";
  let postFilter = "";
  let taskFilter = "";
  let calCursor = new Date(); calCursor.setDate(1);

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return parseBackup(raw);
    } catch (e) { /* dữ liệu hỏng thì dùng seed */ }
    return (window.SEED_ITEMS || []).map(normalizeItem);
  }
  /* Chỉ cập nhật items + báo thành công khi ghi storage thành công.
     Thất bại: giữ nguyên dữ liệu cũ, cảnh báo rõ thay đổi chưa được lưu. */
  function commit(next) {
    const r = commitItems(items, next, localStorage, STORAGE_KEY);
    items = r.items;
    if (!r.ok) alert(r.error + " Thay đổi vừa rồi chưa được lưu và đã hoàn tác.");
    return r.ok;
  }
  const $ = s => document.querySelector(s);
  const view = $("#view");
  let toastTimer = null;
  function showToast(msg) {
    const el = $("#toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
  }

  function fmtDate(s) {
    if (!s) return "";
    const d = parseLocalDate(s);
    return isNaN(d) ? s : d.toLocaleDateString("vi-VN");
  }
  function fmtDateTime(d) {
    return d.toLocaleString("vi-VN", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  }
  function tagsHtml(it) {
    return (it.tags || []).map(t => `<span class="tag">#${esc(t)}</span>`).join(" ");
  }

  function cardHtml(it, extraMeta) {
    const e = it.extra || {};
    let badges = `<span class="badge">${TYPE_LABEL[it.type]}</span>`;
    if (it.type === "task") {
      badges += `<span class="badge ${it.status === "xong" ? "done" : ""}">${TASK_STATUS[it.status]}</span>`;
      if (it.priority === "cao") badges += `<span class="badge cao">Ưu tiên cao</span>`;
      if (it.due_at && it.status !== "xong" && dateKey(it.due_at) < dateKey(new Date()))
        badges += `<span class="badge overdue">Quá hạn</span>`;
    }
    if (it.type === "post") {
      badges += `<span class="badge">${POST_STATUS[it.status]}</span>`;
      if (isLatePost(it)) badges += `<span class="badge overdue">Trễ lịch</span>`;
    }
    if (it.type === "note" && e.pinned) badges += `<span class="badge pin">📌 Đã ghim</span>`;
    let meta = extraMeta || "";
    if (it.type === "task" && it.due_at) meta += `Hạn: ${fmtDate(it.due_at)}<br>`;
    if (it.type === "event" && it.start_at) meta += `${fmtDateTime(parseLocalDate(it.start_at))}${e.repeatWeekly ? " · lặp hằng tuần" : ""}${e.location ? " · " + esc(e.location) : ""}<br>`;
    if (it.type === "post") {
      if (e.topic) meta += `Chủ đề: ${esc(e.topic)}<br>`;
      if (e.scheduledDate) meta += `Dự kiến đăng: ${fmtDate(e.scheduledDate)}<br>`;
      if (e.date) meta += `Đã đăng: ${fmtDate(e.date)}<br>`;
      const st = [["views", "coi"], ["likes", "thích"], ["comments", "bình luận"], ["shares", "chia sẻ"], ["newFollowers", "follower mới"]]
        .filter(([k]) => e[k] != null).map(([k, l]) => `${Number(e[k]).toLocaleString("vi-VN")} ${l}`).join(" · ");
      if (st) meta += st + "<br>";
      const p = checkProgress(it);
      meta += `Checklist: ${p.done}/${p.total}<div class="progress"><i style="width:${p.done / p.total * 100}%"></i></div>`;
    }
    if (it.body) meta += esc(it.body.slice(0, 160)) + (it.body.length > 160 ? "…" : "") + "<br>";
    if (it.tags && it.tags.length) meta += tagsHtml(it);
    const cover = it.type === "post" && safeUrl(e.coverUrl)
      ? `<img src="${esc(safeUrl(e.coverUrl))}" alt="" onerror="this.style.display='none'">` : "";
    const copyBtn = it.type === "post" && (e.caption || e.hashtags)
      ? `<button class="btn small" data-copy="${esc(it.id)}">Copy caption + hashtag</button>` : "";
    return `<article class="card" data-open="${esc(it.id)}">${cover}<h3>${esc(it.title)}</h3>
      <div>${badges}</div><div class="meta">${meta}</div>${copyBtn}</article>`;
  }
  function grid(list, emptyMsg) {
    return list.length ? `<div class="grid">${list.map(it => cardHtml(it)).join("")}</div>`
      : `<div class="empty">${emptyMsg}</div>`;
  }

  function renderToday() {
    const b = todayBuckets(items);
    const tk = dateKey(new Date());
    view.innerHTML = `
      <section class="panel"><h2>Thêm nhanh</h2>
        <div class="quickadd">
          <input id="quickTitle" placeholder="Gõ nhanh rồi bấm Thêm…">
          <select id="quickType">
            <option value="task">Việc</option><option value="note">Ghi chú</option>
            <option value="event">Lịch hẹn</option><option value="post">Bài đăng</option>
          </select>
          <button class="btn primary" id="quickAdd">Thêm</button>
        </div></section>
      <section class="panel"><h2>Việc đến hạn / quá hạn (${b.tasksDue.length})</h2>
        ${grid(b.tasksDue, "Không có việc nào đến hạn. Thêm việc ở tab Việc.")}</section>
      <section class="panel"><h2>Lịch hẹn hôm nay (${b.eventsToday.length})</h2>
        ${b.eventsToday.length ? `<div class="grid">${b.eventsToday.map(x => cardHtml(x.item, fmtDateTime(x.at) + "<br>")).join("")}</div>`
          : `<div class="empty">Hôm nay không có hẹn nào.</div>`}</section>
      <section class="panel"><h2>Bài sắp đăng / trễ lịch (${b.postsSoon.length})</h2>
        ${grid(b.postsSoon, "Chưa có bài nào lên lịch đăng.")}</section>
      ${b.pinnedNotes.length ? `<section class="panel"><h2>Ghi chú đã ghim</h2>${grid(b.pinnedNotes, "")}</section>` : ""}`;
    $("#quickAdd").onclick = () => {
      const title = $("#quickTitle").value.trim();
      if (!title) { showToast("Hãy nhập tiêu đề trước khi thêm."); $("#quickTitle").focus(); return; }
      const type = $("#quickType").value;
      const raw = { type, title };
      if (type === "task") raw.due_at = tk;
      if (type === "event") raw.start_at = tk + "T09:00";
      if (!commit(addItem(items, raw))) return; // giữ nguyên ô nhập để thử lại
      render();
      const where = { task: "ở danh sách Việc đến hạn phía dưới", note: "xem ở tab Ghi chú",
        event: "ở Lịch hẹn hôm nay phía dưới", post: "xem ở tab Bài đăng" }[type];
      showToast(`Đã thêm ${TYPE_LABEL[type].toLowerCase()} “${title}” — ${where}.`);
    };
    $("#quickTitle").onkeydown = e => { if (e.key === "Enter") $("#quickAdd").click(); };
  }

  function renderTasks() {
    let list = items.filter(it => it.type === "task");
    if (taskFilter) list = list.filter(it => it.status === taskFilter);
    list.sort((a, b) => (a.status === "xong") - (b.status === "xong") ||
      String(a.due_at || "9999").localeCompare(String(b.due_at || "9999")));
    const f = [["", "Tất cả"], ...Object.entries(TASK_STATUS)];
    view.innerHTML = `<div class="filters">${f.map(([v, l]) =>
      `<button class="btn small ${taskFilter === v ? "on" : ""}" data-tf="${v}">${l}</button>`).join("")}</div>
      ${grid(list, "Chưa có việc nào. Bấm + Thêm để tạo việc đầu tiên.")}`;
    view.querySelectorAll("[data-tf]").forEach(b => b.onclick = () => { taskFilter = b.dataset.tf; render(); });
  }

  function renderNotes() {
    const list = items.filter(it => it.type === "note")
      .sort((a, b) => ((b.extra.pinned ? 1 : 0) - (a.extra.pinned ? 1 : 0)) ||
        String(b.updated_at).localeCompare(String(a.updated_at)));
    view.innerHTML = grid(list, "Chưa có ghi chú nào. Bấm + Thêm để ghi nhanh một ý.");
  }

  function renderCalendar() {
    const y = calCursor.getFullYear(), m = calCursor.getMonth();
    const first = new Date(y, m, 1);
    const startDow = (first.getDay() + 6) % 7; // Thứ Hai đầu tuần
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const rangeFrom = new Date(y, m, 1 - startDow);
    const rangeTo = new Date(y, m, daysInMonth + 7);
    const occ = expandEvents(items, rangeFrom, rangeTo);
    const byDay = {};
    occ.forEach(x => { (byDay[dateKey(x.at)] = byDay[dateKey(x.at)] || []).push({ cls: "", id: x.item.id, label: x.item.title }); });
    items.forEach(it => {
      if (it.type === "post" && it.extra.scheduledDate)
        (byDay[it.extra.scheduledDate] = byDay[it.extra.scheduledDate] || []).push({ cls: "post", id: it.id, label: "Đăng: " + it.title });
      if (it.type === "task" && it.due_at && it.status !== "xong")
        (byDay[dateKey(it.due_at)] = byDay[dateKey(it.due_at)] || []).push({ cls: "task", id: it.id, label: "Hạn: " + it.title });
    });
    let cells = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map(d => `<div class="cal-dow">${d}</div>`).join("");
    for (let i = 0; i < startDow; i++) cells += `<div></div>`;
    const tk = dateKey(new Date());
    for (let d = 1; d <= daysInMonth; d++) {
      const key = dateKey(new Date(y, m, d));
      const evs = (byDay[key] || []).map(e =>
        `<div class="cal-ev ${e.cls}" data-open="${esc(e.id)}" title="${esc(e.label)}">${esc(e.label)}</div>`).join("");
      cells += `<div class="cal-day ${key === tk ? "today" : ""}"><span class="d">${d}</span>${evs}</div>`;
    }
    const upcoming = upcomingEvents(items, new Date(), 30);
    view.innerHTML = `
      <section class="panel"><div class="cal-head">
        <button class="btn small" id="calPrev">‹ Tháng trước</button>
        <h2>Tháng ${m + 1}/${y}</h2>
        <button class="btn small" id="calNext">Tháng sau ›</button></div>
        <div class="calendar">${cells}</div></section>
      <section class="panel"><h2>Sắp tới (30 ngày)</h2>
        ${upcoming.length ? `<div class="grid">${upcoming.map(x => cardHtml(x.item, fmtDateTime(x.at) + "<br>")).join("")}</div>`
          : `<div class="empty">Chưa có lịch hẹn nào sắp tới. Bấm + Thêm, chọn Lịch hẹn.</div>`}</section>`;
    $("#calPrev").onclick = () => { calCursor.setMonth(m - 1); render(); };
    $("#calNext").onclick = () => { calCursor.setMonth(m + 1); render(); };
  }

  function renderPosts() {
    const all = items.filter(it => it.type === "post");
    const sum = k => all.reduce((s, it) => s + (Number(it.extra[k]) || 0), 0);
    let list = postFilter ? all.filter(it => it.status === postFilter) : all;
    list = list.slice().sort((a, b) =>
      String(b.extra.date || b.extra.scheduledDate || "").localeCompare(String(a.extra.date || a.extra.scheduledDate || "")));
    const f = [["", `Tất cả (${all.length})`],
      ...Object.entries(POST_STATUS).map(([v, l]) => [v, `${l} (${all.filter(i => i.status === v).length})`])];
    view.innerHTML = `
      <div class="stats">
        <div class="stat"><b>${all.length}</b><span>bài</span></div>
        <div class="stat"><b>${sum("views").toLocaleString("vi-VN")}</b><span>lượt coi</span></div>
        <div class="stat"><b>${sum("likes").toLocaleString("vi-VN")}</b><span>thích</span></div>
        <div class="stat"><b>${sum("comments").toLocaleString("vi-VN")}</b><span>bình luận</span></div>
        <div class="stat"><b>${sum("shares").toLocaleString("vi-VN")}</b><span>chia sẻ</span></div>
        <div class="stat"><b>${sum("newFollowers").toLocaleString("vi-VN")}</b><span>follower mới</span></div>
      </div>
      <div class="filters">${f.map(([v, l]) =>
        `<button class="btn small ${postFilter === v ? "on" : ""}" data-pf="${v}">${l}</button>`).join("")}</div>
      ${grid(list, "Chưa có bài đăng nào. Bấm + Thêm, chọn Bài đăng / Reel để bắt đầu.")}`;
    view.querySelectorAll("[data-pf]").forEach(b => b.onclick = () => { postFilter = b.dataset.pf; render(); });
  }

  function renderSearch(q) {
    const list = searchItems(items, q);
    view.innerHTML = `<section class="panel"><h2>Kết quả tìm “${esc(q)}” (${list.length})</h2>
      ${grid(list, "Không tìm thấy mục nào khớp.")}</section>`;
  }

  function render() {
    const q = $("#search").value.trim();
    document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t.dataset.tab === tab && !q));
    if (q) renderSearch(q);
    else if (tab === "today") renderToday();
    else if (tab === "task") renderTasks();
    else if (tab === "note") renderNotes();
    else if (tab === "event") renderCalendar();
    else renderPosts();
    bindCards();
  }
  function bindCards() {
    view.querySelectorAll("[data-open]").forEach(el => el.onclick = e => {
      if (e.target.closest("[data-copy]")) return;
      openEditor(el.dataset.open);
    });
    view.querySelectorAll("[data-copy]").forEach(b => b.onclick = async e => {
      e.stopPropagation();
      const it = items.find(i => i.id === b.dataset.copy);
      if (!it) return;
      const text = [it.extra.caption, it.extra.hashtags].filter(Boolean).join("\n\n");
      try { await navigator.clipboard.writeText(text); b.textContent = "Đã copy ✓"; }
      catch (err) { b.textContent = "Copy không được, mở bài để copy tay"; }
      setTimeout(() => { b.textContent = "Copy caption + hashtag"; }, 2000);
    });
  }

  /* ===== Editor ===== */
  const dlg = $("#editor"), form = $("#editorForm");
  $("#checkList").innerHTML = CHECK_ITEMS.map(([k, l]) =>
    `<label class="check"><input type="checkbox" name="check_${k}"> ${l}</label>`).join("");
  function syncSections() {
    const t = form.type.value;
    document.querySelectorAll("[data-sect]").forEach(s =>
      s.style.display = s.dataset.sect === t ? "" : "none");
    $("#editorTitle").textContent = (form.id.value ? "Sửa " : "Thêm ") + TYPE_LABEL[t].toLowerCase();
    $("#deleteBtn").style.visibility = form.id.value ? "visible" : "hidden";
  }
  form.type.onchange = syncSections;

  function openEditor(id, presetType) {
    form.reset();
    const it = id ? items.find(i => i.id === id) : null;
    form.id.value = it ? it.id : "";
    form.type.value = it ? it.type : (presetType || (tab !== "today" ? tab : "task"));
    if (it) {
      const e = it.extra || {};
      form.title.value = it.title; form.body.value = it.body || "";
      form.tags.value = (it.tags || []).join(", ");
      form.taskStatus.value = TASK_STATUS[it.status] ? it.status : "chua_lam";
      form.priority.value = it.priority || "";
      form.dueDate.value = it.due_at ? dateKey(it.due_at) : "";
      form.pinned.checked = !!e.pinned;
      form.startAt.value = it.start_at
        ? (isDateOnly(it.start_at) ? it.start_at + "T00:00" : String(it.start_at).slice(0, 16)) : "";
      form.location.value = e.location || "";
      form.repeatWeekly.checked = !!e.repeatWeekly;
      form.postStatus.value = POST_STATUS[it.status] ? it.status : "y_tuong";
      form.topic.value = e.topic || "";
      form.scheduledDate.value = e.scheduledDate || "";
      form.postedDate.value = e.date || "";
      form.durationSec.value = e.durationSec == null ? "" : e.durationSec;
      form.coverUrl.value = e.coverUrl || "";
      form.caption.value = e.caption || "";
      form.hashtags.value = e.hashtags || "";
      ["views", "likes", "comments", "shares", "newFollowers"].forEach(k =>
        form[k].value = e[k] == null ? "" : e[k]);
      CHECK_ITEMS.forEach(([k]) => form["check_" + k].checked = !!(e.checks && e.checks[k]));
    }
    syncSections();
    dlg.showModal();
  }

  form.onsubmit = e => {
    e.preventDefault();
    const type = form.type.value;
    if (!form.title.value.trim()) {
      alert("Tiêu đề không được để trống (toàn khoảng trắng cũng không được).");
      form.title.focus(); return;
    }
    if (type === "post" && form.coverUrl.value.trim() && !safeUrl(form.coverUrl.value.trim())) {
      alert("Link ảnh bìa phải bắt đầu bằng http:// hoặc https://. Hãy sửa lại link rồi bấm Lưu.");
      form.coverUrl.focus(); return;
    }
    const old = form.id.value ? items.find(i => i.id === form.id.value) : null;
    const extra = { ...((old && old.extra) || {}) };
    let status = "active", start_at = null, due_at = null, priority = "";
    if (type === "task") {
      status = form.taskStatus.value; priority = form.priority.value;
      due_at = form.dueDate.value || null;
    } else if (type === "note") {
      extra.pinned = form.pinned.checked;
    } else if (type === "event") {
      start_at = form.startAt.value || null;
      extra.location = form.location.value.trim();
      extra.repeatWeekly = form.repeatWeekly.checked;
    } else if (type === "post") {
      status = form.postStatus.value;
      extra.topic = form.topic.value.trim();
      extra.scheduledDate = form.scheduledDate.value;
      extra.date = form.postedDate.value;
      extra.durationSec = numOrNull(form.durationSec.value);
      extra.coverUrl = safeUrl(form.coverUrl.value.trim());
      extra.caption = form.caption.value;
      extra.hashtags = form.hashtags.value.trim();
      ["views", "likes", "comments", "shares", "newFollowers"].forEach(k =>
        extra[k] = numOrNull(form[k].value));
      extra.checks = {};
      CHECK_ITEMS.forEach(([k]) => extra.checks[k] = form["check_" + k].checked);
    }
    const raw = {
      type, title: form.title.value.trim(), body: form.body.value, status,
      start_at, due_at, priority,
      tags: form.tags.value.split(",").map(s => s.trim()).filter(Boolean), extra,
    };
    if (!commit(old ? updateItem(items, old.id, raw) : addItem(items, raw))) return; // giữ form mở
    dlg.close(); render();
  };
  $("#deleteBtn").onclick = () => {
    if (!form.id.value) return;
    const it = items.find(i => i.id === form.id.value);
    const repeatNote = it && it.type === "event" && it.extra && it.extra.repeatWeekly
      ? " Đây là hẹn lặp hằng tuần: xóa sẽ xóa cả chuỗi." : "";
    if (!confirm("Xóa mục này?" + repeatNote + " Không khôi phục được trừ khi có file Backup JSON.")) return;
    if (!commit(deleteItem(items, form.id.value))) return; // giữ form mở, mục chưa bị xóa
    dlg.close(); render();
  };
  $("#cancelBtn").onclick = () => dlg.close();
  $("#addBtn").onclick = () => openEditor(null);
  document.querySelectorAll(".tab").forEach(t => t.onclick = () => { tab = t.dataset.tab; $("#search").value = ""; render(); });
  $("#search").oninput = render;

  function download(name, text, mime) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: mime }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  $("#exportJson").onclick = () => download("multitask-hub-backup.json", serializeBackup(items), "application/json");
  $("#exportCsv").onclick = () => download("multitask-hub.csv", "\ufeff" + toCsv(items), "text/csv;charset=utf-8");
  $("#importJson").onclick = () => $("#importFile").click();
  $("#importFile").onchange = async e => {
    const file = e.target.files[0];
    try {
      if (!file) return;
      const imported = parseBackup(await file.text());
      if (!confirm(`Nhập ${imported.length} mục từ file? Dữ liệu hiện tại (${items.length} mục) sẽ được thay thế.`)) return;
      if (!commit(imported)) return; // dữ liệu cũ giữ nguyên, không toast thành công giả
      render();
      showToast(`Đã nhập ${imported.length} mục từ file backup.`);
    } catch (err) { alert("Không nhập được: " + err.message); }
    finally { e.target.value = ""; }
  };

  render();
}
