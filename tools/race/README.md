# Race the Weekend art studio

The three circuits share one original Blender library. Each source model has its own editable `.blend` file and a Y-up `.glb` export. The site serves only the packed meshes and race previews. Start in the garage at `/race` and choose **Explore map** to inspect any section.

| Generator | Models |
| --- | --- |
| `velocity.py` | V01 body, aero, brakes, wheels, plate and livery |
| `road.py` | Tarmac, kerbs, barriers, markings, shores, bridge, tunnels, pickups, podium and contact shadow |
| `landmarks.py` | NVDAc twin fans, TSLAc induction arch and SNDKc data rails |
| `street.py` | Palm, yacht, timing gantry, chevron and streetlight |
| `skyline.py` | Five high-rises and two waterfront blocks |
| `port.py` | Container crane and freighter |
| `desert.py` | Rock formations, desert plants, solar array and wind turbine |

## Build from source

Run in the repository root with Blender 5.2, Node 24 and pnpm 12. Point the output at a fresh folder or back up any manual edits first. Each script replaces the files with matching names in that folder.

```powershell
pnpm.cmd install --frozen-lockfile
$studio = Join-Path $env:TEMP 'ticker-tribes-studio'
$blender = 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe'
foreach ($part in 'velocity', 'landmarks', 'port', 'skyline', 'street', 'desert', 'road') {
    & $blender -b --factory-startup --python-exit-code 1 -P "tools/race/$part.py" -- $studio
    if ($LASTEXITCODE -ne 0) { throw "Could not build $part" }
}
node.exe tools/race/pack.mjs $studio
pnpm.cmd --filter web test lib/race/studio.test.ts
```

For the supplied archive, open a scene from `models/` directly in Blender. To repack edits, point `$studio` at that extracted folder and run only the pack and test commands from the repository. For example, `node.exe tools/race/pack.mjs $studio city coast` rebuilds the waterfront and Palm Coast models.

## Editing

Use metres and keep each model's original origin, scale, transforms, material names and exposed UVs. Export the mesh objects as GLB with +Y up, normals, UVs and materials. Exclude preview cameras, lights and backgrounds. The race shader animates the GT wheels, bridge fans and turbine around authored pivots. Move the shader pivots too if those parts move. Materials named in `pack.mjs` select shader effects, including window illumination, wet pavement and sign textures. Emission strength is supplied in the game shader, so optional glTF emission strength warnings during packing are expected.

The source is modular. `districts.js` and `canyon.js` place and instance the models along the route. Straight road tiles are 8 m long and the vertex shader follows the course samples at 4 m intervals. Keep adjacent edge profiles aligned. The bends, gates and elevation use the original 52 hourly army scores from the December 4–6 Weekend War in `engine.js`. These scores measure in-game activity and do not represent stock prices. Scenery changes leave simulation, replay and server timing untouched.

## Runtime files

glTF Transform joins compatible geometry and welds vertices. Meshoptimizer builds the lighter GT and remaps indices. A TTM1 mesh has a 16-byte header, 16-byte vertices and 16- or 32-bit indices. Each collection uses a 16-byte name and 4-byte payload length before each mesh. `models.js` reads these files directly into WebGL 2. Only the selected circuit and its shared kits load at first. The classic canvas renderer remains available for browsers without WebGL 2.

Run the web tests after changing the exports. Check the garage, course switch, flyover, grid start and finish on all three circuits, including a narrow viewport. Capture new selector images and the garage cover when the visible design changes.
