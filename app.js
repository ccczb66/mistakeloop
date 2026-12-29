"use strict";
/* MistakeLoop — spaced-repetition mistake bank.
   Pure logic (schedule / stats / streak) is kept separate from the DOM
   so it can be unit-tested in Node. See the export at the bottom. */

var INTERVALS_DAYS = [1, 3, 7, 14]; // review gaps as level rises
var MASTERED_LEVEL = INTERVALS_DAYS.length; // level 4 = mastered
var CAUSES = [
  "Concept gap",       // 概念不清
  "Calculation slip",  // 计算失误
  "Misread question",  // 审题
  "No method",         // 方法不会
  "Careless"           // 粗心
];
var SUBJECTS = ["Calculus", "Linear Algebra", "C Programming", "Intro to AI", "College English", "Other"];
var DAY_MS = 24 * 60 * 60 * 1000;
var STORE_KEY = "mistakeloop.items.v1";
var ACTIVITY_KEY = "mistakeloop.activity.v1";

/* ---------- pure logic ---------- */

function startOfDay(ts) {
  var d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/* A brand-new mistake is due tomorrow (first gap = 1 day). */
function newSchedule(now) {
  return { level: 0, dueAt: startOfDay(now) + INTERVALS_DAYS[0] * DAY_MS };
}

/* Correct -> level up, next gap from the ladder (capped at 14d, then mastered).
   Wrong   -> reset to level 0, due again tomorrow. */
function scheduleReview(item, correct, now) {
  var level = correct ? Math.min(item.level + 1, MASTERED_LEVEL) : 0;
  var gap = INTERVALS_DAYS[Math.min(level, INTERVALS_DAYS.length - 1)];
  return { level: level, dueAt: startOfDay(now) + gap * DAY_MS };
}

function isDue(item, now) {
  return item.level < MASTERED_LEVEL && startOfDay(item.dueAt) <= startOfDay(now);
}

function dueQueue(items, now) {
  return items.filter(function (i) { return isDue(i, now); })
              .sort(function (a, b) { return a.dueAt - b.dueAt; });
}

function countBy(items, key) {
  var out = {};
  items.forEach(function (i) { out[i[key]] = (out[i[key]] || 0) + 1; });
  return out;
}

function computeStats(items, now) {
  return {
    total: items.length,
    dueToday: dueQueue(items, now).length,
    mastered: items.filter(function (i) { return i.level >= MASTERED_LEVEL; }).length,
    bySubject: countBy(items, "subject"),
    byCause: countBy(items, "cause"),
    topCause: topKey(countBy(items, "cause")),
    topSubject: topKey(countBy(items, "subject"))
  };
}

function topKey(map) {
  var best = null, bestN = 0;
  Object.keys(map).forEach(function (k) { if (map[k] > bestN) { best = k; bestN = map[k]; } });
  return best ? { name: best, count: bestN } : null;
}

/* Consecutive active days ending today (or yesterday, so the streak
   doesn't look broken before you've studied today). */
function computeStreak(activityDays, now) {
  var set = {};
  activityDays.forEach(function (d) { set[d] = true; });
  var cursor = startOfDay(now);
  if (!set[cursor]) cursor -= DAY_MS;
  var streak = 0;
  while (set[cursor]) { streak++; cursor -= DAY_MS; }
  return streak;
}

function validateItem(raw) {
  if (!raw || typeof raw !== "object") return null;
  var q = String(raw.question || "").trim();
  if (!q) return null;
  return {
    id: String(raw.id || ("m" + Date.now() + Math.random().toString(36).slice(2, 8))),
    subject: SUBJECTS.indexOf(raw.subject) >= 0 ? raw.subject : "Other",
    question: q,
    myAnswer: String(raw.myAnswer || ""),
    correctAnswer: String(raw.correctAnswer || ""),
    cause: CAUSES.indexOf(raw.cause) >= 0 ? raw.cause : CAUSES[0],
    explanation: String(raw.explanation || ""),
    level: Math.max(0, Math.min(MASTERED_LEVEL, parseInt(raw.level, 10) || 0)),
    dueAt: Number(raw.dueAt) || (startOfDay(Date.now()) + DAY_MS),
    createdAt: Number(raw.createdAt) || Date.now(),
    reviews: parseInt(raw.reviews, 10) || 0
  };
}

function sampleData(now) {
  var today = startOfDay(now);
  function mk(subject, q, mine, right, cause, level, dueOffsetDays) {
    return {
      id: "sample-" + Math.random().toString(36).slice(2, 9),
      subject: subject, question: q, myAnswer: mine, correctAnswer: right,
      cause: cause, explanation: "", level: level,
      dueAt: today + dueOffsetDays * DAY_MS,
      createdAt: today - 6 * DAY_MS, reviews: level
    };
  }
  return [
    mk("Calculus", "Find the derivative of x·sin(x).",
       "cos(x)", "sin(x) + x·cos(x) — product rule: (x)'·sin(x) + x·(sin(x))'.",
       "No method", 0, 0),
    mk("Calculus", "Evaluate lim (x→0) sin(3x)/x.",
       "1", "3 — rewrite as 3·[sin(3x)/(3x)] and use the standard limit.",
       "Concept gap", 1, 0),
    mk("Linear Algebra", "If A is 2×3 and B is 3×2, what size is AB? What about BA?",
       "Both 3×3", "AB is 2×2, BA is 3×3. Inner dimensions must match; outer dimensions give the size.",
       "Misread question", 0, 0),
    mk("C Programming", "int a = 5; printf(\"%d\", a++ + ++a); — what prints (and why is it risky)?",
       "12, always", "Undefined behaviour: a is modified twice between sequence points. Never write this.",
       "Concept gap", 2, 3),
    mk("College English", "Choose: \"The committee ___ reached its decision.\" (has / have)",
       "have", "has — in formal AmE, a collective noun acting as one unit takes a singular verb.",
       "Careless", 1, 0),
    mk("Intro to AI", "In BFS vs DFS, which guarantees the shortest path in an unweighted graph?",
       "DFS, it goes deeper faster", "BFS — it expands level by level, so the first time it reaches the goal is via fewest edges.",
       "Concept gap", 3, 7)
  ];
}

/* ---------- browser app ---------- */

if (typeof document !== "undefined") {
  var items = load(STORE_KEY, []).map(validateItem).filter(Boolean);
  var activity = load(ACTIVITY_KEY, []);
  var selectedCause = CAUSES[0];
  var session = null; // {queue:[ids], index, revealed}

  function load(key, fallback) {
    try { var v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; }
    catch (e) { return fallback; }
  }
  function save() {
    localStorage.setItem(STORE_KEY, JSON.stringify(items));
    localStorage.setItem(ACTIVITY_KEY, JSON.stringify(activity));
  }
  function markActive() {
    var today = startOfDay(Date.now());
    if (activity.indexOf(today) < 0) activity.push(today);
  }
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  var toastTimer = null;
  function toast(msg) {
    var t = $("toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2600);
  }

  /* cause chips */
  function renderChips() {
    $("cause-chips").innerHTML = CAUSES.map(function (c) {
      return '<button type="button" class="chip' + (c === selectedCause ? " selected" : "") +
             '" data-cause="' + esc(c) + '">' + esc(c) + "</button>";
    }).join("");
    Array.prototype.forEach.call(document.querySelectorAll("#cause-chips .chip"), function (chip) {
      chip.addEventListener("click", function () { selectedCause = chip.dataset.cause; renderChips(); });
    });
  }

  function barsHTML(map, order) {
    var keys = order.filter(function (k) { return map[k]; });
    Object.keys(map).forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); });
    if (!keys.length) return '<p class="hint">No data yet.</p>';
    var max = Math.max.apply(null, keys.map(function (k) { return map[k]; }));
    return keys.map(function (k) {
      var pct = Math.round(map[k] / max * 100);
      return '<div class="bar-row"><span class="bar-label">' + esc(k) + '</span>' +
             '<span class="bar-track"><span class="bar-fill" style="display:block;width:' + pct + '%"></span></span>' +
             '<span class="bar-count">' + map[k] + "</span></div>";
    }).join("");
  }

  function dueLabel(item, now) {
    if (item.level >= MASTERED_LEVEL) return '<span class="tag tag-mastered">✓ Mastered</span>';
    var days = Math.round((startOfDay(item.dueAt) - startOfDay(now)) / DAY_MS);
    if (days <= 0) return '<span class="tag tag-due">Due ' + (days === 0 ? "today" : Math.abs(days) + "d overdue") + "</span>";
    return '<span class="tag tag-future">Due in ' + days + "d</span>";
  }
  function levelDots(level) {
    var s = "";
    for (var i = 0; i < MASTERED_LEVEL; i++) s += i < level ? "●" : "○";
    return '<span class="level-dots" title="Memory level ' + level + "/" + MASTERED_LEVEL + '">' + s + "</span>";
  }

  function render() {
    var now = Date.now();
    var stats = computeStats(items, now);
    $("stat-due").textContent = stats.dueToday;
    $("stat-total").textContent = stats.total;
    $("stat-mastered").textContent = stats.mastered;
    $("stat-streak").textContent = computeStreak(activity, now);
    $("due-badge").textContent = stats.dueToday + " due";
    $("cause-bars").innerHTML = barsHTML(stats.byCause, CAUSES);
    $("subject-bars").innerHTML = barsHTML(stats.bySubject, SUBJECTS);
    $("insight-text").textContent = stats.topCause
      ? "Your #1 leak: \"" + stats.topCause.name + "\" (" + stats.topCause.count + " of " + stats.total +
        " mistakes), mostly in " + (stats.topSubject ? stats.topSubject.name : "—") +
        ". Fix the cause, not just the answer."
      : "Log a few mistakes and MistakeLoop will tell you your #1 leak.";

    var q = $("filter-search").value.trim().toLowerCase();
    var fs = $("filter-subject").value, fc = $("filter-cause").value;
    var visible = items.filter(function (i) {
      return (!q || i.question.toLowerCase().indexOf(q) >= 0) &&
             (!fs || i.subject === fs) && (!fc || i.cause === fc);
    }).sort(function (a, b) { return a.dueAt - b.dueAt; });

    $("empty-state").classList.toggle("hidden", visible.length > 0);
    $("mistake-list").innerHTML = visible.map(function (i) {
      return '<article class="mistake">' +
        '<div class="mistake-top"><span class="tag">' + esc(i.subject) + '</span>' +
        '<span class="tag tag-cause">' + esc(i.cause) + "</span>" + dueLabel(i, now) + levelDots(i.level) + "</div>" +
        '<div class="mistake-q">' + esc(i.question) + "</div>" +
        '<div class="mistake-a">✗ Mine: ' + esc(i.myAnswer) + "\n✓ Correct: " + esc(i.correctAnswer) + "</div>" +
        (i.explanation ? '<div class="mistake-a">🗣 My explanation: ' + esc(i.explanation) + "</div>" : "") +
        '<div class="mistake-actions">' +
          '<button class="btn btn-small" data-act="review" data-id="' + i.id + '">Review now</button>' +
          '<button class="btn btn-small" data-act="edit" data-id="' + i.id + '">Edit</button>' +
          '<button class="btn btn-small btn-danger" data-act="delete" data-id="' + i.id + '">Delete</button>' +
        "</div></article>";
    }).join("");
  }

  /* form: add / edit */
  $("mistake-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var now = Date.now();
    var id = $("f-id").value;
    var data = {
      subject: $("f-subject").value,
      question: $("f-question").value.trim(),
      myAnswer: $("f-my-answer").value.trim(),
      correctAnswer: $("f-correct-answer").value.trim(),
      cause: selectedCause
    };
    if (id) {
      items = items.map(function (i) {
        return i.id === id ? Object.assign({}, i, data) : i;
      });
      toast("Mistake updated.");
    } else {
      var sched = newSchedule(now);
      items.unshift(Object.assign({
        id: "m" + now + Math.random().toString(36).slice(2, 8),
        explanation: "", level: sched.level, dueAt: sched.dueAt,
        createdAt: now, reviews: 0
      }, data));
      toast("Logged. First review: tomorrow. Cause tagged: " + data.cause + ".");
    }
    markActive(); save(); resetForm(); render();
  });
  function resetForm() {
    $("mistake-form").reset(); $("f-id").value = "";
    $("form-title").textContent = "＋ Log a mistake";
    $("btn-save").textContent = "Save mistake";
    $("btn-cancel-edit").classList.add("hidden");
    selectedCause = CAUSES[0]; renderChips();
  }
  $("btn-cancel-edit").addEventListener("click", resetForm);

  /* list actions */
  $("mistake-list").addEventListener("click", function (e) {
    var btn = e.target.closest("button[data-act]");
    if (!btn) return;
    var item = items.filter(function (i) { return i.id === btn.dataset.id; })[0];
    if (!item) return;
    if (btn.dataset.act === "delete") {
      if (confirm("Delete this mistake permanently?")) {
        items = items.filter(function (i) { return i.id !== item.id; });
        save(); render(); toast("Deleted.");
      }
    } else if (btn.dataset.act === "edit") {
      $("f-id").value = item.id;
      $("f-subject").value = item.subject;
      $("f-question").value = item.question;
      $("f-my-answer").value = item.myAnswer;
      $("f-correct-answer").value = item.correctAnswer;
      selectedCause = item.cause; renderChips();
      $("form-title").textContent = "✎ Edit mistake";
      $("btn-save").textContent = "Save changes";
      $("btn-cancel-edit").classList.remove("hidden");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (btn.dataset.act === "review") {
      startSession([item.id]);
    }
  });
  ["filter-search", "filter-subject", "filter-cause"].forEach(function (id) {
    $(id).addEventListener("input", render);
  });

  /* review session */
  function startSession(ids) {
    if (!ids.length) { toast("Nothing due. Come back tomorrow — or log a new mistake."); return; }
    session = { queue: ids.slice(), index: 0, revealed: false, done: 0, correct: 0 };
    $("review-panel").classList.remove("hidden");
    renderReview();
    $("review-panel").scrollIntoView({ behavior: "smooth" });
  }
  $("btn-start-review").addEventListener("click", function () {
    startSession(dueQueue(items, Date.now()).map(function (i) { return i.id; }));
  });
  $("btn-exit-review").addEventListener("click", function () {
    session = null; $("review-panel").classList.add("hidden"); render();
  });

  function renderReview() {
    var body = $("review-body");
    if (!session || session.index >= session.queue.length) {
      $("review-progress").textContent = "Done";
      body.innerHTML = '<p class="review-q">🎉 Session complete — ' + session.correct + "/" + session.done +
        " recalled. The ones you missed are already rescheduled for tomorrow.</p>" +
        '<button class="btn btn-primary" id="btn-close-review" type="button">Back to my bank</button>';
      $("btn-close-review").addEventListener("click", function () {
        session = null; $("review-panel").classList.add("hidden"); render();
      });
      return;
    }
    var item = items.filter(function (i) { return i.id === session.queue[session.index]; })[0];
    if (!item) { session.index++; renderReview(); return; }
    $("review-progress").textContent = (session.index + 1) + " / " + session.queue.length;

    if (!session.revealed) {
      body.innerHTML =
        '<p class="review-meta">' + esc(item.subject) + " · Cause last time: " + esc(item.cause) + " · Level " + item.level + "/" + MASTERED_LEVEL + "</p>" +
        '<div class="review-q">' + esc(item.question) + "</div>" +
        '<label>Answer it again — from memory, before peeking' +
        '<textarea id="review-attempt" rows="3" placeholder="Type your answer…"></textarea></label>' +
        '<button class="btn btn-primary" id="btn-reveal" type="button">Reveal answer</button>';
      $("btn-reveal").addEventListener("click", function () { session.revealed = true; renderReview(); });
    } else {
      body.innerHTML =
        '<p class="review-meta">' + esc(item.subject) + " · Cause last time: " + esc(item.cause) + "</p>" +
        '<div class="review-q">' + esc(item.question) + "</div>" +
        '<div class="answer-box answer-wrong"><strong>✗ Your original mistake</strong>' + esc(item.myAnswer) + "</div>" +
        '<div class="answer-box answer-right"><strong>✓ Correct answer</strong>' + esc(item.correctAnswer) + "</div>" +
        '<label>🗣 Feynman check — explain it in your own words, as if teaching a classmate' +
        '<textarea id="review-explanation" rows="3" placeholder="The trick is… because…">' + esc(item.explanation) + "</textarea></label>" +
        '<p class="feynman-note">Write at least a sentence (20+ characters) to unlock grading. If you can\'t teach it, you don\'t know it yet.</p>' +
        '<div class="rate-row">' +
          '<button class="btn btn-good" id="btn-got-it" type="button" disabled>✓ I got it this time</button>' +
          '<button class="btn btn-bad" id="btn-still-stuck" type="button" disabled>✗ Still stuck — reset</button>' +
        "</div>";
      var box = $("review-explanation");
      function gate() {
        var ok = box.value.trim().length >= 20;
        $("btn-got-it").disabled = !ok;
        $("btn-still-stuck").disabled = !ok;
      }
      box.addEventListener("input", gate); gate();
      $("btn-got-it").addEventListener("click", function () { grade(item, true, box.value.trim()); });
      $("btn-still-stuck").addEventListener("click", function () { grade(item, false, box.value.trim()); });
    }
  }

  function grade(item, correct, explanation) {
    var now = Date.now();
    var sched = scheduleReview(item, correct, now);
    items = items.map(function (i) {
      return i.id === item.id
        ? Object.assign({}, i, { level: sched.level, dueAt: sched.dueAt, explanation: explanation, reviews: i.reviews + 1 })
        : i;
    });
    session.done++; if (correct) session.correct++;
    session.index++; session.revealed = false;
    markActive(); save(); render(); renderReview();
    toast(correct
      ? (sched.level >= MASTERED_LEVEL ? "Mastered! 🎓" : "Level up — next review in " + INTERVALS_DAYS[Math.min(sched.level, 3)] + " days.")
      : "Reset to level 0 — it comes back tomorrow. That's the loop working.");
  }

  /* sample / import / export / clear */
  $("btn-load-sample").addEventListener("click", function () {
    items = sampleData(Date.now()).concat(items);
    markActive(); save(); render();
    toast("Sample data loaded — 4 mistakes are due today. Hit Start review.");
  });
  $("btn-export").addEventListener("click", function () {
    var blob = new Blob([JSON.stringify({ app: "MistakeLoop", version: 1, exportedAt: new Date().toISOString(), items: items }, null, 2)],
                        { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "mistakeloop-export.json";
    a.click();
    URL.revokeObjectURL(a.href);
  });
  $("file-import").addEventListener("change", function (e) {
    var file = e.target.files[0];
    if (!file) return;
    file.text().then(function (text) {
      var parsed = JSON.parse(text);
      var raw = Array.isArray(parsed) ? parsed : parsed.items;
      if (!Array.isArray(raw)) throw new Error("bad format");
      var clean = raw.map(validateItem).filter(Boolean);
      items = clean.concat(items);
      markActive(); save(); render();
      toast("Imported " + clean.length + " mistakes.");
    }).catch(function () { toast("Import failed — that file isn't a MistakeLoop export."); });
    e.target.value = "";
  });
  $("btn-clear").addEventListener("click", function () {
    if (confirm("Delete ALL mistakes? Export first if you want a backup.")) {
      items = []; save(); render(); toast("Cleared.");
    }
  });

  /* init filters + first paint */
  SUBJECTS.forEach(function (s) { $("filter-subject").insertAdjacentHTML("beforeend", "<option>" + esc(s) + "</option>"); });
  CAUSES.forEach(function (c) { $("filter-cause").insertAdjacentHTML("beforeend", "<option>" + esc(c) + "</option>"); });
  renderChips();
  render();
}

/* Node export for unit tests (ignored in the browser). */
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    INTERVALS_DAYS: INTERVALS_DAYS, MASTERED_LEVEL: MASTERED_LEVEL,
    CAUSES: CAUSES, SUBJECTS: SUBJECTS, DAY_MS: DAY_MS,
    startOfDay: startOfDay, newSchedule: newSchedule, scheduleReview: scheduleReview,
    isDue: isDue, dueQueue: dueQueue, computeStats: computeStats,
    computeStreak: computeStreak, validateItem: validateItem, sampleData: sampleData
  };
}
