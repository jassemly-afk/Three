// Data source manager: switchable providers -> unified stream of readings
// Each reading has shape:
// { tankId, level, temperature, pressure, flow, ts }

export class DataBus extends EventTarget {
  constructor() {
    super();
    this.current = new Map(); // tankId -> latest reading
  }
  push(reading) {
    if (!reading || !reading.tankId) return;
    reading.ts = reading.ts ?? Date.now();
    this.current.set(reading.tankId, reading);
    this.dispatchEvent(new CustomEvent("reading", { detail: reading }));
  }
  latest(tankId) { return this.current.get(tankId); }
}

// --- 1. Mock simulated IoT stream -----------------------------------------
export class MockSource {
  constructor(bus, tanks) {
    this.bus = bus;
    this.tanks = tanks;
    this.state = new Map();
    for (const t of tanks) {
      this.state.set(t.id, {
        level: 40 + Math.random() * 40,
        temperature: 25 + Math.random() * 6,
        pressure: 100 + Math.random() * 3,
        flow: 0,
        dir: Math.random() > 0.5 ? 1 : -1
      });
    }
    this.timer = null;
  }
  start() {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), 200);
  }
  stop() { clearInterval(this.timer); this.timer = null; }
  tick() {
    for (const t of this.tanks) {
      const s = this.state.get(t.id);
      // Random walk + occasional direction flip
      if (Math.random() < 0.01) s.dir *= -1;
      s.level += s.dir * (0.05 + Math.random() * 0.08);
      if (s.level > 98) { s.level = 98; s.dir = -1; }
      if (s.level < 5)  { s.level = 5;  s.dir = 1; }
      s.temperature += (Math.random() - 0.5) * 0.1;
      s.pressure += (Math.random() - 0.5) * 0.15;
      s.flow = s.dir * (10 + Math.random() * 40);
      this.bus.push({
        tankId: t.id,
        level: s.level,
        temperature: s.temperature,
        pressure: s.pressure,
        flow: s.flow
      });
    }
  }
}

// --- 2. Manual input source -----------------------------------------------
export class ManualSource {
  constructor(bus) { this.bus = bus; this.tankId = null; this.timer = null;
    this.values = { level: 62, temperature: 28, pressure: 101, flow: 0 };
  }
  setTank(id) { this.tankId = id; }
  set(field, v) { this.values[field] = v; this.emit(); }
  start() { if (!this.timer) this.timer = setInterval(() => this.emit(), 500); }
  stop()  { clearInterval(this.timer); this.timer = null; }
  emit() {
    if (!this.tankId) return;
    this.bus.push({ tankId: this.tankId, ...this.values });
  }
}

// --- 3. REST polling source -----------------------------------------------
export class RestSource {
  constructor(bus) { this.bus = bus; this.url = ""; this.tankId = null; this.interval = 2000; this.timer = null; }
  configure({ url, tankId, interval }) {
    this.url = url; this.tankId = tankId; this.interval = interval || 2000;
  }
  start() {
    this.stop();
    this.timer = setInterval(() => this.poll(), this.interval);
    this.poll();
  }
  stop() { clearInterval(this.timer); this.timer = null; }
  async poll() {
    if (!this.url || !this.tankId) return;
    const endpoint = this.url.replace("{id}", encodeURIComponent(this.tankId));
    try {
      const r = await fetch(endpoint, { cache: "no-store" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const j = await r.json();
      this.bus.push({
        tankId: this.tankId,
        level: Number(j.level),
        temperature: Number(j.temperature ?? j.temp),
        pressure: Number(j.pressure),
        flow: Number(j.flow ?? 0)
      });
    } catch (e) {
      this.bus.dispatchEvent(new CustomEvent("error", {
        detail: { source: "rest", message: String(e) }
      }));
    }
  }
}

// --- 4. WebSocket source --------------------------------------------------
export class WsSource {
  constructor(bus) { this.bus = bus; this.url = ""; this.ws = null; }
  configure({ url }) { this.url = url; }
  start() {
    this.stop();
    if (!this.url) return;
    try {
      this.ws = new WebSocket(this.url);
      this.ws.onmessage = (ev) => {
        try {
          const j = JSON.parse(ev.data);
          const payload = Array.isArray(j) ? j : [j];
          for (const p of payload) {
            if (p && p.tankId) this.bus.push(p);
          }
        } catch (_) {}
      };
      this.ws.onerror = () => {
        this.bus.dispatchEvent(new CustomEvent("error", {
          detail: { source: "websocket", message: "WebSocket error" }
        }));
      };
    } catch (e) {
      this.bus.dispatchEvent(new CustomEvent("error", {
        detail: { source: "websocket", message: String(e) }
      }));
    }
  }
  stop() { if (this.ws) { try { this.ws.close(); } catch (_) {} this.ws = null; } }
}

// --- 5. CSV file source ---------------------------------------------------
// Accepts a CSV with columns: timestamp,level,pressure,temperature,flow[,tankId]
// Plays back rows at given speed.
export class CsvSource {
  constructor(bus) {
    this.bus = bus; this.rows = []; this.tankId = null;
    this.speed = 1; this.idx = 0; this.timer = null; this.startTs = 0; this.playStart = 0;
  }
  configure({ tankId, speed }) {
    this.tankId = tankId;
    this.speed = speed || 1;
  }
  async loadFile(file) {
    const text = await file.text();
    this.rows = this.parse(text);
    this.idx = 0;
    if (this.rows.length) this.startTs = this.rows[0].ts;
  }
  parse(text) {
    const lines = text.split(/\r?\n/).filter(Boolean);
    if (!lines.length) return [];
    const headers = lines[0].split(",").map(h => h.trim().toLowerCase());
    const out = [];
    for (let i = 1; i < lines.length; i++) {
      const cells = lines[i].split(",");
      const row = {};
      headers.forEach((h, k) => row[h] = cells[k]?.trim());
      const ts = Date.parse(row.timestamp) || Number(row.timestamp) || (Date.now() + i * 1000);
      out.push({
        ts,
        level: Number(row.level),
        pressure: Number(row.pressure),
        temperature: Number(row.temperature ?? row.temp),
        flow: Number(row.flow ?? 0),
        tankId: row.tankid || row["tank_id"]
      });
    }
    return out;
  }
  start() {
    this.stop();
    if (!this.rows.length) return;
    this.playStart = performance.now();
    this.startTs = this.rows[0].ts;
    this.timer = setInterval(() => this.tick(), 100);
  }
  stop() { clearInterval(this.timer); this.timer = null; }
  tick() {
    if (!this.rows.length) return;
    const elapsed = (performance.now() - this.playStart) * this.speed;
    while (this.idx < this.rows.length) {
      const r = this.rows[this.idx];
      if (r.ts - this.startTs > elapsed) break;
      this.bus.push({
        tankId: r.tankId || this.tankId,
        level: r.level,
        pressure: r.pressure,
        temperature: r.temperature,
        flow: r.flow
      });
      this.idx++;
    }
    if (this.idx >= this.rows.length) {
      // Loop playback
      this.idx = 0;
      this.playStart = performance.now();
    }
  }
}
