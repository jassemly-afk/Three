# Digital Twin — Floating-Roof Tank Farm

Interactive 3D simulation of an industrial gasoline/diesel tank farm with a floating-roof that moves with the liquid level in real time, an integrated SCADA dashboard, and live-data integration from multiple sources.

Built with **Three.js** (via CDN + ES module importmap), no build step required.

## Run locally

Open `index.html` over any static HTTP server (modules require `http://`, not `file://`):

```bash
python3 -m http.server 8765
# then browse to http://localhost:8765/
```

## Features

- **Realistic floating-roof physics** — spring-damper buoyancy model; roof tracks liquid surface with natural settling.
- **Industrial scene** — 4 tanks with stairs, catwalks, pipework, pumps, valves, relief stacks, concrete bund, labels, night lamps.
- **Weather system** — Clear / Cloudy / Storm with wind sway, fog, rain particle system, sky shader gradient.
- **SCADA HUD** — live digital readouts (level, volume, temp, pressure, flow, density), three trend charts, alarm list, data log.
- **Alarms** — per-tank HI/HI-HI/LO/LO-LO plus temp/pressure thresholds.
- **Live data sources**
  - `Mock` — synthetic IoT stream
  - `REST` — polled JSON endpoint (URL supports `{id}` placeholder)
  - `WebSocket` — push stream (accepts single reading or array)
  - `CSV` — upload & replay at configurable speed
  - `Manual` — slider-driven override
- **View presets** — Overview, Top, Inspect, Cutaway (clipping plane section of the selected tank).
- **Pick-to-select** — click any tank in the 3D scene to make it the focus.
- **CSV export** — download the running data log.

## File layout

```
index.html
css/main.css
js/
  main.js                 # wires everything
  tanks-config.js         # tank farm definition (ids, dims, products, alarms)
  physics.js              # FloatingRoofPhysics (spring-damper)
  data-sources.js         # DataBus + MockSource + ManualSource + RestSource + WsSource + CsvSource
  scene/
    scene-manager.js      # renderer, camera, controls, view presets, picking
    tank.js               # TankModel (shell, roof, liquid, stairs, pipework, label)
    environment.js        # sky, lighting, weather, fog, rain
    materials.js          # shared PBR materials
  ui/
    charts.js             # TrendChart
    alarms.js             # AlarmManager
    data-log.js           # DataLogger + CSV export
```

## Expected data format

REST / WebSocket messages:

```json
{ "tankId": "T-001", "level": 62.3, "temperature": 28.1, "pressure": 101.4, "flow": 22.5 }
```

CSV columns (header required):

```
timestamp,level,pressure,temperature,flow[,tankId]
```

`level` is in percent (0 – 100). If the payload doesn't include `tankId`, the currently selected tank is assumed.
