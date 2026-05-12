// Alarm engine: compares readings against tank thresholds, emits events.

export class AlarmManager {
  constructor() {
    this.active = new Map(); // key -> { level: 'lvl-warn'|'lvl-high', msg, ts }
    this.history = [];
  }
  evaluate(tank, reading) {
    if (!tank || !reading) return [];
    const newAlarms = [];
    const keyBase = tank.id + ":";
    const a = tank.alarms;

    const checks = [
      { key: "HIHI", cond: reading.level >= a.hiHi, level: "lvl-high",
        msg: `${tank.id} LEVEL HI-HI ${reading.level.toFixed(1)}% ≥ ${a.hiHi}%` },
      { key: "HI",   cond: reading.level >= a.hi && reading.level < a.hiHi, level: "lvl-warn",
        msg: `${tank.id} LEVEL HIGH ${reading.level.toFixed(1)}% ≥ ${a.hi}%` },
      { key: "LO",   cond: reading.level <= a.lo && reading.level > a.loLo, level: "lvl-warn",
        msg: `${tank.id} LEVEL LOW ${reading.level.toFixed(1)}% ≤ ${a.lo}%` },
      { key: "LOLO", cond: reading.level <= a.loLo, level: "lvl-high",
        msg: `${tank.id} LEVEL LO-LO ${reading.level.toFixed(1)}% ≤ ${a.loLo}%` },
      { key: "TEMPHI", cond: reading.temperature >= 60, level: "lvl-high",
        msg: `${tank.id} TEMP HIGH ${reading.temperature.toFixed(1)}°C` },
      { key: "PRESHI", cond: reading.pressure >= 120, level: "lvl-warn",
        msg: `${tank.id} PRESSURE HIGH ${reading.pressure.toFixed(1)} kPa` }
    ];

    for (const c of checks) {
      const k = keyBase + c.key;
      if (c.cond) {
        if (!this.active.has(k)) {
          const rec = { id: k, level: c.level, msg: c.msg, ts: Date.now(), tankId: tank.id };
          this.active.set(k, rec);
          this.history.unshift(rec);
          newAlarms.push(rec);
        }
      } else {
        this.active.delete(k);
      }
    }
    return newAlarms;
  }
  activeForTank(tankId) {
    return [...this.active.values()].filter(x => x.tankId === tankId);
  }
  getAll() { return [...this.active.values()].sort((a,b)=>b.ts-a.ts); }
}
