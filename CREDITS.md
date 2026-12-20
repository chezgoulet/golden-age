# Credits and third-party assets

Golden Age's code, design, procedural geometry, textures, UI and audio are MIT
licensed (see `LICENSE`). The gauntlet visual upgrade adds a small, curated
selection of **Quaternius CC0 1.0** assets, copied into
`public/assets/quaternius/` with their licence texts in
`public/assets/quaternius/licenses/`.

## Quaternius — CC0 1.0 Universal (public domain dedication)

Source: [quaternius.com](https://quaternius.com) · [poly.pizza/@Quaternius](https://poly.pizza/u/Quaternius) ·
[itch.io](https://quaternius.itch.io). Assets collected from the House library
staged at `/home/c/assets/quaternius`; every copied file was checked against
its pack `License*.txt` / the library manifest (`CC0-1.0`). No licence-restricted Quaternius kits and no `poly-pizza-ccby` models are
included.

### Characters — Modular Character Outfits: Fantasy (Standard, CC0 1.0)

`public/assets/quaternius/characters/outfits/{Male_Peasant,Female_Peasant,Male_Ranger,Female_Ranger}.glb`

- Four 65-bone rigged outfits. The original 5/10 skinned clothing parts of each
  Quaternius outfit were joined into a single skinned mesh with **Blender 5.2.6 LTS**
  (`blender --background --python`, glTF import -> Object Join -> GLB export),
  preserving the 65-joint skin and the original CC0 textures (resized 1024 px
  JPEG, embedded in the GLB).
- The outfits are clothing shells and do not include heads or (for
  `Male_Peasant`) forearms/hands, so the matching **Quaternius Universal Base
  Characters (Standard, CC0 1.0)** head/neck, eyes, eyebrows and hand geometry
  (`public/assets/quaternius/characters/outfits`, plus hair meshes
  `Hair_SimpleParted`, `Hair_Long`, `Hair_Buzzed`) were fitted to the same
  65-bone rig and joined into each outfit mesh in Blender. Skin, eye and hair
  textures were resized to 512/1024 px JPEG to keep the download compact.
- Licence: `public/assets/quaternius/licenses/ModularCharacterOutfits_License_Standard.txt`
  and `public/assets/quaternius/licenses/UniversalBaseCharacters_License_Standard.txt`.

### Characters — Universal Base Characters (Standard, CC0 1.0)

Source files: `Universal Base Characters[Standard]/Base Characters/Godot - UE/`
(`Superhero_Male_FullBody.gltf`, `Superhero_Female_FullBody.gltf`) and
`Hairstyles/Rigged to Head Bone/glTF (Godot -Unreal)/` (`Hair_SimpleParted`,
`Hair_Long`, `Hair_Buzzed`) from the Quaternius Universal Base Characters pack
in the staged CC0 library. Only the head/neck, eyes, eyebrows, hair and (male
peasant) forearms/hands were retained and re-fitted to the outfit rigs; the
full-body torso/leg geometry was removed to avoid clipping under the clothes.

### Animation — Universal Animation Library 1 & 2 (CC0 1.0)

`public/assets/quaternius/characters/anims/ual1.glb`, `ual2.glb`

- 85 in-place skeletal clips retargeted by bone name onto the 65-bone outfit
  rig at runtime: locomotion (idle, walk, jog, sprint, crouch), talk, sword
  draw/attack/combo/block/hit/death, pistol aim/idle/fire/reload, roll, punch/kick,
  dance, cheer, pick-up, farm/chop/fix/carry/lantern/push work loops, folding arms
  and rail leaning.
- Licence: `licenses/UniversalAnimationLibrary_License.txt`,
  `licenses/UniversalAnimationLibrary2_License.txt`.

### Poly Pizza individual models by Quaternius (CC0 1.0)

Each file is an individual `CC0-1.0` model from the staged Poly Pizza mirror
(`manifest.csv` licence column checked). Filenames keep the Poly Pizza slug.

- **Flora** (`public/assets/quaternius/nature/`): four palm variants
  (`Palm-Tree-A6cKJYFsIb`, `Palm-Tree-DsrrAYmucG`, `Palm-Tree-nr1B5DbICA`,
  `Palm-Tree-P0tgwyXBgr`), `Fern-jqcanvH7D6`, `Bush-92EytlU1El`,
  `Flower-Bushes-1X06RgvSr6`, `Grass-AkGoA1SaHA`, `Grass-Small-9TA7f3dgU8`,
  `Rock-Large-54jZKTAt5p`, `Rock-Large-d2VWOdthtR`, `Rock-Moss-Oar39tFugM`,
  `Tree-Stump-with-Moss-nFvEbUX6LE`, `Tree-Blob-j0byyoIGOv`, `Bamboo-xBPj13w3JQ`.
- **Broadleaf trees** (`public/assets/quaternius/nature/trees/`):
  `CommonTree_1`, `CommonTree_2`, `CommonTree_3` from Quaternius' **Stylized
  Nature MegaKit (Standard, CC0 1.0)** in its provided glTF form, with the
  3.8-4.2 MB bark PNGs resized to 1024/512 px JPEG and the alpha-masked leaf map
  kept PNG. Licence:
  `public/assets/quaternius/licenses/StylizedNatureMegaKit_License_Standard.txt`.
- **Fauna** (`public/assets/quaternius/animals/`): `Crab-Enemy-Gs3yfsV5lB`,
  `Dolphin-3LzFgI3GLO`, `Shark-AyHTK3zUSG`, `Manta-ray-yzD8b7ZHZm`,
  `Whale-JGFwp6xWgk`, `Dog-2kUk0QqpCg`, `Cat-2f54vbV0In`, `Horse-D3hAeqeDBE`,
  `Chicken-ineV9pU5VL`, `Pig-TNvG3QUFlp`, `Sheep-C39AUXUUes`,
  `Bird-gYYC0gYMnw`, `Pigeon-9NGlBTpDEr`, `Cow-26zM1outCr`.
- **Props** (`public/assets/quaternius/props/`): `Barrel-Eko3cjAMW9`,
  `Crate-3OEFd1AWfa`, `Cannon-J15vlPVvKK`, `Anchor-ejWQny9Gcz`,
  `Market-Stalls-4ZAhRv2tLG`, `Hut-I0IzdnH2iN`, `Well-QlqncKYxXb`,
  `Cart-l7bDe7ak6j`, `Boat-5UEl54KsuC`, `Chest-with-Gold-haqf9qoiOG`,
  `Banner-Wall-dQjx8fBjIl`.

### How the assets are used

- `src/render/assets.js` loads the GLB/glTF files once into Babylon asset
  containers, normalises scale/grounding, converts static instances to regular
  shared-geometry meshes, retargets UAL clips per character skeleton, and
  exposes stats for QA (`__GAME__.assetInfo()`). Outfits are the Blender-joined
  single-mesh GLBs described above; `loadModel` handles both `.glb` and `.gltf`
  catalog entries (the common trees use `.gltf` + shared textures).
- `src/render/character.js` layers original procedural period garments, hats,
  gowns, belts, scabbards and weapons over the Quaternius bodies and drives the
  animation state machine.
- `src/render/port.js` merges static town/vegetation/prop geometry by material
  for performance; dynamic characters, fauna and banners opt out.
- `src/render/fauna.js` adds procedural goats, iguanas and gulls alongside the
  Quaternius animals for land, shore, harbour and open-sea life.
- `src/render/ship.js` and `src/render/weapons.js` remain original procedural
  geometry (no third-party ship/weapon models); ships carry rigged Quaternius
  crew and Quaternius deck props.

## Dependencies

- [Babylon.js](https://www.babylonjs.com/) `@babylonjs/core` and
  `@babylonjs/loaders` (Apache-2.0) — rendering and glTF loading.
- Vite, Vitest and Playwright Core (MIT / Apache-2.0) — build and QA tooling.

## Design lineage

Inspired by *Sid Meier's Pirates!* (MicroProse 1987; Firaxis 2004). The
Assassin's Creed IV: Black Flag benchmark is a look-and-feel target only; no
Ubisoft assets, names, story, music or UI are used. All additions are original
or CC0.
