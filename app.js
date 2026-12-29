// MistakeLoop — Offline mistake notebook with SM-2 + Feynman review
// Data stored in localStorage under key "mistakeloop-v1"

const STORAGE_KEY = "mistakeloop-v1";

// ---------- SM-2 Implementation ----------
function sm2(card, quality) {
  let { repetitions = 0, interval = 0, easeFactor = 2.5 } = card;

  if (quality >= 3) {
    if (repetitions === 0) interval = 1;
    else if (repetitions === 1) interval = 6;
    else interval = Math.round(interval * easeFactor);
    repetitions += 1;
  } else {
    repetitions = 0;
    interval = 1;
  }

  easeFactor = easeFactor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02));
  if (easeFactor < 1.3) easeFactor = 1.3;

  const due = new Date();
  due.setHours(0, 0, 0, 0);
  due.setDate(due.getDate() + interval);

  return { repetitions, interval, easeFactor, due: due.toISOString() };
}

// ---------- Storage ----------
function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : { mistakes: [], lastStudy: null, streak: 0 };
  } catch {
    return { mistakes: [], lastStudy: null, streak: 0 };
  }
}

function saveData(data) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

let state = loadData();

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function isDue(mistake) {
  if (!mistake.due) return true;
  return new Date(mistake.due) <= new Date();
}

function updateStreak() {
  const today = new Date().toDateString();
  if (state.lastStudy === today) return;
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (state.lastStudy === yesterday.toDateString()) {
    state.streak = (state.streak || 0) + 1;
  } else {
    state.streak = 1;
  }
  state.lastStudy = today;
  saveData(state);
}

// ---------- Views ----------
const views = ["dashboard", "review", "add", "library"];
function showView(name) {
  views.forEach(v => {
    document.getElementById(`view-${v}`).classList.toggle("active", v === name);
    document.getElementById(`nav-${v}`).classList.toggle("active", v === name);
  });
  if (name === "dashboard") renderDashboard();
  if (name === "library") renderLibrary();
  if (name === "review") startReviewSession();
}

document.querySelectorAll(".nav-btn").forEach(btn => {
  btn.addEventListener("click", () => showView(btn.id.replace("nav-", "")));
});

// ---------- Dashboard ----------
function renderDashboard() {
  const due = state.mistakes.filter(isDue);
  document.getElementById("due-count").textContent = due.length;
  document.getElementById("total-count").textContent = state.mistakes.length;
  document.getElementById("streak").textContent = state.streak || 0;

  const list = document.getElementById("due-list");
  list.innerHTML = "";
  if (due.length === 0) {
    list.innerHTML = `<div class="empty-state">今天没有待复习的错题</div>`;
  } else {
    due.slice(0, 8).forEach(m => {
      const el = document.createElement("div");
      el.className = "mistake-card";
      el.innerHTML = `<div class="title">${escapeHtml(m.title)}</div>
                      <div class="meta">${escapeHtml(m.subject || "未分类")} · 下次复习: ${formatDate(m.due)}</div>`;
      list.appendChild(el);
    });
  }
}

document.getElementById("start-review").addEventListener("click", () => showView("review"));

// ---------- Add ----------
document.getElementById("add-form").addEventListener("submit", e => {
  e.preventDefault();
  const title = document.getElementById("add-title").value.trim();
  const subject = document.getElementById("add-subject").value.trim();
  const tags = document.getElementById("add-tags").value.split(",").map(t => t.trim()).filter(Boolean);
  const notes = document.getElementById("add-notes").value.trim();

  if (!title || !notes) return;

  const mistake = {
    id: uid(),
    title,
    subject,
    tags,
    notes,
    created: new Date().toISOString(),
    repetitions: 0,
    interval: 0,
    easeFactor: 2.5,
    due: new Date().toISOString(), // due immediately
    history: []
  };

  state.mistakes.unshift(mistake);
  saveData(state);
  e.target.reset();
  alert("已保存！现在可以去复习了。");
  showView("dashboard");
});

// ---------- Review Session ----------
let reviewQueue = [];
let currentIndex = 0;

function startReviewSession() {
  reviewQueue = state.mistakes.filter(isDue);
  currentIndex = 0;
  if (reviewQueue.length === 0) {
    document.getElementById("review-empty").classList.remove("hidden");
    document.getElementById("review-card").classList.add("hidden");
    return;
  }
  document.getElementById("review-empty").classList.add("hidden");
  document.getElementById("review-card").classList.remove("hidden");
  showCurrentCard();
}

function showCurrentCard() {
  if (currentIndex >= reviewQueue.length) {
    document.getElementById("review-empty").classList.remove("hidden");
    document.getElementById("review-empty").innerHTML = "今日复习完成！🎉";
    document.getElementById("review-card").classList.add("hidden");
    updateStreak();
    renderDashboard();
    return;
  }

  const m = reviewQueue[currentIndex];
  document.getElementById("review-progress").textContent = `${currentIndex + 1} / ${reviewQueue.length}`;
  document.getElementById("review-title").textContent = m.title;
  document.getElementById("review-subject").textContent = m.subject || "未分类";
  document.getElementById("review-tags").textContent = (m.tags || []).join(", ") || "无标签";
  document.getElementById("review-notes").textContent = m.notes;

  // Reset Feynman UI
  document.getElementById("feynman-explain").value = "";
  document.getElementById("gaps-notes").value = "";
  document.getElementById("refined-explain").value = "";
  document.getElementById("gaps-area").classList.add("hidden");
  document.getElementById("refined-area").classList.add("hidden");
}

document.getElementById("mark-gaps").addEventListener("click", () => {
  document.getElementById("gaps-area").classList.remove("hidden");
});
document.getElementById("refine-btn").addEventListener("click", () => {
  document.getElementById("refined-area").classList.remove("hidden");
  const prev = document.getElementById("feynman-explain").value;
  document.getElementById("refined-explain").value = prev;
});

document.querySelectorAll(".grade-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    const quality = parseInt(btn.dataset.q, 10);
    const m = reviewQueue[currentIndex];
    const updated = sm2(m, quality);

    Object.assign(m, updated);
    m.history = m.history || [];
    m.history.push({
      date: new Date().toISOString(),
      quality,
      explanation: document.getElementById("feynman-explain").value.trim(),
      gaps: document.getElementById("gaps-notes").value.trim(),
      refined: document.getElementById("refined-explain").value.trim()
    });

    // Update in main state
    const idx = state.mistakes.findIndex(x => x.id === m.id);
    if (idx >= 0) state.mistakes[idx] = m;
    saveData(state);

    currentIndex++;
    showCurrentCard();
  });
});

// ---------- Library ----------
function renderLibrary(filter = "") {
  const list = document.getElementById("library-list");
  list.innerHTML = "";
  const q = filter.toLowerCase();
  const items = state.mistakes.filter(m =>
    !q ||
    m.title.toLowerCase().includes(q) ||
    (m.subject || "").toLowerCase().includes(q) ||
    (m.tags || []).some(t => t.toLowerCase().includes(q))
  );

  if (items.length === 0) {
    list.innerHTML = `<div class="empty-state">没有匹配的错题</div>`;
    return;
  }

  items.forEach(m => {
    const el = document.createElement("div");
    el.className = "mistake-card";
    const dueStr = m.due ? formatDate(m.due) : "立即";
    el.innerHTML = `
      <div class="title">${escapeHtml(m.title)}</div>
      <div class="meta">${escapeHtml(m.subject || "未分类")} · 下次: ${dueStr} · 复习次数: ${m.repetitions || 0}</div>
      <div class="meta" style="margin-top:.3rem;font-size:.8rem">${(m.tags || []).map(t => `#${escapeHtml(t)}`).join(" ")}</div>
    `;
    el.addEventListener("click", () => {
      if (confirm(`删除「${m.title}」？此操作不可恢复。`)) {
        state.mistakes = state.mistakes.filter(x => x.id !== m.id);
        saveData(state);
        renderLibrary(filter);
      }
    });
    list.appendChild(el);
  });
}

document.getElementById("search-lib").addEventListener("input", e => renderLibrary(e.target.value));

// ---------- Export / Import ----------
document.getElementById("export-btn").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `mistakeloop-backup-${new Date().toISOString().slice(0,10)}.json`;
  a.click();
});

document.getElementById("import-btn").addEventListener("click", () => document.getElementById("import-file").click());
document.getElementById("import-file").addEventListener("change", e => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const imported = JSON.parse(reader.result);
      if (imported && Array.isArray(imported.mistakes)) {
        if (confirm("导入将合并到现有数据，是否继续？")) {
          state.mistakes = [...imported.mistakes, ...state.mistakes];
          // simple dedupe by id
          const seen = new Set();
          state.mistakes = state.mistakes.filter(m => {
            if (seen.has(m.id)) return false;
            seen.add(m.id);
            return true;
          });
          saveData(state);
          alert("导入成功");
          showView("library");
        }
      } else alert("文件格式不正确");
    } catch {
      alert("无法解析 JSON");
    }
  };
  reader.readAsText(file);
});

// ---------- Helpers ----------
function escapeHtml(str) {
  return String(str || "").replace(/[&<>"']/g, c => ({
    "&": "&", "<": "<", ">": ">", '"': """, "'": "&#39;"
  }[c]));
}

function formatDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  const today = new Date();
  today.setHours(0,0,0,0);
  const diff = Math.round((d - today) / 86400000);
  if (diff === 0) return "今天";
  if (diff === 1) return "明天";
  if (diff < 0) return "已过期";
  return d.toLocaleDateString("zh-CN");
}

// Init
showView("dashboard");
console.log("MistakeLoop loaded. Mistakes:", state.mistakes.length);
