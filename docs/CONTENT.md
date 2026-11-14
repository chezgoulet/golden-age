# Content Inventory

Counts are generated from the shipped JSON. Regenerate derived data with `node tools/generate-content.mjs`; verify minimums with `npm test`.

## Eras (6)

| Era | Start | Politics | Starting ship | Gold |
|---|---|---|---|---|
| 1600 — The Age of Discovery | 1600 | Spain at her zenith. English privateers and Dutch sea-beggars are the only check on her. | Sloop | 500 |
| 1615 — The First Colonies | 1615 | English and Dutch privateers prey on Spanish shipping with quiet official blessing. | Sloop | 600 |
| 1630 — The Sugar Boom | 1630 | Four crowns, four fleets, and no peace worth the parchment. | Schooner | 700 |
| 1645 — The Buccaneer Wars | 1645 | The buccaneers are a third power now, and every governor bargains with them. | Brigantine | 800 |
| 1660 — The Age of the Privateer | 1660 | England's star rising. Spain fights to hold the treasure road; France looks on. | Brig | 900 |
| 1680 — The Golden Age of Piracy | 1680 | A four-cornered knife fight for the wealth of the Indies. | Brigantine | 1000 |

## Ports (40 named + 6 villages + 4 missions + 5 havens)

### England (9)

| Port | Type | Wealth | Defense | Style | Specialty |
|---|---|---|---|---|---|
| Antigua | port | 3 | 3 | english | sugar |
| Barbados | port | 4 | 3 | english | rum |
| Eleuthera | port | 2 | 1 | english | salt |
| Grand Bahama | port | 2 | 1 | english | lumber |
| Montserrat | port | 2 | 2 | english | tobacco |
| Nassau | port/haven | 3 | 2 | english | spices |
| Nevis | port | 3 | 2 | english | sugar |
| Port Royale | port | 4 | 4 | english | silver |
| St. Kitts | port | 3 | 2 | english | tobacco |

### France (6)

| Port | Type | Wealth | Defense | Style | Specialty |
|---|---|---|---|---|---|
| Florida Keys | port | 1 | 1 | french | fish |
| Guadeloupe | port | 3 | 2 | french | sugar |
| Martinique | port | 4 | 3 | french | coffee |
| Petit-Goave | port | 2 | 1 | french | cocoa |
| Port-de-Paix | port | 2 | 2 | french | tobacco |
| Tortuga | port/haven | 3 | 2 | french | rum |

### Spain (26)

| Port | Type | Wealth | Defense | Style | Specialty |
|---|---|---|---|---|---|
| Campeche | port | 3 | 3 | spanish | logwood |
| Caracas | port | 2 | 2 | spanish | cocoa |
| Cartagena | port | 4 | 4 | spanish | silver |
| Coro | port | 2 | 2 | spanish | goats |
| Cumana | port | 2 | 2 | spanish | salt |
| Gibraltar | port | 2 | 1 | spanish | cocoa |
| Havana | port | 4 | 4 | spanish | silver |
| Maracaibo | port | 3 | 3 | spanish | hides |
| Margarita | port | 2 | 2 | spanish | pearls |
| Nombre de Dios | port | 2 | 2 | spanish | gold |
| Puerto Bello | port | 3 | 3 | spanish | silver |
| Puerto Cabello | port | 3 | 2 | spanish | hides |
| Rio de la Hacha | port | 1 | 1 | spanish | pearls |
| San Juan | port | 4 | 4 | spanish | sugar |
| Santa Catalina | port | 2 | 2 | spanish | coconuts |
| Santa Marta | port | 3 | 2 | spanish | bananas |
| Santiago | port | 3 | 3 | spanish | copper |
| Santo Domingo | port | 4 | 3 | spanish | sugar |
| St. Augustine | port | 2 | 3 | spanish | oranges |
| Trinidad | port | 2 | 2 | spanish | sugar |
| Vera Cruz | port | 4 | 4 | spanish | silver |
| Villa Hermosa | port | 2 | 2 | spanish | cacao |
| Mission San Luis | mission | 1 | 1 | mission | oranges |
| Mission Santa Cruz | mission | 1 | 1 | mission | maize |
| Mission San Miguel | mission | 1 | 1 | mission | cattle |
| Mission San Xavier | mission | 1 | 1 | mission | grain |

### Netherlands (3)

| Port | Type | Wealth | Defense | Style | Specialty |
|---|---|---|---|---|---|
| Curacao | port | 4 | 3 | dutch | salt |
| St. Eustatius | port | 2 | 1 | dutch | guns |
| St. Martin | port | 2 | 2 | dutch | salt |

### Native (6)

| Port | Type | Wealth | Defense | Style | Specialty |
|---|---|---|---|---|---|
| Yucatán Village | village | 1 | 1 | native | maize |
| Mosquito Coast Village | village | 1 | 1 | native | cacao |
| Darien Village | village | 1 | 1 | native | gold |
| Orinoco Village | village | 1 | 1 | native | fish |
| Sierra Maestra Village | village | 1 | 1 | native | coffee |
| Pearl Coast Village | village | 1 | 1 | native | pearls |

### Pirate (3)

| Port | Type | Wealth | Defense | Style | Specialty |
|---|---|---|---|---|---|
| Île-à-Vache | haven/haven | 2 | 1 | haven | rum |
| Roatán Haven | haven/haven | 2 | 1 | haven | guns |
| Nassau Haven | haven/haven | 2 | 1 | haven | spices |

## Ships (34 classes)

| Ship | Class | Guns | Crew | Cargo | Speed (kn) | Hull | Price |
|---|---|---|---|---|---|---|---|
| War Canoe | Canoe | 0 | 30 | 10 | 11 | 60 | 200 |
| Yawl | Yawl | 2 | 25 | 25 | 10 | 90 | 400 |
| Pinnace | Pinnace | 4 | 40 | 45 | 9 | 140 | 700 |
| Caravel | Caravel | 6 | 50 | 90 | 8.5 | 220 | 1400 |
| Carrack | Carrack | 12 | 70 | 160 | 6.5 | 380 | 2600 |
| Fluyt | Fluyt | 8 | 45 | 240 | 7.5 | 320 | 2900 |
| East Indiaman | Indiaman | 20 | 100 | 320 | 6 | 700 | 9000 |
| Sloop | Sloop | 6 | 50 | 60 | 12 | 220 | 1800 |
| Cutter | Cutter | 4 | 30 | 35 | 11.5 | 150 | 1000 |
| Ketch | Ketch | 6 | 40 | 70 | 9.5 | 240 | 1600 |
| Lugger | Lugger | 4 | 35 | 45 | 10.5 | 180 | 1300 |
| Schooner | Schooner | 10 | 60 | 90 | 13 | 320 | 3200 |
| Brigantine | Brigantine | 12 | 80 | 110 | 11.5 | 420 | 4200 |
| Brig | Brig | 16 | 90 | 130 | 10.5 | 500 | 5200 |
| Snow | Snow | 18 | 100 | 150 | 9.5 | 600 | 6000 |
| Barque | Barque | 14 | 80 | 180 | 8.5 | 560 | 4800 |
| Merchantman | Merchantman | 12 | 70 | 250 | 7.5 | 520 | 5400 |
| Galleon | Galleon | 22 | 120 | 260 | 7 | 820 | 8000 |
| War Galleon | Galleon | 30 | 150 | 240 | 6.8 | 1100 | 11000 |
| Treasure Galleon | Galleon | 26 | 140 | 340 | 6.5 | 1000 | 14000 |
| Xebec | Xebec | 18 | 100 | 100 | 12.5 | 420 | 5000 |
| Felucca | Felucca | 6 | 50 | 40 | 11 | 170 | 1100 |
| Corvette | Corvette | 20 | 90 | 90 | 12 | 600 | 7500 |
| Frigate | Frigate | 28 | 140 | 160 | 11 | 950 | 12000 |
| Heavy Frigate | Frigate | 34 | 170 | 180 | 10 | 1200 | 16000 |
| Privateer | Privateer | 22 | 100 | 120 | 11.5 | 700 | 8500 |
| Ship of the Line | Line | 50 | 300 | 220 | 7 | 1900 | 26000 |
| First Rate | Line | 64 | 400 | 240 | 6 | 2500 | 40000 |
| Gunboat | Gunboat | 2 | 20 | 10 | 8 | 110 | 600 |
| Bomb Ketch | Bomb | 4 | 50 | 80 | 7.5 | 480 | 6500 |
| Bermuda Sloop | Sloop | 8 | 55 | 50 | 13.5 | 260 | 3000 |
| Hoy | Hoy | 4 | 30 | 80 | 7 | 200 | 800 |
| Raider Schooner | Schooner | 14 | 75 | 90 | 14 | 380 | 6000 |
| War Pinnace | Pinnace | 12 | 65 | 70 | 9 | 430 | 3800 |

## Governors' daughters (20)

| Name | Port | Personality | Likes |
|---|---|---|---|
| Isabella | Barbados | Witty | perfume |
| Marguerite | Martinique | Romantic | silk |
| Ysabel | Havana | Proud | jewels |
| Anne | Port Royale | Adventurous | pistols |
| Catalina | Cartagena | Devout | relics |
| Marie | Tortuga | Bold | rum |
| Elena | San Juan | Musical | lute |
| Charlotte | Antigua | Practical | spices |
| Beatriz | Santo Domingo | Haughty | pearls |
| Soledad | Vera Cruz | Melancholy | poetry |
| Luciana | Maracaibo | Fiery | chocolate |
| Colette | Petit-Goave | Shy | flowers |
| Amara | Curacao | Clever | maps |
| Inés | Campeche | Pious | rosaries |
| Grace | Nassau | Roguish | daggers |
| Rosalind | Nevis | Bookish | books |
| Theresa | St. Augustine | Stern | lace |
| Jolie | Guadeloupe | Playful | sweets |
| Constance | St. Kitts | Loyal | tea |
| Bianca | Puerto Cabello | Artistic | paintings |

## Nemeses (4)

| Name | Flagship | Behaviour | Family held | Fame |
|---|---|---|---|---|
| Marquis de Montalban | Heavy Frigate (Le Courroux) | hunter | father | 18 |
| Baron Raymondo | War Galleon (El Barón Dorado) | raider | mother | 14 |
| Colonel Mendoza | Ship of the Line (La Espada de Dios) | patrol | sister | 20 |
| Black Bart | Frigate (Royal Fortune) | hunter | brother | 16 |

## Legendary pirates (8)

| Name | Ship | Home port | Recruit cost |
|---|---|---|---|
| Blackbeard | Ship of the Line | Nassau | 12000 |
| Henry Morgan | Frigate | Port Royale | 15000 |
| Roche Brasiliano | Brigantine | Tortuga | 6000 |
| Captain Kidd | Frigate | Eleuthera | 8000 |
| Anne Bonny | Schooner | Nassau | 7000 |
| Mary Read | Privateer | Île-à-Vache | 6500 |
| Bartholomew Roberts | Heavy Frigate | St. Eustatius | 11000 |
| Calico Jack | Raider Schooner | Nassau | 5000 |

## Family (4)

- **your father, Don Álvaro** — A merchant prince who taught you the stars and the price of silver. (held by Marquis de Montalban)
- **your mother, Doña Elvira** — She kept the ledgers, the household, and the family's courage. (held by Baron Raymondo)
- **your sister, Lucia** — Sixteen when they took her, and still leaving you riddles in her letters. (held by Colonel Mendoza)
- **your brother, Diego** — Your rival, your shadow, and the only one who ever beat you at cards. (held by Black Bart)

## Items (28)

| Item | Type | Price | Description |
|---|---|---|---|
| Balanced Sword | weapon | 900 | A Toledo blade with perfect balance. +15% parry window in duels. |
| Fine Rapier | weapon | 1400 | Light, quick and elegant. +10% attack speed. |
| Sailor's Cutlass | weapon | 300 | Heavy, reliable, and cheap. +10% damage. |
| Brace of Pistols | weapon | 700 | Two shots before the blades cross. Unlocks a pistol attack each duel. |
| Fine Clothes | social | 600 | Silk and lace enough to pass for a gentleman. +2 charm. |
| False Moustache | disguise | 150 | A false moustache disguise — absurd, but it works. Lowers suspicion in hostile ports. |
| Monk's Habit | disguise | 400 | A cassock and a bowed head open most doors. |
| Violin | instrument | 500 | A sweet tune raises crew morale at sea. |
| Lute | instrument | 450 | Courtly and charming. Improves dance scores. |
| Ship's Drum | instrument | 250 | Beats the time for boarding and battle. +5% crew fight. |
| Spyglass | tool | 350 | See sails and shore details twice as far. |
| Brass Compass | tool | 300 | Never lose your heading. +5% navigation. |
| Chronometer | tool | 800 | Find longitude at sea. Reveals treasure map bearings. |
| Lockpicks | tool | 200 | Opens prison cells and strongboxes. |
| Surgeon's Kit | tool | 550 | Saws, needles and rum. Heals the crew faster. |
| Grappling Hook | tool | 180 | Board a ship or climb a wall. |
| Grenado | weapon | 120 | A clay bomb. Stuns a group in boarding actions. |
| Treasure Map | map | 0 | A scrap of vellum showing where something was buried. |
| Map Fragment | map | 0 | One third of the way to a lost city. |
| Lost City Artifact | treasure | 2500 | A jade mask from a city the priests will not name. |
| Copper Plating | upgrade | 2200 | Sheathing that resists worms and fouling. +15% speed. |
| Cotton Sails | upgrade | 1600 | Light canvas that catches every breath. +10% speed. |
| Bronze Cannons | upgrade | 2800 | Lighter and truer than iron. +15% reload speed. |
| Iron Scuppers | upgrade | 900 | Faster deck drainage. -20% flooding. |
| Triple Hammocks | upgrade | 700 | Cram more hands aboard. +20% crew capacity. |
| Fine Powder | upgrade | 1000 | Corned powder that burns clean. +10% damage. |
| Parrot | curio | 300 | It repeats what it hears, including your secrets. +1 charm. |
| Jade Mask | treasure | 3200 | The death mask of a Maya king. The priests want it back. |

## Trade goods (16)

| Good | Base | Spoils | Description |
|---|---|---|---|
| Food | 18 | yes | Salt beef, biscuit and dried peas. One ton feeds twenty men for a month. |
| Rum | 42 | no | The sailor's wage and the tavern's profit. |
| Sugar | 55 | no | The white gold of the Antilles. |
| Tobacco | 70 | no | Rolled in Havana, smoked in every port. |
| Cocoa | 85 | no | Bitter beans worth their weight in silver. |
| Coffee | 95 | no | A new fashion in the coffee houses of Europe. |
| Spices | 120 | no | Cloves, pepper and cinnamon from the far Indies. |
| Cloth | 110 | no | Bolts of good wool and cheap linen. |
| Lumber | 60 | no | Shipwright's timber, always in demand. |
| Salt | 35 | no | For preserving meat through a long voyage. |
| Hides | 75 | no | Cured cattle hides from the Main. |
| Pearls | 260 | no | Little moons from the Margarita beds. |
| Silver | 360 | no | Spanish bars stamped with the royal seal. |
| Cannons | 220 | no | Iron guns and powder for the ambitious. |
| Firearms | 180 | no | Matchlocks and flintlocks, no questions asked. |
| Jewels | 500 | no | Cut stones from the lost cities of the Main. |

## Skill trees (5 × 10)

### Swordfighting

The blade settles arguments that cannon cannot.

- **Footwork** (1 pt) — +10% stamina and faster recovery between exchanges.
- **Beat Attack** (1 pt) — +8% attack speed.
- **Riposte** (1 pt) — +15% parry window after a successful block.
- **Dirty Fighting** (2 pts) — Kicks and throws do +25% damage.
- **Master of the Blade** (2 pts) — +15% sword damage.
- **Pistolier** (2 pts) — Reload pistols mid-duel; +1 pistol shot.
- **Iron Nerve** (2 pts) — Enemy feints no longer stagger you.
- **Flourish** (2 pts) — Taunts drain enemy stamina 50% faster.
- **Blade Dancer** (3 pts) — +20% stamina, +10% attack speed.
- **Swordmaster** (4 pts) — Parries reflect 25% damage back at the attacker.

### Navigation

The sea rewards those who read her mood.

- **Dead Reckoning** (1 pt) — +5% sailing speed.
- **Points of Sail** (1 pt) — Sail closer to the wind with less penalty.
- **Weather Sense** (1 pt) — Storms arrive with warning; +15% storm resistance.
- **Rigging Drill** (2 pts) — Raise and furl sails twice as fast.
- **Chartwork** (2 pts) — Reveals nearby shoals and wreck sites on the map.
- **Helmsman's Ear** (2 pts) — +15% turn rate.
- **Trade Winds** (3 pts) — +10% speed when running with the wind.
- **Star Fix** (3 pts) — Never lose your bearings; treasure bearings revealed.
- **Master Navigator** (4 pts) — +20% speed and perfect wind efficiency.
- **Ghost of the Passage** (4 pts) — Ships hunting you lose your trail twice as fast.

### Wit & Charm

A tongue sharpened at court cuts deeper than steel.

- **Courtly Manners** (1 pt) — +1 charm in all social encounters.
- **Dance Steps** (1 pt) — +10% dance score.
- **Silver Tongue** (1 pt) — Better prices in every market.
- **Gift of the Gab** (2 pts) — Gifts please 25% more.
- **Read the Room** (2 pts) — See a suitor's true preference before speaking.
- **Bribery** (2 pts) — Bribes cost 30% less; guards look away.
- **Court Favourite** (3 pts) — +2 charm; governors grant better missions.
- **The Masquerade** (3 pts) — Disguises are never questioned in your nation's ports.
- **Consummate Courtier** (4 pts) — +50% romance progress from conversation.
- **King's Confidant** (4 pts) — Can marry any governor's daughter; +5 fame.

### Gunnery

The broadside is the final argument of kings and pirates.

- **Powder Monkey** (1 pt) — +10% reload speed.
- **Range Finding** (1 pt) — +10% cannon range.
- **Hot Shot** (1 pt) — Round shot has a 15% chance to start fires.
- **Chain Discipline** (2 pts) — Chain shot tears 25% more sail.
- **Grape Doctrine** (2 pts) — Grape shot kills 25% more crew.
- **Rolling Broadside** (2 pts) — Fire as you bear: broadsides stagger into a rolling barrage.
- **Master Gunner** (3 pts) — +15% damage, +10% accuracy.
- **Double-Shotted** (3 pts) — Point-blank broadsides do +40% damage.
- **Fire Ship** (4 pts) — Can rig a ship as a fire ship; +15% fire damage.
- **Lord of the Line** (4 pts) — +25% damage with ships of the line.

### Medicine

A healthy crew is a fighting crew.

- **Field Dressing** (1 pt) — Crew heal 25% faster.
- **Physic Garden** (1 pt) — +10% food efficiency.
- **Quarantine** (1 pt) — Disease outbreaks are half as likely.
- **Surgeon's Mate** (2 pts) — +10 crew morale.
- **Anatomy** (2 pts) — +15% boarding melee effectiveness.
- **Rum Ration** (2 pts) — Spoilage reduced by 50% while morale stays high.
- **Ship's Surgeon** (3 pts) — Crew casualties from grape shot reduced by 30%.
- **The Black Draught** (3 pts) — Once per battle, revive 20% of fallen crew.
- **Plague Doctor** (4 pts) — Immune to port epidemics; +20% heal rate.
- **Surgeon-General** (4 pts) — +25% crew fight, +25 morale; mutiny practically impossible.

## Treasure and lost cities

- 20 buried-treasure maps.
- 36 fragments in 12 chains.
- 4 lost cities:

| City | Culture | Danger | Reward |
|---|---|---|---|
| Xibalba, the Place of Fear | Maya | 3 | 9000 gold + jade_mask |
| Templo del Sol | Aztec | 4 | 12000 gold + lost_artifact |
| Ciudad de Oro | Maya | 4 | 15000 gold + jewels |
| Templo de la Luna | Inca | 5 | 18000 gold + lost_artifact |

## Quest templates

- `escort`
- `intercept`
- `rescue`
- `smuggle`
- `bounty`
- `treasure`
- `supply`
- `sack`

Offers are generated continuously from live simulation state (ships, wars, shortages, ports), producing 30+ side quests per campaign.
