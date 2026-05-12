// Minimal dependency-free trend chart for real-time SCADA streaming.
// Pushes data points, rolls window, renders line + fill with grid.

export class TrendChart {
  constructor(canvas, { color = "#4ee7ff", min = 0, max = 100, label = "" }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.color = color;
    this.min = min;
    this.max = max;
    this.label = label;
    this.points = []; // {t, v}
    this.windowMs = 60_000;
    this._resize();
    window.addEventListener("resize", () => this._resize());
  }
  _resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = this.canvas.clientWidth || this.canvas.width;
    const h = this.canvas.clientHeight || this.canvas.height;
    this.canvas.width = w * dpr;
    this.canvas.height = h * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.w = w; this.h = h;
  }
  push(v) {
    const t = performance.now();
    this.points.push({ t, v });
    // drop points outside window
    const cutoff = t - this.windowMs;
    while (this.points.length && this.points[0].t < cutoff) this.points.shift();
    // auto-expand range a bit
    if (v < this.min) this.min = v - Math.abs(v) * 0.1;
    if (v > this.max) this.max = v + Math.abs(v) * 0.1;
  }
  reset(min, max) {
    this.points = [];
    this.min = min;
    this.max = max;
  }
  draw() {
    const { ctx, w, h } = this;
    ctx.clearRect(0, 0, w, h);
    // background grid
    ctx.strokeStyle = "rgba(80,130,170,0.12)";
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const y = (h / 4) * i;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    // axis labels
    ctx.fillStyle = "#6b8599";
    ctx.font = "10px JetBrains Mono, Consolas, monospace";
    ctx.fillText(this.label, 6, 12);
    ctx.fillText(this.max.toFixed(1), 6, 22);
    ctx.fillText(this.min.toFixed(1), 6, h - 4);

    if (this.points.length < 2) return;
    const tMin = this.points[0].t;
    const tMax = performance.now();
    const dt = Math.max(1, tMax - tMin);
    const range = Math.max(1e-6, this.max - this.min);

    // fill area under curve
    ctx.beginPath();
    this.points.forEach((p, i) => {
      const x = ((p.t - tMin) / dt) * w;
      const y = h - ((p.v - this.min) / range) * (h - 18) - 4;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, this.color + "55");
    grad.addColorStop(1, this.color + "00");
    ctx.fillStyle = grad;
    ctx.fill();

    // curve line
    ctx.beginPath();
    this.points.forEach((p, i) => {
      const x = ((p.t - tMin) / dt) * w;
      const y = h - ((p.v - this.min) / range) * (h - 18) - 4;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = this.color;
    ctx.lineWidth = 1.5;
    ctx.shadowColor = this.color;
    ctx.shadowBlur = 4;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // last value marker
    const last = this.points[this.points.length - 1];
    const lx = ((last.t - tMin) / dt) * w;
    const ly = h - ((last.v - this.min) / range) * (h - 18) - 4;
    ctx.fillStyle = this.color;
    ctx.beginPath(); ctx.arc(lx, ly, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#e5f0f8";
    ctx.font = "bold 11px JetBrains Mono, Consolas, monospace";
    ctx.fillText(last.v.toFixed(2), Math.min(w - 40, lx + 6), Math.max(14, ly - 4));
  }
}
