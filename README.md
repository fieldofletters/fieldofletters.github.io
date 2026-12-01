# sunflower

A slow tractor drive through a sunflower field in Prykarpattia, Ivano-Frankivsk Oblast, western Ukraine, on a late-July morning. The place is real: the ground, the woods, the stream and the skyline come from open survey data. Natural landscape only: no buildings.

```
npm install
npm run dev
```

Open the printed local URL, click to enter, and turn the sound on.

- Mouse to look, `W A S D` to drive, `Space` to brake, `C` for the cab, `Esc` to pause.
- `E` switches the engine off. Stopped and silent, the recordings are no longer masked, the animals let you nearer (the hare crosses the track, the storks work along the bank toward you), and any voice you turn toward and hold on for a few seconds is written in the field notebook. `E` again starts it.
- `N` opens the notebook: one page per species, heard or seen, with its Ukrainian name. It is kept between visits.
- Tree trunks are solid, and nothing flies or walks through the tractor.
- Each wheel leaves its tread behind it, deeper in soil than on the dry track, fading after a couple of hundred metres.
- `?q=0.6` lowers the detail for slower machines (`?q=1.3` raises it).

## What is modelled

| | |
|---|---|
| Place | 48.6262° N, 24.9768° E, 371 m above sea level: a farm track through ploughland beside Lisna Slobidka, about 12 km north-north-west of Kolomyia, on the plain between the Dniester and the Carpathians |
| Time | 20 July, 08:30 Kyiv time. The sun position is computed for that place and moment: almost due east, 26° above the horizon |
| Crop | Oilseed sunflower in 70 cm rows at about 50 000 plants per hectare, 1.6 to 1.9 m tall, in full bloom |
| Heads | All face east. Sunflowers stop tracking the sun once they flower and stay turned to the east |
| Land | The real ground, from an open elevation model of about 30 m: fields falling gently south, the wood to the north-east, the Dobrovidka stream along its edge, and the Carpathians as a low blue line from the south round to the west (Hoverla, 63 km away, stands 1.2° above the horizon) |
| Sound | Field recordings of the animals themselves, each sounding from its place in the landscape (the skylark from where the bird hangs, the cuckoo from the wood, frogs from the stream) and changing with the hour. There is no music: only what is in the field. The engine is a recording of a real four-cylinder diesel tractor (a John Deere 5820; no openly licensed MTZ-80 recording was found). Wind, bees, the owl, its tyres on each kind of ground (track, grass, soil, the wood's floor, the stream) and the crop going down under it are synthesised in the browser |

Geometry, textures and sky are procedural. The land itself is baked from open data by `node scripts/bake-site.mjs` into `src/data/` (change `SITE` in that script to move the whole thing somewhere else):

| | | |
|---|---|---|
| Ground heights | [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) on AWS Open Data (Mapzen/Tilezen), a mosaic of open elevation sets such as NASA SRTM; see its [attribution list](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) | Smoothed to remove whole-metre steps; 12 m taken off under woodland, because the radar measured the canopy |
| Woods and grassland | [ESA WorldCover](https://esa-worldcover.org) 10 m 2021 v200, © ESA WorldCover project, CC BY 4.0 | Villages are drawn as grass |
| Stream | © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, ODbL | Its channel is cut into the ground by hand: the survey is too coarse to see it |
| Skyline | The same elevation data out to 130 km, with the curve of the earth taken off | |

What is real and what is not: the heights, the tree cover, the stream's course and the horizon are measured. The satellite map says this land is cropland, and the track is on the map (the real one wanders up to 9 m from our straight line). Which crop grows here in a given year, the size of our field, the patchwork of neighbouring crops and every individual tree are invented.

Late July as the bloom date is an estimate: field reports put flowering in central and southern Ukraine in mid-July, and the cooler west runs somewhat later. Skylark and quail are both recorded as common breeding birds in western Ukraine. Not every voice here keeps to the calendar: by 20 July the cuckoo and the nightingale have usually fallen silent, the field cricket is at the end of its season, and frogs chorus far less than in May. They are kept for the place rather than the date.

The recordings (`public/sounds`, credited in [`public/sounds/CREDITS.md`](public/sounds/CREDITS.md)) are openly licensed: CC BY-SA, CC BY or public domain. Only the thrush nightingale was recorded in Ukraine (Black Sea Biosphere Reserve); a search of Wikimedia Commons found no openly licensed Ukrainian recording of the others, so they are the same species recorded elsewhere in Europe. `node scripts/prepare-sounds.mjs` rebuilds the clips from the sources listed in `scripts/sounds.sources.json`.

Sunflowers are grown in Ivano-Frankivsk Oblast (roughly 15 to 19 thousand hectares in recent years), though far less than in the central, southern and eastern steppe that people usually picture.

## Layout

- `src/world.js` the site: baked heights, land cover and stream, sun position
- `scripts/bake-site.mjs` fetches the open data and writes `src/data/`
- `src/plants.js` sunflower geometry at three levels of detail and the streaming field
- `src/atlas.js` painted texture atlas
- `src/vegetation.js` wind and foliage shading
- `src/terrain.js` ground and the surrounding patchwork of fields
- `src/sky.js` sky and mountains, `src/trees.js`, `src/verge.js`
- `src/audio.js` synthesised soundscape, `src/fieldsound.js` field recordings placed in the world
- `src/notebook.js` the field notebook, `src/obstacles.js` what is solid, `src/tracks.js` tyre marks, `src/enginesound.js` the recorded engine
