// Tank farm configuration
// Each tank has physical + placement data. Positions are on the XZ-plane.
export const TANKS = [
  {
    id: "T-001",
    name: "Gasoline Storage A",
    product: "Gasoline 95",
    radius: 8,
    height: 14,
    position: [0, 0, 0],
    capacity_m3: 2814,       // pi * r^2 * h
    density: 745,             // kg/m3 (typical gasoline)
    roofMass: 35000,          // kg, floating roof
    alarms: { hiHi: 95, hi: 88, lo: 15, loLo: 8 },
    color: 0xb8c0c8
  },
  {
    id: "T-002",
    name: "Gasoline Storage B",
    product: "Gasoline 91",
    radius: 7.5,
    height: 13,
    position: [25, 0, 6],
    capacity_m3: 2297,
    density: 740,
    roofMass: 30000,
    alarms: { hiHi: 96, hi: 90, lo: 12, loLo: 6 },
    color: 0xc3b9a3
  },
  {
    id: "T-003",
    name: "Diesel Storage",
    product: "Diesel",
    radius: 9,
    height: 15,
    position: [-28, 0, -4],
    capacity_m3: 3817,
    density: 832,
    roofMass: 42000,
    alarms: { hiHi: 94, hi: 87, lo: 18, loLo: 10 },
    color: 0xa8a9ac
  },
  {
    id: "T-004",
    name: "Jet Fuel A1",
    product: "Jet A1",
    radius: 7,
    height: 12,
    position: [22, 0, -22],
    capacity_m3: 1847,
    density: 810,
    roofMass: 28000,
    alarms: { hiHi: 93, hi: 85, lo: 20, loLo: 12 },
    color: 0xb7c4cc
  }
];
