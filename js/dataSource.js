// ============================================================================
//  dataSource.js - Unified live data layer (Digital Twin input)
// ============================================================================
//  Exposes a DataSourceManager with pluggable back-ends:
//    - mock       : synthetic IoT stream with random-walk + drift
//    - rest       : periodic fetch of a JSON endpoint
//    - websocket  : push-stream of JSON messages
//    - csv        : replay a CSV/TSV file at chosen playback rate
//    - manual     : slider-driven values
//
//  All back-ends call this._emit({ tankId, level, pressure, temperature,
//  flow, density, timestamp }) on a single listener provided by the UI.
//
//  A single tank at a time is "bound" to the data source via setBoundTankId().
//  For multi-tank live streams, you can supply a per-tank record in the JSON.
// ============================================================================

export class DataSourceManager {
  constructor() {
    this.mode = 'mock';
    this.boundTankId = null;
    this.listener = null;

    // Mock-only state
    this._mock = {
      level: 62, pressure: 101.3, temperature: 28, flow: 0,
      drift: 0, phase: 0,
    };
    this._mockTimer = null;

    // REST state
    this._rest = { url: '', intervalMs: 2000, timer: null };

    // WebSocket state
    this._ws = { url: '', socket: null, reconnectTimer: null };

    // CSV state
    this._csv = { rows: [], index: 0, speed: 1, timer: null, t0: 0 };

    // Manual sliders current snapshot
    this._manual = { level: 62, pressure: 101.3, temperature: 28, flow: 0 };
  }

  // --------------------------------------------------------------------------
  //  Wiring
  // --------------------------------------------------------------------------
  onData(fn) { this.listener = fn; }
  setBoundTankId(id) { this.boundTankId = id; }

  _emit(payload) {
    if (!this.listener) return;
    this.listener({
      tankId: payload.tankId ?? this.boundTankId,
      level: payload.level,
      pressure: payload.pressure,
      temperature: payload.temperature,
      flow: payload.flow ?? 0,
      density: payload.density ?? 740,
      timestamp: payload.timestamp ?? Date.now(),
      source: this.mode,
    });
  }

  // --------------------------------------------------------------------------
  //  Mode switching
  // --------------------------------------------------------------------------
  setMode(mode) {
    if (mode === this.mode) return;
    this._stopCurrent();
    this.mode = mode;
    this._startCurrent();
  }

  _stopCurrent() {
    if (this._mockTimer) { clearInterval(this._mockTimer); this._mockTimer = null; }
    if (this._rest.timer) { clearInterval(this._rest.timer); this._rest.timer = null; }
    if (this._ws.socket) {
      try { this._ws.socket.close(); } catch (e) { /* noop */ }
      this._ws.socket = null;
    }
    if (this._ws.reconnectTimer) { clearTimeout(this._ws.reconnectTimer); this._ws.reconnectTimer = null; }
    if (this._csv.timer) { clearInterval(this._csv.timer); this._csv.timer = null; }
  }

  _startCurrent() {
    if (this.mode === 'mock')     this._startMock();
    if (this.mode === 'manual')   { /* emits on manual input events */ }
    // REST & WebSocket start only when user clicks Connect
    // CSV starts only after file is chosen
  }

  start() { this._startCurrent(); }
  stop()  { this._stopCurrent(); }

  // --------------------------------------------------------------------------
  //  MOCK generator — correlated random walk + sinusoidal drift
  // --------------------------------------------------------------------------
  _startMock() {
    const s = this._mock;
    const hz = 5; // 5 Hz
    this._mockTimer = setInterval(() => {
      s.phase += 1 / hz;
      // Drift cycle (slow fill / empty)
      s.drift = Math.sin(s.phase * 0.02) * 35;
      // Random walk on level with slow bounds
      const target = 55 + s.drift + Math.sin(s.phase * 0.005) * 20;
      s.level += (target - s.level) * 0.04 + (Math.random() - 0.5) * 0.25;
      s.level = Math.max(2, Math.min(98, s.level));

      // Pressure coupled weakly to level + noise
      s.pressure = 101.0 + (s.level - 50) * 0.02 + (Math.random() - 0.5) * 0.35;

      // Temperature slow sinusoid (day cycle) + noise
      s.temperature = 28 + Math.sin(s.phase * 0.01) * 6 + (Math.random() - 0.5) * 0.25;

      // Flow = derivative of level (approx), positive = filling
      s.flow = (target - s.level) * 8;

      this._emit({
        level: s.level,
        pressure: s.pressure,
        temperature: s.temperature,
        flow: s.flow,
      });
    }, 1000 / hz);
  }

  // --------------------------------------------------------------------------
  //  REST polling
  // --------------------------------------------------------------------------
  connectRest(url, intervalMs = 2000) {
    this._stopCurrent();
    this.mode = 'rest';
    this._rest.url = url;
    this._rest.intervalMs = Math.max(250, intervalMs);
    const poll = async () => {
      if (!this._rest.url) return;
      const u = this._rest.url.replace('{id}', encodeURIComponent(this.boundTankId ?? ''));
      try {
        const r = await fetch(u, { cache: 'no-store' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const data = await r.json();
        this._emit(this._normalizeRow(data));
      } catch (err) {
        console.warn('[REST] poll failed:', err.message);
      }
    };
    poll();
    this._rest.timer = setInterval(poll, this._rest.intervalMs);
  }

  // --------------------------------------------------------------------------
  //  WebSocket
  // --------------------------------------------------------------------------
  connectWebSocket(url) {
    this._stopCurrent();
    this.mode = 'websocket';
    this._ws.url = url;
    this._wsConnect();
  }

  _wsConnect() {
    try {
      const s = new WebSocket(this._ws.url);
      s.onopen = () => console.log('[WS] connected', this._ws.url);
      s.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          // Filter to our bound tank if message carries tankId
          if (this.boundTankId && msg.tankId && msg.tankId !== this.boundTankId) return;
          this._emit(this._normalizeRow(msg));
        } catch (err) { /* ignore non-JSON */ }
      };
      s.onclose = () => {
        console.warn('[WS] closed, retrying in 3s');
        this._ws.reconnectTimer = setTimeout(() => this._wsConnect(), 3000);
      };
      s.onerror = (e) => console.warn('[WS] error', e);
      this._ws.socket = s;
    } catch (err) {
      console.warn('[WS] connect failed:', err.message);
    }
  }

  // --------------------------------------------------------------------------
  //  CSV replay
  // --------------------------------------------------------------------------
  async loadCsvFile(file, speedMult = 1) {
    this._stopCurrent();
    this.mode = 'csv';
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter(Boolean);
    if (lines.length < 2) return;
    const header = lines[0].split(/[,\t]/).map(s => s.trim().toLowerCase());
    const idx = {
      timestamp:   header.indexOf('timestamp'),
      level:       header.indexOf('level'),
      pressure:    header.indexOf('pressure'),
      temperature: header.indexOf('temperature'),
      flow:        header.indexOf('flow'),
    };
    const rows = lines.slice(1).map(line => {
      const parts = line.split(/[,\t]/);
      return {
        timestamp:   idx.timestamp   >= 0 ? Number(parts[idx.timestamp])   : Date.now(),
        level:       idx.level       >= 0 ? Number(parts[idx.level])       : 0,
        pressure:    idx.pressure    >= 0 ? Number(parts[idx.pressure])    : 101.3,
        temperature: idx.temperature >= 0 ? Number(parts[idx.temperature]) : 25,
        flow:        idx.flow        >= 0 ? Number(parts[idx.flow])        : 0,
      };
    });
    this._csv.rows = rows;
    this._csv.index = 0;
    this._csv.speed = speedMult;

    // Emit at a fixed 10 Hz, stepping through rows based on timestamp delta * speed
    const hz = 10;
    const periodMs = 1000 / hz;
    this._csv.t0 = performance.now();
    const baseTs = rows[0].timestamp;

    this._csv.timer = setInterval(() => {
      const elapsedSimMs = (performance.now() - this._csv.t0) * this._csv.speed;
      // advance index until row timestamp > elapsed
      while (
        this._csv.index < rows.length - 1 &&
        (rows[this._csv.index + 1].timestamp - baseTs) < elapsedSimMs
      ) {
        this._csv.index++;
      }
      this._emit(this._normalizeRow(rows[this._csv.index]));
      if (this._csv.index >= rows.length - 1) {
        // loop
        this._csv.t0 = performance.now();
        this._csv.index = 0;
      }
    }, periodMs);
  }

  setCsvSpeed(mult) {
    this._csv.speed = Math.max(0.1, mult);
  }

  // --------------------------------------------------------------------------
  //  Manual mode
  // --------------------------------------------------------------------------
  setManual(field, value) {
    this._manual[field] = value;
    if (this.mode === 'manual') {
      this._emit({
        level: this._manual.level,
        pressure: this._manual.pressure,
        temperature: this._manual.temperature,
        flow: this._manual.flow,
      });
    }
  }

  // --------------------------------------------------------------------------
  //  Normalize: accept many field names/units from external sources
  // --------------------------------------------------------------------------
  _normalizeRow(raw) {
    if (!raw || typeof raw !== 'object') return {};
    const pick = (obj, keys) => {
      for (const k of keys) if (obj[k] !== undefined) return Number(obj[k]);
      return undefined;
    };
    let level = pick(raw, ['level', 'level_pct', 'percent', 'fill', 'fill_pct']);
    // If value looks like 0..1, convert to percent
    if (level !== undefined && level > 0 && level <= 1) level *= 100;

    return {
      tankId:      raw.tankId ?? raw.tank_id ?? raw.id ?? this.boundTankId,
      level:       level ?? 0,
      pressure:    pick(raw, ['pressure', 'press', 'kpa']) ?? 101.3,
      temperature: pick(raw, ['temperature', 'temp', 'celsius']) ?? 25,
      flow:        pick(raw, ['flow', 'flow_rate', 'flowrate']) ?? 0,
      density:     pick(raw, ['density', 'rho']) ?? 740,
      timestamp:   raw.timestamp ?? raw.ts ?? Date.now(),
    };
  }
}
