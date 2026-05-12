// Ring buffer of readings + CSV export.

export class DataLogger {
  constructor(capacity = 2000) {
    this.capacity = capacity;
    this.rows = []; // {ts, tankId, level, pressure, temperature, flow}
  }
  push(r) {
    this.rows.push({
      ts: r.ts ?? Date.now(),
      tankId: r.tankId,
      level: r.level,
      pressure: r.pressure,
      temperature: r.temperature,
      flow: r.flow ?? 0
    });
    if (this.rows.length > this.capacity) this.rows.splice(0, this.rows.length - this.capacity);
  }
  clear() { this.rows = []; }
  last(n = 10, tankId = null) {
    const src = tankId ? this.rows.filter(r => r.tankId === tankId) : this.rows;
    return src.slice(-n);
  }
  toCsv() {
    const header = "timestamp,tankId,level,pressure,temperature,flow";
    const body = this.rows.map(r =>
      [new Date(r.ts).toISOString(), r.tankId, r.level, r.pressure, r.temperature, r.flow].join(",")
    );
    return [header, ...body].join("\n");
  }
  download(filename = "tank-log.csv") {
    const blob = new Blob([this.toCsv()], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
  }
}
