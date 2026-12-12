// Every prop is a Blender export from tools/race/desert.py. Distances, scales
// and seeded variation keep the scenery identical across runs and players.
export function canyon(z, R, place) {
  const enters = z === 800 || z === 3120;
  const exits = z === 896 || z === 3232;
  if (enters || exits) place("rockgate", 0, 0, 0, 1, 1, 1, exits ? Math.PI : 0);
  if ((z >= 800 && z < 896) || (z >= 3120 && z < 3232)) return;

  const farm = (z >= 1200 && z < 2680) || z >= 3600;
  const cliffs = z >= 2680 && z < 3600;
  const landmark = [48, 1280, 2720].some((site) => Math.abs(site - z) < 32);
  const yaw = () => R() * 2 * Math.PI;
  for (const side of [-1, 1]) {
    const n = z / 4 + (side < 0 ? 0 : 7);
    // A distant skyline in all districts. Keep a clear gap behind the rotors.
    if (n % 13 === 0) {
      const width = 1.24 + R() * 0.64;
      place("mesa", side * ((farm ? 132 : 84) + R() * 17), -1, 0, width, 0.65 + R() * 0.94, width, yaw());
    }
    if (farm && n % 17 === 0) {
      const size = 0.82 + R() * 0.59;
      place("wind", side * (44 + R() * 26), -0.21, 0, size, size, size, -0.43 * side);
    }
    if (landmark) continue;
    if (farm) {
      // Point the low edge of each panel toward the track. The rear row
      // rises above the front bank through the centre of the solar field.
      if (n % 3 === 0 && (side < 0 || (z > 1632 && z < 2340))) {
        const facing = side < 0 ? Math.PI : 0;
        place("solar", side * 18, -0.21, 0, 1, 1, 1, facing);
        if (z < 2680) place("solar", side * 25, 0.64, 0, 1.36, 1.62, 1, facing);
      }
    } else {
      if (n % 12 === 0) {
        const width = 0.58 + R() * 0.49;
        place(
          "mesa",
          side * (20 + width * 30),
          -0.56,
          0,
          width,
          (cliffs ? 0.75 : 0.42) + R() * 0.58,
          width,
          yaw(),
        );
      }
      if (n % (cliffs ? 5 : 8) === 0) {
        const size = 0.62 + R() * 0.68;
        place(
          "hoodoo",
          side * (15 + 12 * size + R() * (cliffs ? 4 : 18)),
          -0.28,
          0,
          size,
          (cliffs ? 0.91 : 0.42) + R() * 0.72,
          size,
          yaw(),
        );
      }
    }
    if (n % 9 === 0) {
      const size = 0.61 + R() * 0.48;
      place("saguaro", side * 10.88, -0.16, 0, size, size, size, yaw());
    } else if (n % 3 === 1) {
      const size = 0.57 + R() * 0.91;
      place("scree", side * (12.7 + R() * 2.4), -0.15, 0, size, size, size, (R() - 0.5) * 0.75);
    }
  }
}
