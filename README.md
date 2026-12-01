# sunflower

Stand in a sunflower field in Prykarpattia, Ivano-Frankivsk Oblast, western Ukraine, on a late-July morning. Natural landscape only: no buildings.

```
npm install
npm run dev
```

Open the printed local URL, click to enter, and turn the sound on.

- Mouse to look, `W A S D` to walk, `Shift` to hurry, `Esc` to pause.
- `?q=0.6` lowers the detail for slower machines (`?q=1.3` raises it).

## What is modelled

| | |
|---|---|
| Place | 48.9° N, 24.7° E, the plain between the Dniester and the Carpathian foothills, about 130 km south-south-east of Lviv |
| Time | 20 July, 08:30 Kyiv time. The sun position is computed for that place and moment: almost due east, 26° above the horizon |
| Crop | Oilseed sunflower in 70 cm rows at about 50 000 plants per hectare, 1.6 to 1.9 m tall, in full bloom |
| Heads | All face east. Sunflowers stop tracking the sun once they flower and stay turned to the east |
| Land | Gently rolling fields, a farm track, a shelterbelt, woods, a stream valley to the north, forested foothills and the blue line of the Carpathians to the south-west |
| Sound | Synthesised in the browser: wind in the leaves, grasshoppers, bees, a skylark, a quail |

Everything is procedural (geometry, textures, sky, sound); there are no downloaded assets.

Late July as the bloom date is an estimate: field reports put flowering in central and southern Ukraine in mid-July, and the cooler west runs somewhat later. Skylark and quail are both recorded as common breeding birds in western Ukraine; their calls here are synthesised approximations.

Sunflowers are grown in Ivano-Frankivsk Oblast (roughly 15 to 19 thousand hectares in recent years), though far less than in the central, southern and eastern steppe that people usually picture.

## Layout

- `src/world.js` site constants, terrain height, sun position
- `src/plants.js` sunflower geometry at three levels of detail and the streaming field
- `src/atlas.js` painted texture atlas
- `src/vegetation.js` wind and foliage shading
- `src/terrain.js` ground and the surrounding patchwork of fields
- `src/sky.js` sky and mountains, `src/trees.js`, `src/verge.js`
- `src/audio.js` soundscape
