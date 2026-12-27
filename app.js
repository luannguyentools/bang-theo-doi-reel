"use strict";
const STATUSES = [
  ["y_tuong","Ý tưởng"],["dang_lam","Đang làm"],["cho_dang","Chờ đăng"],
  ["da_dang","Đã đăng"],["tam_dung","Tạm dừng"]
];
const CHECKS = [
  ["format","1080×1920, không viền đen"],["hashtags","Ít nhất 6 hashtag đúng chủ đề"],
  ["southern","Ngôn ngữ đúng vùng khán giả"],["voice","Giọng đúng mẫu đã chọn"],
  ["name","Đã hỏi giữ/bỏ tên"],["model","Đã duyệt hình mẫu"]
];
const CONFIG = window.APP_CONFIG || {};
const KEY = CONFIG.storageKey || "reel-tracker-v1";
let reels = load();
function load(){
  try{
    const raw = localStorage.getItem(KEY);
    if(raw){ const parsed = JSON.parse(raw); if(Array.isArray(parsed)) return parsed; }
  }catch(e){}
  return structuredClone(window.SEED_REELS || []);
}
function save(){ try{ localStorage.setItem(KEY, JSON.stringify(reels)); }catch(e){} }
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt = n => n == null ? "—" : Number(n).toLocaleString("vi-VN");
const tagCount = r => ((r.hashtags || "").match(/#/g) || []).length;
const fold = s => String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/g,"d");
const statusLabel = v => (STATUSES.find(s=>s[0]===v) || ["","—"])[1];
function safeCover(url){
  try{ const u = new URL(url); return (u.protocol==="https:"||u.protocol==="http:") ? u.href : ""; }
  catch(e){ return ""; }
}

function visible(){
  const q = fold($("#search").value.trim()), topic = $("#topicFilter").value;
  const tokens = q.split(/\s+/).filter(Boolean);
  return reels.filter(r => (!topic || r.topic === topic) &&
    tokens.every(tok => fold([r.title,r.topic,r.hashtags,r.note,r.caption].join(" ")).includes(tok)));
}
function renderTopics(){
  const sel = $("#topicFilter"), cur = sel.value;
  sel.innerHTML = '<option value="">Mọi chủ đề</option>' +
    [...new Set(reels.map(r=>r.topic).filter(Boolean))].sort()
      .map(t=>`<option value="${esc(t)}" ${t===cur?"selected":""}>${esc(t)}</option>`).join("");
}
function renderStats(){
  const posted = reels.filter(r=>r.status==="da_dang");
  const views = reels.reduce((a,r)=>a+(r.views||0),0);
  const followers = reels.reduce((a,r)=>a+(r.newFollowers||0),0);
  const best = [...reels].filter(r=>r.views).sort((a,b)=>b.views-a.views)[0];
  $("#stats").innerHTML = [
    [reels.length,"Tổng mục"],[posted.length,"Đã đăng"],
    [reels.filter(r=>r.status==="cho_dang").length,"Chờ đăng"],
    [fmt(views),"Tổng lượt coi"],[fmt(followers),"Follower mới"],
    [best?fmt(best.views):"—", best?("Clip mạnh nhất: "+best.title):"Clip mạnh nhất"]
  ].map(([v,l])=>`<div class="stat"><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join("");
  const withViews = reels.filter(r=>r.views);
  const max = Math.max(1,...withViews.map(r=>r.views));
  $("#chart").innerHTML = withViews.length ? withViews.map(r=>
    `<div class="bar"><i style="height:${Math.max(4,r.views/max*110)}px"></i><span>${esc(r.title)}<br>${fmt(r.views)}</span></div>`).join("")
    : '<span class="meta">Chưa có số lượt coi. Đăng xong điền vô từng clip là biểu đồ chạy.</span>';
}
function card(r){
  const done = CHECKS.filter(([k])=>r.checks && r.checks[k]).length;
  const coverUrl = safeCover(r.coverUrl || "");
  const cover = coverUrl ? `style="background-image:url(&quot;${esc(coverUrl)}&quot;)"` : "";
  return `<article class="card" draggable="true" data-id="${r.id}">
    <div class="cover" ${cover}>${esc(r.topic||"Reel")}</div>
    <h4>${esc(r.title)}</h4>
    <div class="meta">${[r.durationSec?r.durationSec+" giây":"",r.template?"Mẫu "+r.template:"",
      r.voice==="nu"?"Giọng nữ":r.voice==="nam"?"Giọng nam":"",
      r.date?"Đã đăng: "+r.date:"",r.scheduledDate?"Dự kiến: "+r.scheduledDate:""].filter(Boolean).join(" · ")}</div>
    ${r.views!=null?`<div class="meta">👁 ${fmt(r.views)} · ♥ ${fmt(r.likes)} · 💬 ${fmt(r.comments)} · ↗ ${fmt(r.shares)} · +${fmt(r.newFollowers)} follower</div>`:""}
    ${r.hashtags?`<div class="tags">${esc(r.hashtags)}</div>`:""}
    ${r.hashtags && tagCount(r)<6?`<div class="warn">⚠ Hashtag mới ${tagCount(r)}/6</div>`:""}
    ${r.note?`<div class="meta">${esc(r.note)}</div>`:""}
    <div class="progress"><i style="width:${done/CHECKS.length*100}%"></i></div>
    <div class="meta">Checklist trước khi đăng: ${done}/${CHECKS.length}</div>
    <div class="checks">${CHECKS.map(([k,label])=>
      `<label><input type="checkbox" data-check="${k}" data-id="${r.id}" ${r.checks&&r.checks[k]?"checked":""}> ${label}</label>`).join("")}</div>
    <div class="card-actions">
      <button class="btn" data-copy="${r.id}">Copy đăng bài</button>
      <button class="btn" data-edit="${r.id}">Sửa</button>
      <select data-status="${r.id}">${STATUSES.map(([v,l])=>
        `<option value="${v}" ${r.status===v?"selected":""}>${l}</option>`).join("")}</select>
    </div></article>`;
}
function renderBoard(){
  const list = visible();
  $("#board").innerHTML = (reels.length===0
    ? '<section class="col"><h3>Bắt đầu</h3><div class="meta">Bảng đang trống. Bấm “+ Thêm Reel” để thêm ý tưởng đầu tiên, hoặc “Nhập JSON” để khôi phục bản backup.</div></section>'
    : "") + STATUSES.map(([status,label])=>{
    const items = list.filter(r=>r.status===status);
    return `<section class="col" data-col="${status}"><h3>${label} <em>${items.length}</em></h3>
      ${items.map(card).join("") || '<div class="meta">Chưa có mục nào.</div>'}</section>`;
  }).join("");
  document.querySelectorAll(".card").forEach(el=>{
    el.addEventListener("dragstart",e=>e.dataTransfer.setData("text/plain",el.dataset.id));
  });
  document.querySelectorAll(".col").forEach(col=>{
    col.addEventListener("dragover",e=>{e.preventDefault();col.classList.add("dragover");});
    col.addEventListener("dragleave",()=>col.classList.remove("dragover"));
    col.addEventListener("drop",e=>{
      e.preventDefault(); col.classList.remove("dragover");
      const id = Number(e.dataTransfer.getData("text/plain"));
      const r = reels.find(x=>x.id===id); if(r){ r.status = col.dataset.col; save(); render(); }
    });
  });
}
function renderCalendar(){
  const items = reels.filter(r=>r.scheduledDate).sort((a,b)=>a.scheduledDate.localeCompare(b.scheduledDate));
  $("#calendar").innerHTML = items.length ? items.map(r=>
    `<div class="cal-item"><b>${esc(r.scheduledDate)}</b><span>${esc(r.title)}</span>
     <span class="meta">${esc(statusLabel(r.status))}</span></div>`).join("")
    : '<span class="meta">Chưa clip nào có ngày dự kiến đăng. Bấm Sửa trên thẻ để đặt ngày.</span>';
}
function render(){ renderTopics(); renderStats(); renderBoard(); renderCalendar(); }

const dialog = $("#editor"), form = $("#editorForm");
function openEditor(r){
  form.reset();
  $("#editorTitle").textContent = r ? "Sửa Reel" : "Thêm Reel";
  $("#deleteBtn").style.visibility = r ? "visible" : "hidden";
  if(r) for(const [k,v] of Object.entries(r)) if(form.elements[k]) form.elements[k].value = v ?? "";
  dialog.showModal();
}
$("#addBtn").onclick = ()=>openEditor(null);
$("#cancelBtn").onclick = ()=>dialog.close();
$("#deleteBtn").onclick = ()=>{
  const id = Number(form.elements.id.value);
  if(id && confirm("Xóa hẳn mục này khỏi bảng?")){ reels = reels.filter(r=>r.id!==id); save(); dialog.close(); render(); }
};
form.onsubmit = e=>{
  e.preventDefault();
  const d = Object.fromEntries(new FormData(form).entries());
  const num = v => v===""||v==null ? null : Number(v);
  const rec = { title:d.title.trim(), status:d.status, topic:d.topic.trim(),
    date:d.date || "", scheduledDate:d.scheduledDate, durationSec:num(d.durationSec), template:d.template,
    voice:d.voice, caption:d.caption, hashtags:d.hashtags.trim(), note:d.note,
    views:num(d.views), likes:num(d.likes), comments:num(d.comments), shares:num(d.shares),
    newFollowers:num(d.newFollowers), coverUrl:safeCover(d.coverUrl.trim()) };
  const id = Number(d.id);
  const existing = id ? reels.find(r=>r.id===id) : null;
  if(existing) Object.assign(existing, rec);
  else reels.push({ id: Date.now(), checks:{}, ...rec });
  save(); dialog.close(); render();
};
document.addEventListener("click", async e=>{
  const edit = e.target.closest("[data-edit]"), copy = e.target.closest("[data-copy]");
  if(edit) openEditor(reels.find(r=>r.id===Number(edit.dataset.edit)));
  if(copy){
    const r = reels.find(x=>x.id===Number(copy.dataset.copy));
    const text = [r.caption, r.hashtags].filter(Boolean).join("\n\n");
    if(!text){ copy.textContent = "Chưa có caption"; setTimeout(()=>copy.textContent="Copy đăng bài",1600); return; }
    try{ await navigator.clipboard.writeText(text); copy.textContent = "Đã copy ✓"; }
    catch(err){ prompt("Copy đoạn này nha:", text); }
    setTimeout(()=>copy.textContent="Copy đăng bài",1600);
  }
});
document.addEventListener("change", e=>{
  if(e.target.matches("[data-status]")){
    const r = reels.find(x=>x.id===Number(e.target.dataset.status));
    if(r){ r.status = e.target.value; save(); render(); }
  }
  if(e.target.matches("[data-check]")){
    const r = reels.find(x=>x.id===Number(e.target.dataset.id));
    if(r){ r.checks = r.checks || {}; r.checks[e.target.dataset.check] = e.target.checked; save(); render(); }
  }
});
$("#search").oninput = renderBoard;
$("#topicFilter").onchange = renderBoard;
function download(name, content, type){
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content],{type}));
  a.download = name; a.click(); URL.revokeObjectURL(a.href);
}
$("#exportCsv").onclick = ()=>{
  const cols = ["id","title","status","topic","date","scheduledDate","durationSec","template","voice","caption","hashtags","views","likes","comments","shares","newFollowers","note"];
  const cell = v => { let s = String(v ?? ""); if(/^[=+\-@]/.test(s)) s = "'" + s; return `"${s.replace(/"/g,'""')}"`; };
  const csv = [cols.join(","), ...reels.map(r=>cols.map(c=>cell(r[c])).join(","))].join("\n");
  download("bang-theo-doi-reel.csv", "\ufeff"+csv, "text/csv;charset=utf-8");
};
$("#exportJson").onclick = ()=>download("bang-theo-doi-reel-backup.json", JSON.stringify(reels,null,2), "application/json");
$("#importJson").onclick = ()=>$("#importFile").click();
$("#importFile").onchange = async e=>{
  const file = e.target.files[0]; if(!file) return;
  try{
    const parsed = JSON.parse(await file.text());
    if(!Array.isArray(parsed) || parsed.some(r=>!r || typeof r.title!=="string")) throw new Error("bad format");
    if(!confirm(`Nhập ${parsed.length} mục và thay dữ liệu hiện tại (${reels.length} mục)?`)) return;
    reels = parsed; save(); render();
  }catch(err){ alert("File không đúng định dạng backup JSON của app này."); }
  e.target.value = "";
};
render();
