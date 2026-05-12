// Main entry: wires up 3D scene, data source manager, SCADA UI, alarms, HUD.
import { TANKS } from "./tanks-config.js";
import { SceneManager } from "./scene/scene-manager.js";
import {
  DataBus, MockSource, ManualSource, RestSource, WsSource, CsvSource
} from "./data-sources.js";
import { TrendChart } from "./ui/charts.js";
import { AlarmManager } from "./ui/alarms.js";
import { DataLogger } from "./ui/data-log.js";

// ------------------------------------------------------------------
// State
// ------------------------------------------------------------------
const state = {
  focusTankId: TANKS[0].id,
  source: "mock"
};

// ------------------------------------------------------------------
// 3D Scene
// ------------------------------------------------------------------
const sceneRoot = document.getElementById("scene-root");
const scene = new SceneManager(sceneRoot, TANKS);
scene.onPick((id) => selectTank(id));

// ------------------------------------------------------------------
// Data bus & sources
// ------------------------------------------------------------------
const bus = new DataBus();
const mock = new MockSource(bus, TANKS);
const manual = new ManualSource(bus);
const rest = new RestSource(bus);
const ws = new WsSource(bus);
const csv = new CsvSource(bus);
let activeSource = mock;
mock.start();

function switchSource(kind) {
  state.source = kind;
  activeSource?.stop?.();
  // Toggle visibility of ds-block panels
  document.querySelectorAll(".ds-block").forEach(el => {
    el.classList.toggle("active", el.dataset.ds === kind);
  });
  const statusChip = document.getElementById("status-chip");
  statusChip.querySelector(".dot").className = "dot live";
  statusChip.lastChild.textContent = " " + kind.toUpperCase();

  switch (kind) {
    case "mock":     activeSource = mock; mock.start(); break;
    case "manual":
      manual.setTank(state.focusTankId);
      // Seed from manual input DOM
      manual.values.level       = +document.getElementById("manual-level").value;
      manual.values.temperature = +document.getElementById("manual-temp").value;
      manual.values.pressure    = +document.getElementById("manual-pressure").value;
      manual.start();
      activeSource = manual;
      break;
    case "rest":
      rest.configure({
        url: document.getElementById("rest-url").value,
        tankId: state.focusTankId,
        interval: +document.getElementById("rest-interval").value
      });
      activeSource = rest; // user clicks Connect to actually start
      break;
    case "websocket":
      ws.configure({ url: document.getElementById("ws-url").value });
      activeSource = ws;
      break;
    case "csv":
      csv.configure({
        tankId: state.focusTankId,
        speed: +document.getElementById("csv-speed").value
      });
      activeSource = csv;
      break;
  }
}

// ------------------------------------------------------------------
// UI - Tank selector
// ------------------------------------------------------------------
const tankSelect = document.getElementById("tank-select");
for (const t of TANKS) {
  const opt = document.createElement("option");
  opt.value = t.id;
  opt.textContent = `${t.id} — ${t.name}`;
  tankSelect.appendChild(opt);
}
tankSelect.value = state.focusTankId;
tankSelect.addEventListener("change", () => selectTank(tankSelect.value));

function selectTank(id) {
  state.focusTankId = id;
  tankSelect.value = id;
  scene.setFocusTank(id);
  const t = TANKS.find(x => x.id === id);
  document.getElementById("tank-meta").innerHTML = `
    <div><span>Name</span><b>${t.name}</b></div>
    <div><span>Product</span><b>${t.product}</b></div>
    <div><span>Capacity</span><b>${t.capacity_m3.toLocaleString()} m³</b></div>
    <div><span>Radius × Height</span><b>${t.radius} × ${t.height} m</b></div>
    <div><span>Alarms Hi/Lo</span><b>${t.alarms.hi}% / ${t.alarms.lo}%</b></div>`;
  document.getElementById("hud-id").textContent = id;

  // Retune source-specific tank linkage
  if (state.source === "manual") manual.setTank(id);
  if (state.source === "rest")
    rest.configure({
      url: document.getElementById("rest-url").value,
      tankId: id,
      interval: +document.getElementById("rest-interval").value
    });
  if (state.source === "csv") csv.configure({ tankId: id, speed: +document.getElementById("csv-speed").value });

  // Reset charts for the new tank
  levelChart.reset(0, 100);
  pressureChart.reset(95, 110);
  tempChart.reset(10, 45);
}
selectTank(state.focusTankId);

// ------------------------------------------------------------------
// UI - Data source switching
// ------------------------------------------------------------------
const dsSelect = document.getElementById("data-source-select");
dsSelect.addEventListener("change", () => switchSource(dsSelect.value));
switchSource("mock");

document.getElementById("rest-connect").addEventListener("click", () => {
  rest.configure({
    url: document.getElementById("rest-url").value,
    tankId: state.focusTankId,
    interval: +document.getElementById("rest-interval").value
  });
  rest.start();
  activeSource = rest;
});

document.getElementById("ws-connect").addEventListener("click", () => {
  ws.configure({ url: document.getElementById("ws-url").value });
  ws.start();
  activeSource = ws;
});

document.getElementById("csv-file").addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  await csv.loadFile(file);
  csv.configure({ tankId: state.focusTankId, speed: +document.getElementById("csv-speed").value });
  csv.start();
  activeSource = csv;
});

// Manual sliders
const manualL = document.getElementById("manual-level");
const manualT = document.getElementById("manual-temp");
const manualP = document.getElementById("manual-pressure");
manualL.addEventListener("input", () => manual.set("level", +manualL.value));
manualT.addEventListener("input", () => manual.set("temperature", +manualT.value));
manualP.addEventListener("input", () => manual.set("pressure", +manualP.value));

// ------------------------------------------------------------------
// UI - Environment
// ------------------------------------------------------------------
const weatherSel = document.getElementById("weather-select");
const windSlider = document.getElementById("wind-speed");
weatherSel.addEventListener("change", () => scene.setWeather(weatherSel.value));
windSlider.addEventListener("input", () => scene.setWind(+windSlider.value));
scene.setWeather("clear");
scene.setWind(+windSlider.value);

// ------------------------------------------------------------------
// UI - View buttons
// ------------------------------------------------------------------
document.querySelectorAll(".btn[data-view]").forEach(btn =>
  btn.addEventListener("click", () => scene.setView(btn.dataset.view))
);

// ------------------------------------------------------------------
// Charts
// ------------------------------------------------------------------
const levelChart    = new TrendChart(document.getElementById("chart-level"),    { color: "#4ee7ff", min: 0,  max: 100, label: "Level %" });
const pressureChart = new TrendChart(document.getElementById("chart-pressure"), { color: "#ffb84d", min: 95, max: 110, label: "Pressure kPa" });
const tempChart     = new TrendChart(document.getElementById("chart-temp"),     { color: "#a5ff8a", min: 10, max: 45,  label: "Temperature °C" });

// ------------------------------------------------------------------
// Alarms & Logging
// ------------------------------------------------------------------
const alarms = new AlarmManager();
const logger = new DataLogger(3000);
const alarmListEl = document.getElementById("alarm-list");
const logEl = document.getElementById("data-log");

document.getElementById("log-clear").addEventListener("click", () => {
  logger.clear();
  logEl.textContent = "";
});
document.getElementById("log-export").addEventListener("click", () => {
  logger.download(`${state.focusTankId}-log.csv`);
});

function renderAlarms() {
  const list = alarms.getAll();
  if (!list.length) {
    alarmListEl.innerHTML = `<li class="empty">No active alarms</li>`;
    document.getElementById("status-chip").querySelector(".dot").className = "dot live";
    return;
  }
  const hasHi = list.some(a => a.level === "lvl-high");
  document.getElementById("status-chip").querySelector(".dot").className = "dot " + (hasHi ? "err" : "warn");
  alarmListEl.innerHTML = list.map(a =>
    `<li class="${a.level}">
       <span>${escapeHtml(a.msg)}</span>
       <time>${new Date(a.ts).toLocaleTimeString()}</time>
     </li>`).join("");
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;" }[c]));
}

// ------------------------------------------------------------------
// Data handling: update readouts + charts + alarms + log
// ------------------------------------------------------------------
const readings = new Map(); // tankId -> latest reading
bus.addEventListener("reading", (e) => {
  const r = e.detail;
  readings.set(r.tankId, r);
  logger.push(r);

  const tank = TANKS.find(t => t.id === r.tankId);
  const newAlarms = alarms.evaluate(tank, r);
  if (newAlarms.length) renderAlarms();

  // If this reading is for focused tank, update UI
  if (r.tankId !== state.focusTankId) return;
  updateReadouts(r, tank);
  appendLogLine(r);
});

bus.addEventListener("error", (e) => {
  const d = e.detail;
  appendLogLine({ tankId: "SYS", level: NaN, pressure: NaN, temperature: NaN, flow: NaN,
    _err: `[${d.source}] ${d.message}` });
});

function updateReadouts(r, tank) {
  const level = +r.level || 0;
  const volume = tank ? (tank.capacity_m3 * level / 100) : 0;
  document.getElementById("rd-level").textContent    = level.toFixed(1);
  document.getElementById("rd-volume").textContent   = volume.toFixed(0);
  document.getElementById("rd-temp").textContent     = (+r.temperature || 0).toFixed(1);
  document.getElementById("rd-pressure").textContent = (+r.pressure || 0).toFixed(1);
  document.getElementById("rd-flow").textContent     = (+r.flow || 0).toFixed(1);
  document.getElementById("rd-density").textContent  = tank ? tank.density : "--";

  // Gauge color by alarm
  const lvlGauge = document.getElementById("rd-level").parentElement;
  lvlGauge.classList.remove("alarm", "warn");
  if (tank) {
    if (level >= tank.alarms.hiHi || level <= tank.alarms.loLo) lvlGauge.classList.add("alarm");
    else if (level >= tank.alarms.hi || level <= tank.alarms.lo) lvlGauge.classList.add("warn");
  }

  // HUD text
  document.getElementById("hud-level").textContent = level.toFixed(1);
  document.getElementById("hud-temp").textContent  = (+r.temperature || 0).toFixed(1);

  levelChart.push(level);
  pressureChart.push(+r.pressure || 0);
  tempChart.push(+r.temperature || 0);
}

function appendLogLine(r) {
  const t = new Date(r.ts ?? Date.now()).toLocaleTimeString();
  const line = r._err
    ? `[${t}] ${r._err}`
    : `[${t}] ${r.tankId}  L=${(+r.level).toFixed(1)}%  P=${(+r.pressure).toFixed(1)}kPa  T=${(+r.temperature).toFixed(1)}°C  F=${(+r.flow||0).toFixed(1)}m³/h`;
  logEl.textContent = (logEl.textContent + "\n" + line).split("\n").slice(-200).join("\n");
  logEl.scrollTop = logEl.scrollHeight;
}

// ------------------------------------------------------------------
// Animation loop
// ------------------------------------------------------------------
const hud = document.getElementById("hud-label");
const clockEl = document.getElementById("clock");
const fpsEl = document.getElementById("fps");
let lastT = performance.now();
let frames = 0;
let fpsT = lastT;

function loop(now) {
  requestAnimationFrame(loop);
  scene.update(readings);

  // HUD positioning
  const hp = scene.getHudScreenPosition();
  if (hp && hp.visible) {
    hud.style.display = "block";
    hud.style.left = hp.x + "px";
    hud.style.top  = hp.y + "px";
  } else {
    hud.style.display = "none";
  }

  // Draw charts
  levelChart.draw();
  pressureChart.draw();
  tempChart.draw();

  // Clock & FPS
  frames++;
  if (now - fpsT >= 500) {
    const fps = Math.round(frames * 1000 / (now - fpsT));
    fpsEl.textContent = "FPS " + fps;
    frames = 0; fpsT = now;
  }
  clockEl.textContent = new Date().toLocaleTimeString();
}
requestAnimationFrame(loop);

// ------------------------------------------------------------------
// Startup: one-time render of alarms state
// ------------------------------------------------------------------
renderAlarms();
