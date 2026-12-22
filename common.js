/**
 * =========================================================================
 * BJ ROASTER ERP - SHARED CORE MODULE (common.js)
 * รวมศูนย์ API_URL, ระบบสลับปีข้อมูล, Offline Queue, Toast, และเมนูมือถือ
 * =========================================================================
 */

const BJ_CONFIG = {
  API_URL: "https://script.google.com/macros/s/AKfycbxQywqP4da0BYdt_dHQtQl-kYlvGxmdJWNA59oqnZ_AM7SRyEESbMd73UD3Xx6VffQ/exec",
  AVAILABLE_YEARS: ["2026", "2027"],
  DEFAULT_YEAR: String(new Date().getFullYear() >= 2026 ? new Date().getFullYear() : 2026)
};

// รักษาความเข้ากันได้กับไฟล์เดิมที่เรียกตัวแปร API_URL โดยตรง
window.API_URL = BJ_CONFIG.API_URL;

// 🛡️ Storage แบบปลอดภัย กัน Error ในบางเบราว์เซอร์
function safeGet(key, fallback = null) {
  try { const v = localStorage.getItem(key); return v !== null ? v : fallback; } catch (e) { return fallback; }
}
function safeSet(key, val) {
  try { localStorage.setItem(key, val); } catch (e) {}
}

// 📅 จัดการปีข้อมูล (1 ปี 1 Google Sheet)
function getActiveYear() {
  return safeGet("bj_active_year", BJ_CONFIG.DEFAULT_YEAR);
}

function setActiveYear(year) {
  safeSet("bj_active_year", String(year));
  showToast("สลับปีข้อมูลแล้ว", `กำลังโหลดฐานข้อมูลประจำปี ${year}`, "emerald");
  setTimeout(() => window.location.reload(), 600);
}

// 🌐 ฟังก์ชันกลางสำหรับเรียก API (แนบปีอัตโนมัติ + รองรับ Offline Queue)
async function callAPI(payload, options = { allowOffline: false, offlineMsg: "บันทึกข้อมูลลงคิวออฟไลน์ในเครื่องแล้ว" }) {
  const enrichedPayload = {
    ...payload,
    year: payload.year || getActiveYear()
  };

  try {
    const res = await fetch(BJ_CONFIG.API_URL, {
      method: "POST",
      body: JSON.stringify(enrichedPayload)
    });
    return await res.json();
  } catch (err) {
    if (options && options.allowOffline) {
      enqueueOfflineAction(enrichedPayload);
      showToast("โหมดออฟไลน์", options.offlineMsg || "ไม่มีสัญญาณ บันทึกลงคิวในเครื่องแล้ว", "amber");
      return { success: true, offline: true, message: options.offlineMsg };
    }
    showToast("เชื่อมต่อไม่สำเร็จ", "ไม่สามารถติดต่อ Google Sheets ได้", "rose");
    throw err;
  }
}

// 📡 จัดการคิวออฟไลน์กลาง (ใช้ได้ทั้ง inbound, wip, packing, shipping)
function getOfflineQueue() {
  try { return JSON.parse(safeGet("bj_offline_queue", "[]")); } catch (e) { return []; }
}

function enqueueOfflineAction(payload) {
  const queue = getOfflineQueue();
  queue.push({ ...payload, queued_at: new Date().toISOString() });
  safeSet("bj_offline_queue", JSON.stringify(queue));
  updateGlobalOfflineIndicators();
}

async function syncGlobalOfflineQueue() {
  const queue = getOfflineQueue();
  if (queue.length === 0) {
    showToast("ไม่มีคิวค้าง", "ข้อมูลทั้งหมดซิงค์เรียบร้อยแล้ว", "emerald");
    return;
  }
  showToast("กำลังซิงค์ข้อมูล", `กำลังส่ง ${queue.length} รายการเข้า Google Sheets`, "sky");
  const remaining = [];
  for (const item of queue) {
    try {
      const res = await fetch(BJ_CONFIG.API_URL, { method: "POST", body: JSON.stringify(item) });
      const json = await res.json();
      if (!json.success) remaining.push(item);
    } catch (e) {
      remaining.push(item);
    }
  }
  safeSet("bj_offline_queue", JSON.stringify(remaining));
  updateGlobalOfflineIndicators();
  if (remaining.length === 0) {
    showToast("ซิงค์สำเร็จครบทุกรายการ", "อัปเดตข้อมูลเข้าสู่ Google Sheets แล้ว", "emerald");
  } else {
    showToast("ซิงค์ได้บางส่วน", `เหลือรายการรอส่งอีก ${remaining.length} รายการ`, "amber");
  }
}

function updateGlobalOfflineIndicators() {
  const count = getOfflineQueue().length;
  const kpi = document.getElementById("kpi-offline-queue");
  if (kpi) kpi.innerText = `${count} รายการ`;
  const btn = document.getElementById("btn-sync-offline");
  if (btn) {
    if (count > 0) {
      btn.innerText = `ซิงค์ข้อมูลออฟไลน์ ${count} รายการ`;
      btn.classList.remove("hidden");
    } else {
      btn.classList.add("hidden");
    }
  }
}

// 🔔 ระบบ Toast Notification มาตรฐาน FoodFlow ERP
function ensureToastAssets() {
  if (!document.getElementById("bj-toast-style")) {
    const style = document.createElement("style");
    style.id = "bj-toast-style";
    style.textContent = `
      @keyframes bjSlideIn { from { transform: translateX(100%); opacity: 0; } to { transform: translateX(0); opacity: 1; } }
      .bj-toast-enter { animation: bjSlideIn 0.25s ease-out forwards; }
    `;
    document.head.appendChild(style);
  }
  let container = document.getElementById("toast-container");
  if (!container) {
    container = document.createElement("div");
    container.id = "toast-container";
    container.className = "fixed top-16 right-4 z-[80] space-y-2 max-w-xs w-full pointer-events-none no-print";
    document.body.appendChild(container);
  }
  return container;
}

function showToast(title, msg = "", type = "emerald") {
  const container = ensureToastAssets();
  const palette = {
    emerald: { border: "border-emerald-600", dot: "bg-emerald-500" },
    sky: { border: "border-sky-500", dot: "bg-sky-500" },
    amber: { border: "border-amber-500", dot: "bg-amber-500" },
    rose: { border: "border-rose-500", dot: "bg-rose-500" }
  };
  const p = palette[type] || palette.emerald;

  const toast = document.createElement("div");
  toast.className = `bj-toast-enter pointer-events-auto bg-white border-l-4 ${p.border} border border-slate-200 rounded-xl shadow-lg p-3 flex items-start gap-2.5 text-xs`;
  toast.innerHTML = `
    <span class="w-2 h-2 rounded-full ${p.dot} mt-1 shrink-0"></span>
    <div class="min-w-0">
      <b class="text-slate-900 block leading-snug">${title}</b>
      ${msg ? `<span class="text-slate-500 text-[11px] block mt-0.5">${msg}</span>` : ""}
    </div>
  `;
  container.appendChild(toast);
  setTimeout(() => { toast.remove(); }, 3200);
}

// 📱 สร้างเมนูสไลด์มือถือ (Mobile Drawer) ครบทั้ง 11 หน้าอัตโนมัติ
function injectGlobalMobileDrawer() {
  if (document.getElementById("mobile-drawer")) return;

  const currentFile = (window.location.pathname.split("/").pop() || "index.html").toLowerCase();
  const activeYear = getActiveYear();

  const groups = [
    {
      title: "",
      items: [{ href: "index.html", label: "แดชบอร์ดภาพรวม" }]
    },
    {
      title: "สายการผลิต",
      items: [
        { href: "planner.html", label: "วางแผนและออเดอร์" },
        { href: "wip.html", label: "เบิกคั่วและร่อนสาร" },
        { href: "packing.html", label: "บรรจุสินค้า" },
        { href: "shipping.html", label: "จัดส่งสินค้า" }
      ]
    },
    {
      title: "คลังสินค้าและวัตถุดิบ",
      items: [
        { href: "inbound.html", label: "รับสินค้าเข้า" },
        { href: "stock.html", label: "สต๊อกและผังแร็ค" },
        { href: "location.html", label: "พิกัดจัดเก็บ" },
        { href: "item_master.html", label: "ฐานข้อมูลสารกาแฟ" }
      ]
    },
    {
      title: "รายงานและระบบ",
      items: [
        { href: "report.html", label: "รายงานสรุปผลผลิต" },
        { href: "simulator.html", label: "โหมดฝึกซ้อมโรงคั่ว" },
        { href: "profile.html", label: "บัญชีและระบบ" }
      ]
    }
  ];

  const navHTML = groups.map(g => `
    <div>
      ${g.title ? `<p class="text-[10px] font-bold text-slate-400 uppercase px-3 mb-1">${g.title}</p>` : ""}
      ${g.items.map(it => {
        const isActive = currentFile === it.href.toLowerCase();
        return `<a href="${it.href}" class="block px-3 py-2 rounded-xl transition ${isActive ? "bg-emerald-50 text-emerald-800 font-bold" : "text-slate-600 hover:bg-slate-50"}">${it.label}</a>`;
      }).join("")}
    </div>
  `).join("");

  const yearOptions = BJ_CONFIG.AVAILABLE_YEARS.map(y => `<option value="${y}" ${y === activeYear ? "selected" : ""}>ปี ${y}</option>`).join("");

  const overlay = document.createElement("div");
  overlay.id = "mobile-drawer-overlay";
  overlay.className = "hidden fixed inset-0 bg-slate-900/50 z-50 md:hidden no-print";
  overlay.onclick = toggleMobileDrawer;

  const drawer = document.createElement("aside");
  drawer.id = "mobile-drawer";
  drawer.className = "fixed left-0 top-0 h-screen w-64 bg-white border-r border-slate-200 z-50 transform -translate-x-full transition-transform duration-200 md:hidden flex flex-col pt-5 pb-4 px-3.5 no-print";
  drawer.innerHTML = `
    <div class="px-2 mb-4 flex items-center justify-between">
      <div class="flex items-center gap-2">
        <div class="w-8 h-8 bg-emerald-700 text-white rounded-xl flex items-center justify-center font-black text-xs">BJ</div>
        <span class="text-sm font-black text-slate-900">BJ ROASTER ERP</span>
      </div>
      <button onclick="toggleMobileDrawer()" class="text-slate-400 hover:text-slate-800 text-xl font-bold">&times;</button>
    </div>
    <div class="px-2 mb-3">
      <label class="text-[10px] font-bold text-slate-400 block mb-1">ฐานข้อมูลประจำปี</label>
      <select onchange="setActiveYear(this.value)" class="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-emerald-800">${yearOptions}</select>
    </div>
    <div class="flex-1 space-y-4 overflow-y-auto text-xs font-semibold">${navHTML}</div>
  `;

  document.body.prepend(drawer);
  document.body.prepend(overlay);

  // แทรกปุ่มแฮมเบอร์เกอร์ (☰) ที่หัว Header บนมือถือให้อัตโนมัติถ้ายังไม่มี
  const header = document.querySelector("main header > div:first-child");
  if (header && !document.getElementById("bj-hamburger-btn")) {
    const btn = document.createElement("button");
    btn.id = "bj-hamburger-btn";
    btn.type = "button";
    btn.onclick = toggleMobileDrawer;
    btn.className = "md:hidden p-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-slate-700 cursor-pointer shrink-0";
    btn.innerHTML = `<svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" /></svg>`;
    header.prepend(btn);
  }
}

function toggleMobileDrawer() {
  const drawer = document.getElementById("mobile-drawer");
  const overlay = document.getElementById("mobile-drawer-overlay");
  if (!drawer || !overlay) return;
  drawer.classList.toggle("-translate-x-full");
  overlay.classList.toggle("hidden");
}

// 🗓️ แทรกตัวเลือกปีข้อมูลใน Sidebar Desktop อัตโนมัติ
function injectDesktopYearSelector() {
  const aside = document.querySelector("#app-layout > aside");
  if (!aside || document.getElementById("bj-desktop-year-select")) return;
  const activeYear = getActiveYear();
  const box = document.createElement("div");
  box.id = "bj-desktop-year-select";
  box.className = "px-1 mb-3";
  box.innerHTML = `
    <div class="p-2 bg-emerald-50/60 border border-emerald-200 rounded-xl flex items-center justify-between gap-2">
      <span class="text-[10px] font-bold text-emerald-800 pl-1">ปีข้อมูล</span>
      <select onchange="setActiveYear(this.value)" class="px-2 py-1 bg-white border border-emerald-200 rounded-lg text-xs font-black text-emerald-800 cursor-pointer focus:outline-none">
        ${BJ_CONFIG.AVAILABLE_YEARS.map(y => `<option value="${y}" ${y === activeYear ? "selected" : ""}>${y}</option>`).join("")}
      </select>
    </div>
  `;
  const logoDiv = aside.querySelector("div");
  if (logoDiv && logoDiv.nextSibling) {
    aside.insertBefore(box, logoDiv.nextSibling);
  }
}

// 👤 เติมชื่อผู้ใช้งานที่มุมขวาบนอัตโนมัติ
function hydrateGlobalUserHeader() {
  const name = safeGet("name");
  if (!name) return;
  const role = safeGet("role", "Staff");
  const nEl = document.getElementById("header-user-name");
  const rEl = document.getElementById("header-user-role");
  const aEl = document.getElementById("header-avatar") || document.getElementById("header-avatar-initials");
  if (nEl) nEl.innerText = name;
  if (rEl) rEl.innerText = role;
  if (aEl) aEl.innerText = name.slice(0, 2).toUpperCase();
}

// 🗓️ ตัวแปลงวันที่ไทย พ.ศ. และ ISO
function parseBJDate(str) {
  if (!str) return null;
  const clean = String(str).split(",")[0].split(" ")[0].trim();
  if (clean.includes("/")) {
    const p = clean.split("/");
    if (p.length === 3) {
      let y = parseInt(p[2]);
      if (y > 2400) y -= 543;
      return new Date(y, parseInt(p[1]) - 1, parseInt(p[0]));
    }
  }
  const d = new Date(str);
  return isNaN(d.getTime()) ? null : d;
}

document.addEventListener("DOMContentLoaded", () => {
  ensureToastAssets();
  injectGlobalMobileDrawer();
  injectDesktopYearSelector();
  hydrateGlobalUserHeader();
  updateGlobalOfflineIndicators();
});
