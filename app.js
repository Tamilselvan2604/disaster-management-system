/* DisasterLens - live report monitor */
"use strict";

const CATEGORIES = ["cyclone", "earthquake", "fire", "flood", "landslide", "other"];
const LABELS = {
  cyclone: "Cyclone", earthquake: "Earthquake", fire: "Fire",
  flood: "Flood", landslide: "Landslide", other: "General chat",
};
const COLORS = {
  cyclone: "#2ee6a8", earthquake: "#a78bfa", fire: "#ff7a45",
  flood: "#4f8cff", landslide: "#f0b429", other: "#7c8998",
};

const state = {
  queue: [], index: 0, timer: null, delay: 1700, paused: false,
  total: 0, reports: 0, critical: 0, urgentYes: 0, urgentNo: 0,
  counts: Object.fromEntries(CATEGORIES.map((c) => [c, 0])),
  log: [],
};

const $ = (id) => document.getElementById(id);
let categoryChart = null;
let urgencyChart = null;

/* ---------- small helpers ---------- */

function node(tag, className, text) {
  const item = document.createElement(tag);
  if (className) item.className = className;
  if (text !== undefined) item.textContent = text;
  return item;
}

function clock() {
  return new Date().toLocaleTimeString("en-GB", { hour12: false });
}

function pct(value) {
  return (value * 100).toFixed(1) + "%";
}

function setStreamState(text, live) {
  const box = $("stream-state");
  box.innerHTML = "";
  box.appendChild(node("span", "dot"));
  box.appendChild(document.createTextNode(" " + text));
  box.classList.toggle("off", !live);
}

/* ---------- charts ---------- */

function drawCharts() {
  const categoryValues = CATEGORIES.map((c) => state.counts[c]);

  if (!categoryChart) {
    categoryChart = new Chart($("category-chart"), {
      type: "bar",
      data: {
        labels: CATEGORIES.map((c) => LABELS[c]),
        datasets: [{
          data: categoryValues,
          backgroundColor: CATEGORIES.map((c) => COLORS[c]),
          borderRadius: 6,
          maxBarThickness: 30,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 220 },
        plugins: { legend: { display: false } },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: "#8a98ab", font: { size: 10.5 } },
          },
          y: {
            beginAtZero: true,
            grid: { color: "rgba(255,255,255,.06)" },
            ticks: { color: "#8a98ab", precision: 0, font: { size: 11 } },
          },
        },
      },
    });
  } else {
    categoryChart.data.datasets[0].data = categoryValues;
    categoryChart.update("none");
  }

  const urgentValues = [state.urgentYes, state.urgentNo];
  if (!urgencyChart) {
    urgencyChart = new Chart($("urgency-chart"), {
      type: "doughnut",
      data: {
        labels: ["Critical", "Routine"],
        datasets: [{
          data: urgentValues,
          backgroundColor: ["#ff6b7a", "#24334a"],
          borderWidth: 0,
          hoverOffset: 4,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "68%",
        animation: { duration: 220 },
        plugins: {
          legend: {
            position: "bottom",
            labels: { color: "#8a98ab", boxWidth: 10, boxHeight: 10, font: { size: 11 } },
          },
        },
      },
    });
  } else {
    urgencyChart.data.datasets[0].data = urgentValues;
    urgencyChart.update("none");
  }
}

/* ---------- panels ---------- */

function categoryChip(category) {
  const chip = node("span", "chip chip-" + category, LABELS[category] || category);
  return chip;
}

function addFeedItem(comment, result) {
  const empty = $("feed-empty");
  if (empty) empty.remove();

  const item = node("li", "msg msg-" + result.category);
  const top = node("div", "msg-top");
  top.appendChild(node("span", "msg-author", "@" + comment.author));
  top.appendChild(node("span", "msg-time", comment.time || clock()));
  top.appendChild(categoryChip(result.category));
  const urgency = node("span", "chip " + (result.urgent ? "chip-critical" : "chip-routine"), result.urgency);
  top.appendChild(urgency);

  item.appendChild(top);
  item.appendChild(node("p", "msg-text", comment.text));

  const feed = $("feed");
  feed.prepend(item);
  while (feed.children.length > 30) feed.lastElementChild.remove();

  if (result.isDisaster) addLogRow(comment, result);
  if (result.urgent) showAlert(comment, result);
}

function addLogRow(comment, result) {
  state.log.unshift({ time: comment.time || clock(), category: result.category, result, text: comment.text });
  renderLog();
}

function renderLog() {
  const body = $("log-body");
  body.innerHTML = "";
  if (!state.log.length) {
    const row = node("tr", "empty-row");
    const cell = node("td", "", "No reports yet.");
    cell.colSpan = 4;
    row.appendChild(cell);
    body.appendChild(row);
    return;
  }
  state.log.slice(0, 12).forEach((entry) => {
    const row = node("tr");
    row.appendChild(node("td", "mono", entry.time));
    const cat = node("td");
    cat.appendChild(categoryChip(entry.category));
    row.appendChild(cat);
    const urg = node("td");
    urg.appendChild(node("span", "chip " + (entry.result.urgent ? "chip-critical" : "chip-routine"), entry.result.urgency));
    row.appendChild(urg);
    row.appendChild(node("td", "log-text", entry.text));
    body.appendChild(row);
  });
}

function showAlert(comment, result) {
  $("alert-empty").hidden = true;
  $("alert-body").hidden = false;
  $("alert-card").classList.add("hot");
  $("alert-text").textContent = "\u201C" + comment.text + "\u201D";
  $("alert-meta").textContent = LABELS[result.category] + " · " +
    pct(result.confidence) + " confidence · @" + comment.author + " · " + (comment.time || clock());
}

function updateStats() {
  $("count-comments").textContent = state.total;
  $("count-reports").textContent = state.reports;
  $("count-critical").textContent = state.critical;
  $("count-total").textContent = "of " + state.queue.length + " in the sample";

  const best = CATEGORIES.reduce((a, b) => (state.counts[b] > state.counts[a] ? b : a), "other");
  const bestCount = state.counts[best];
  if (bestCount === 0) {
    $("top-category").textContent = "—";
    $("top-category-note").textContent = "waiting for reports";
  } else {
    $("top-category").textContent = LABELS[best];
    $("top-category-note").textContent = bestCount + (bestCount === 1 ? " comment" : " comments");
  }
}

function handle(comment, result) {
  state.total += 1;
  state.counts[result.category] = (state.counts[result.category] || 0) + 1;
  if (result.urgent) state.urgentYes += 1;
  else state.urgentNo += 1;
  if (result.isDisaster) state.reports += 1;
  if (result.urgent) state.critical += 1;

  addFeedItem(comment, result);
  updateStats();
  drawCharts();
}

/* ---------- stream ---------- */

async function tick() {
  if (state.paused) return;
  if (state.index >= state.queue.length) {
    stopStream("Sample finished", "The sample feed ended. Press Reset to run it again.");
    return;
  }
  const comment = state.queue[state.index];
  state.index += 1;

  try {
    const response = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: comment.text }),
    });
    if (!response.ok) throw new Error("analyze failed with " + response.status);
    const result = await response.json();
    handle(comment, result);
  } catch (error) {
    stopStream("Offline", "The model did not answer. Start the app with python app.py, then reload this page.");
  }
}

function startStream() {
  if (state.timer) clearInterval(state.timer);
  state.timer = setInterval(tick, state.delay);
  tick();
}

function stopStream(label, message) {
  if (state.timer) {
    clearInterval(state.timer);
    state.timer = null;
  }
  setStreamState(label, false);
  if (message && !$("feed").children.length) {
    $("feed").appendChild(node("li", "feed-empty", message));
  }
}

/* ---------- controls ---------- */

function wireControls() {
  $("play-btn").addEventListener("click", () => {
    state.paused = !state.paused;
    $("play-btn").textContent = state.paused ? "Play" : "Pause";
    setStreamState(state.paused ? "Paused" : "Live", !state.paused);
    if (!state.paused && !state.timer) startStream();
  });

  const speeds = [1, 2, 0.5];
  let speedIndex = 0;
  $("speed-btn").addEventListener("click", () => {
    speedIndex = (speedIndex + 1) % speeds.length;
    const speed = speeds[speedIndex];
    state.delay = Math.round(1700 / speed);
    $("speed-btn").textContent = speed + "x";
    if (state.timer && !state.paused) startStream();
  });

  $("reset-btn").addEventListener("click", () => init(true));

  $("manual-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const text = $("manual-text").value.trim();
    if (!text) return;

    const button = $("manual-btn");
    button.disabled = true;
    button.textContent = "Analyzing…";

    try {
      const response = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      if (!response.ok) throw new Error("report failed");
      const result = await response.json();

      $("manual-result").hidden = false;
      const cat = $("result-category");
      cat.className = "chip chip-" + result.category;
      cat.textContent = LABELS[result.category] || result.category;
      const urg = $("result-urgency");
      urg.className = "chip " + (result.urgent ? "chip-critical" : "chip-routine");
      urg.textContent = result.urgency;
      $("result-conf").textContent = pct(result.confidence) + " confidence";
      $("result-bar").style.width = Math.max(4, result.confidence * 100) + "%";
      $("result-bar").style.background = COLORS[result.category] || "#4f8cff";

      const ranked = $("result-ranked");
      ranked.innerHTML = "";
      (result.top || []).forEach((entry) => {
        const row = node("li");
        row.appendChild(node("span", "", LABELS[entry.label] || entry.label));
        row.appendChild(node("span", "mono", pct(entry.probability)));
        ranked.appendChild(row);
      });

      handle({ author: "you", text, time: clock() }, result);
    } catch (error) {
      $("manual-note").textContent = "Could not reach the model. Is app.py running?";
    } finally {
      button.disabled = false;
      button.textContent = "Analyze";
    }
  });
}

/* ---------- model card ---------- */

async function loadMetrics() {
  try {
    const response = await fetch("/api/metrics");
    if (!response.ok) return;
    const data = await response.json();
    const m = data.metrics;

    $("model-badge").lastChild.textContent = " " + data.model;
    $("m-accuracy").textContent = pct(m.categoryAccuracy);
    $("m-macro").textContent = m.categoryMacroF1.toFixed(3);
    $("m-prec").textContent = pct(m.urgentPrecision);
    $("m-rec").textContent = pct(m.urgentRecall);

    const body = $("scores-body");
    body.innerHTML = "";
    CATEGORIES.forEach((name) => {
      const row = m.perCategory[name];
      if (!row) return;
      const tr = node("tr");
      const first = node("td");
      first.appendChild(categoryChip(name));
      tr.appendChild(first);
      tr.appendChild(node("td", "mono", row.precision.toFixed(3)));
      tr.appendChild(node("td", "mono", row.recall.toFixed(3)));
      tr.appendChild(node("td", "mono", row.f1.toFixed(3)));
      tr.appendChild(node("td", "mono", String(row.support)));
      body.appendChild(tr);
    });

    $("metrics-note").textContent = m.rows + " labelled comments · " + m.split;
    $("metrics-foot").textContent =
      "Scores come from " + m.testRows + " held-out comments. Small classes move a lot between splits, " +
      "so treat one test row as about 3 points.";
  } catch (error) {
    $("metrics-note").textContent = "Metrics not loaded.";
  }
}

/* ---------- boot ---------- */

async function loadStream() {
  try {
    const response = await fetch("/api/stream");
    if (!response.ok) throw new Error("stream failed");
    const data = await response.json();
    $("channel").textContent = data.channel + " · " + data.count + " comments";
    state.queue = data.comments.map((c) => ({ author: c.author, text: c.text, time: clock() }));
    $("count-total").textContent = "of " + state.queue.length + " in the sample";
    return true;
  } catch (error) {
    stopStream("Offline", "The sample feed did not load. Start the app with python app.py, then reload this page.");
    return false;
  }
}

async function init(reset) {
  if (reset) {
    if (state.timer) clearInterval(state.timer);
    state.timer = null;
    state.index = 0;
    state.total = 0;
    state.reports = 0;
    state.critical = 0;
    state.urgentYes = 0;
    state.urgentNo = 0;
    state.log = [];
    state.counts = Object.fromEntries(CATEGORIES.map((c) => [c, 0]));
    state.paused = false;
    $("play-btn").textContent = "Pause";
    $("feed").innerHTML = "";
    $("feed").appendChild(node("li", "feed-empty", "Restarting the sample feed…"));
    $("alert-body").hidden = true;
    $("alert-empty").hidden = false;
    $("alert-card").classList.remove("hot");
    renderLog();
    updateStats();
    drawCharts();
  }

  const ready = await loadStream();
  if (!ready) return;
  setStreamState("Live", true);
  startStream();
}

wireControls();
renderLog();
updateStats();
drawCharts();
loadMetrics();
init(false);
