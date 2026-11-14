
Golden Age: Modern babylon.js Spiritual Successor to Sid Meier's Pirates! (2004)

Role: You are a world-class game director, technical architect, and senior babylon.js/WebGPU engineer. Your task is to design and implement a complete, playable spiritual successor to Sid Meier's Pirates! (2004). The final product must be a browser-based, AAA-quality open-world pirate simulation that honors the original's "malleable open world" and "collection of minigames feeding a living simulation" philosophy while modernizing every system with contemporary physics, graphics, and gameplay depth.

1. Core Vision & Original Game DNA

The original 2004 game is an intoxicating blend of action, strategy, role-playing, and pure fun. It is a "strategy/action Elite" set on the Spanish Main, where a young pirate seeks revenge, rescues family, and amasses fame before retiring. Your successor must preserve this open-ended, player-driven career fantasy: the player can be a privateer, explorer, trader, pirate hunter, or any combination, with no forced narrative railroading beyond the initial revenge hook.

2. World, Lore & History

2.1 Geographic Scope (Must Be Fully Realized in 3D)

The game world spans the Caribbean, the Spanish Main, Central America, the Yucatán Peninsula, the Gulf of Mexico, Florida, and Bermuda. The invisible barriers of the original must be replaced with seamless, physics-driven open ocean bounded only by distant fog/currents. Key port cities must be modeled as explorable 3D locations (not menu screens), including but not limited to:

· English: Antigua, Barbados, Eleuthera, Grand Bahama, Montserrat, Nassau, Nevis, Port Royale, St. Kitts.
· French: Florida Keys, Guadeloupe, Martinique, Petit-Goave, Port-De-Paix, Tortuga.
· Spanish: Campeche, Caracas, Cartagena, Coro, Cumana, Gibraltar, Havana, Maracaibo, Margarita, Nombre de Dios, Puerto Bello, Puerto Cabello, Rio de la Hacha, San Juan, Santa Catalina, Santa Marta, Santiago, Santo Domingo, St. Augustine, Trinidad, Vera Cruz, Villa Hermosa.
· Dutch: Curacao, St. Eustatius, St. Martin.
· Special: Native villages (inland/coastal), Jesuit missions, pirate havens.

2.2 Historical Eras & Politics

The original offers six starting eras (e.g., 1600–1680) that alter the starting balance of power among four European empires: England, France, Spain, and the Netherlands. Each port has two visible traits: Wealth (1–4) and Defense (1–4). Wealth determines goods and prices; Defense determines raid difficulty. Ports can switch hands based on raids and simulated events. The simulation must include special ships that physically traverse the map and alter port stats upon arrival: immigrant ships (boost wealth), troop ships (boost defense), pirate raiders (reduce defense/wealth), new governors (boost wealth), and declarations of war (trigger conflict). The player must be able to intercept, escort, or instigate these missions. The AI must run this simulation independently of the player.

2.3 Lore & Narrative

The framing story: The protagonist's wealthy merchant family was imprisoned by the evil Marquis de Montalban. The player escapes as a child, returns as a young adult, and must rescue family members (each rescue boosts fame and changes retirement text) while pursuing revenge. The world must also include Lost Cities (Mayan/Aztec ruins) findable via map fragments, and buried treasure indicated by maps. The narrative must be emergent, not linear: the "story" is the chronicle of the player's rise, alliances, betrayals, and ultimate retirement.

3. Detailed Mechanics & Systems (Original Baseline)

3.1 Character Creation & Progression

· Specialty: Swordfighting (duel advantage), Navigation (speed), Wit & Charm (dancing), Gunnery, or Medicine (crew health).
· Nation Alignment: Determines friendly ports and starting reputation.
· Aging: The character ages in real-time. Fighting becomes harder; health deteriorates, eventually forcing retirement. The goal is to maximize Fame (0–126 scale) and fortune before retiring into a historical "hall of fame" position.

3.2 Sailing & Navigation

· Wind Mechanics: Historically accurate wind direction and strength affect speed and point of sail.
· Ship Handling: Player controls a single flagship in battle (from a fleet of captured ships). Ships have turning radius, max crew, max guns, max cargo, and speed stats.
· Food & Crew: 1 ton of food feeds 20 crew for a month. Food spoils; a Cooper specialist halves spoilage. A Cook improves morale.
· Morale: Based on profit share, food, and wages. Low morale leads to mutiny. A cache of 1000 gold per crew member prevents mutiny entirely.

3.3 Ship Combat (Must Be Physics-Driven in Successor)

· Shot Types: Round shot (hull/guns), Chain shot (sails/speed), Grape shot (crew).
· Boarding: After damaging a ship, the player can ram and initiate a swordfight with the enemy captain.
· Loot: Exceptional hits can knock free rescueable crew or cargo barrels.
· Fleet Management: Captured ships can be added to a fleet, but only one is captained in battle.

3.4 Swordfighting (Duel Minigame)

A simple but challenging timing-based system with high/medium/low attacks and blocks, plus taunts. Special moves and items (Balanced Swords, Brace of Pistols) provide advantages.

3.5 Dancing (Courtly Minigame)

A rhythm-action sequence to woo governors' daughters. Success yields information about villains, lost cities, or map fragments.

3.6 Stealth & Town Infiltration

Sneaking into hostile towns at night to gather info or rescue prisoners. Failure leads to a swordfight or jail.

3.7 Land Battles (Turn-Based/Strategic)

A Civilization-style turn-based grid for large land actions against forts and towns.

3.8 Economy & Trading

Ports have dynamic markets for goods, spices, sugar, food, and cannons. The player can buy low and sell high as a pure trader. AI merchant ships affect prices and port prosperity.

3.9 Special Items & Collectibles

Items include: Balanced Swords, Brace of Pistols, treasure maps, disguises (false moustaches), instruments (violin/lute for morale), and unique ship upgrades (copper plating, cotton sails).

4. Modernization Requirements (The "Spiritual Successor" Upgrade)

The successor must not be a 1:1 remake. It must modernize every system for a contemporary AAA experience while running entirely in a browser via babylon.js (WebGPU/WebGL2).

4.1 Graphics & Rendering (babylon.js)

· Ocean: Implement a GPU-accelerated FFT ocean with physically based shading, dynamic multi-layer foam, caustics, underwater effects, and multiple LODs. Use WebGPU compute shaders for wave simulation where available.
· Buoyancy: Ships must float with genuine buoyancy physics, leaning into waves based on hull voxelization. No scripted bobbing.
· Weather: Dynamic day/night cycle, volumetric clouds, storms with lightning, rain, and wind gusts that affect sailing and visibility.
· Ship Models: 27+ historically inspired ship types (War Canoe to Ship of the Line) with PBR materials, visible crew, rigging animation, and damage models (splintered wood, torn sails, flooding).
· Port Cities: Seamless third-person exploration of ports on foot. No loading screens between sea and land.
· Character Models: AAA-quality swashbuckling characters with cloth physics, facial animation, and era-appropriate fashion.

4.2 Physics & Simulation

· Ship Physics: Full rigid-body dynamics for ships: momentum, inertia, rudder response, sail trim, wind shadow, and collision with other ships, reefs, and docks.
· Projectile Physics: Cannonballs are simulated projectiles with gravity, drag, and penetration models. Chain shot physically shreds sail cloth; grape shot creates particle-based crew casualties.
· Destructible Environments: Port fortifications, ship masts, and buildings can be dynamically damaged.
· Crew Simulation: Individual crew members are simulated for boarding actions (not just numbers). Morale, fatigue, and hunger affect combat performance.

4.3 Modernized Gameplay & UX

· Seamless Open World: No minigame "screens" that take you out of the world. Swordfights occur in the 3D world on deck; dancing occurs in a 3D ballroom; sneaking is a real-time stealth sequence in a fully realized town.
· Real-Time Naval Combat with Tactical Depth: Replace the original's simple attack button with a system supporting:
  · Manual sail management (set sails, furl, brace yards).
  · Wind gauge and point-of-sail HUD.
  · Targeted shot selection with realistic reload times.
  · Fleet commands (if multiple ships).
  · Boarding transitions seamlessly from ship-to-ship grapple to deck combat.
· Evolved Swordfighting: A For Honor-style directional combat system (high/mid/low/left/right stances, feints, parries, stamina) instead of a simple timing minigame. Pistol shots, kicks, and environmental interactions (throwing crates, swinging from rigging).
· Evolved Dancing: A modern rhythm/relationship minigame with dialogue choices, gift-giving, and social reputation consequences, not just a Simon-Says sequence.
· Stealth System: Full line-of-sight, sound propagation, disguises (with persistent suspicion meters), and non-lethal takedowns.
· Land Combat: A real-time tactical squad command system (similar to Mount & Blade or Total War skirmishes) instead of turn-based grid.
· Economy 2.0: A supply-and-demand simulation where blockades, wars, and player actions create real shortages and price shocks. Establish trade routes, invest in warehouses, and hire AI captains to run automated routes.
· Crew Management: Individual crew members have names, skills, and loyalty. Specialists (Cooper, Cook, Surgeon, Gunner, Navigator) provide tangible, visible benefits. Mutiny is a gradual, role-played event, not a sudden game over.
· Fame & Legacy: A modern progression system with skill trees (Swordmaster, Master Navigator, Merchant Prince, etc.) and a dynasty system where retirement passes benefits to a new character (heir).
· Accessibility & QoL: Fully remappable controls (gamepad + KBM), adjustable simulation difficulty, tutorial overlays, and a modern UI with radial menus and contextual prompts.

4.4 Technical & Performance Requirements

· Target: 60 FPS on a mid-range GPU at 1080p in a browser.
· Architecture: Modular ECS (Entity-Component-System) for simulation; babylon.js for rendering; WebGPU compute for ocean/particles; WebAudio for spatial sound.
· Persistence: IndexedDB/SQLite (WASM) for save games capturing full world state (port wealth, political borders, crew, fleet, relationships).
· AI: Utility-based AI for ships and governors that reacts to player reputation, fleet strength, and political events.

5. Milestone 1 — Deliverable: The Vertical Slice

Generate a complete, playable vertical slice that includes:

1. A seamless ocean with FFT waves, buoyancy, and wind.
2. One fully explorable port (e.g., Tortuga) with governor, tavern, shipwright, and market.
3. A recruitable crew, food/morale loop, and one ship (Sloop) with upgradeable stats.
4. One AI merchant ship to attack, leading to a seamless boarding action and swordfight.
5. One governor's daughter dance sequence with dialogue choices.
6. A working save/load system and character aging/retirement screen.
7. Code organized into clear modules (Ocean, ShipPhysics, PortScene, Combat, Economy, AI) with documentation for expanding to the full 30+ ports and 27+ ship types.

Tone & Style: The original is lighthearted, colorful, and romanticized. Preserve that swashbuckling charm while delivering modern graphical fidelity and mechanical depth. The UI should feel like a modern AAA game (elegant, diegetic where possible) rather than a 2004 menu-based interface.

Begin by outlining your technical architecture and then proceed to implement the vertical slice.
6. Full Game Completion Criteria ("Definition of Done")

The vertical slice (Section 5) is Milestone 1. The project is only considered complete when every item below is implemented, tested, and verified. Treat this section as a binding acceptance checklist: no system is "done" until it satisfies its stated criteria in a full campaign playthrough.

6.1 Content Volume Targets (Minimums)

Category Requirement
Named port cities All 30+ listed ports fully explorable on foot in 3D, each with distinct architecture reflecting its nation and era
Native settlements & missions At least 6 inland/coastal native villages and 4 Jesuit missions, each with dialogue, trade, and quest hooks
Pirate havens At least 3 (e.g., Tortuga, Île-à-Vache, Nassau) with black markets, recruitable crews, and no-nation law
Lost cities At least 4 (Mayan/Aztec/Incan-themed) with full 3D ruin environments, traps, guardians, and unique treasures
Ship classes All 27+ classes modeled and sailable, from War Canoe to Ship of the Line, each with unique handling, gun layouts, crew caps, and cargo
Named nemesis captains At least 4 story rivals (led by Marquis de Montalban, with Baron Raymondo and Colonel Mendoza among them), each with a unique flagship, AI behavior, and capture/rescue questline
Famous pirate NPCs At least 6 encounterable/recruitable legends (e.g., Blackbeard, Henry Morgan, Roche Brasiliano, Captain Kidd) with unique dialogue and stats
Governors' daughters At least 20 named, individually characterized romantic interests across all ports, each with personality, preferences, and gift/dance/dialogue trees
Specialists All crew specialists (Cooper, Cook, Surgeon, Gunner, Navigator, Carpenter, Quartermaster, Musician, etc.) with visible mechanical effects
Items & artifacts Full original item roster modernized: Balanced Swords, Brace of Pistols, Fine Clothes, Disguises, Instruments (violin/lute/drum), Treasure Maps, Map Fragments, Lost City Artifacts, plus ship upgrades (copper plating, cotton sails, bronze cannons, iron scuppers, triple hammocks)
Treasure & quest content At least 20 buried-treasure maps, 12 map-fragment chains leading to lost cities, and 30+ generated side-quests (escort, intercept, rescue, smuggle, bounty)
Music & SFX Full adaptive orchestral score with era-appropriate themes, sea-shanty motifs, combat/dance/port/storm variations, and full spatial audio for all ships, weapons, crowds, and weather
Voice & text Complete localization-ready dialogue for all named NPCs, governors, tavern keepers, and crew banter

6.2 Simulation Completeness

· All six historical eras (c. 1600–1680) playable, each with distinct starting political maps, ship availability, and port wealth/defense distributions.
· Four-empire political simulation running continuously: England, France, Spain, Netherlands. Wars declared and ended via simulated events; borders shift; ports are captured and recaptured without player involvement.
· Special ship simulation fully operational: immigrant ships, troop transports, pirate raiders, new governors, and war declarations all physically traverse the world, and the player can intercept, escort, or instigate each.
· Economy 2.0 live: supply/demand per port per good, blockades, war shortages, player-driven price shocks, warehouse investment, and AI captains running automated trade routes.
· Weather & time fully cyclical: day/night, seasons, trade winds, storms, hurricanes, calms — all affecting sailing, combat, visibility, and AI behavior.
· Full aging & retirement loop: character ages in real time, stats degrade, health fails, and retirement triggers a ranked legacy screen (Top Ten Pirates / historical hall of fame) with text reflecting every major deed, rescue, and relationship.

6.3 All Gameplay Modes Complete & Interconnected

Every mode below must be fully playable in the 3D world with no minigame-screen abstraction, and must feed consequences into the living simulation:
1. Naval combat — full sail management, wind gauge, targeted shot types (round/chain/grape), realistic reload, fleet commands, ramming, and seam-free boarding transitions.
2. Boarding & deck combat — crew-vs-crew melee simulation plus a For Honor-style directional swordfight with stances, feints, parries, stamina, pistols, kicks, and environmental interactions.
3. Land battles — real-time tactical squad command against forts and towns, with siege artillery, morale, and terrain.
4. Stealth infiltration — line-of-sight, sound propagation, disguises with persistent suspicion, non-lethal takedowns, prison rescues.
5. Dancing & courtship — modern rhythm/dialogue hybrid with gift-giving, reputation consequences, and romance progression.
6. Treasure hunting — map interpretation, landmark triangulation, digging, and excavation sequences.
7. Lost city exploration — full traversal, puzzles, hazards, and unique rewards.
8. Family rescue questline — all family members recoverable, each altering the ending and fame total.
9. Trade & smuggling — full market UI, contracts, contraband risk, and customs inspection.
10. Crew & fleet management — hiring, wages, food/spoilage, morale, mutiny, specialist assignment, ship swapping, prize crews.

Acceptance: a tester must be able to complete a full campaign (reach retirement with a high fame score) without ever leaving the 3D world except for menus.

6.4 Progression & Endgame

· Skill trees for all five specialties (Swordmaster, Master Navigator, Merchant Prince, Master Gunner, Surgeon), each with at least 10 meaningful nodes.
· Fame system (0–126) fully wired to every action: combat, rescues, discoveries, romances, governorship, and villain defeats.
· Dynasty/heir system: retirement passes a portion of reputation, wealth, and contacts to a new character; at least 3 generations playable.
· Multiple viable playstyles: pure trader, pure privateer, pirate king, explorer, governor-maker — each must be able to reach a top fame ranking.
· All endings reachable: revenge completed, family fully rescued, romantic ending, retirement rankings, and failure states (death, destitution, mutiny-loss) with graceful epilogues.

6.5 AI Completeness

· Utility-based AI for every ship captain, governor, merchant, pirate, and nemesis — reacting to player reputation, fleet strength, political state, and weather.
· AI captains pursue their own goals: trading, raiding, hunting bounties, escorting, and fleeing — creating emergent stories.
· Governors issue dynamic missions based on live simulation state (not static quest lists).
· Nemesis captains actively hunt the player, defend their flagships, and can be captured, ransomed, or killed with persistent consequences.

6.6 Graphics & Audio Polish Bar

· FFT ocean with foam, caustics, underwater volumetrics, and multiple LODs running at target framerate.
· Full PBR pipeline, dynamic global illumination (or high-quality baked + probes), volumetric clouds, storms, rain, and lightning.
· Visible crew on every deck, animated rigging, cloth and flag physics, damage states (splintered hulls, torn sails, flooding, sinking animations).
· Character models with facial animation, lip-sync, cloth physics, and era-correct costuming.
· Diegetic, elegant UI: radial menus, contextual prompts, in-world map table, captain's logbook — no 2004-style modal menu walls.
· Adaptive orchestral score and fully spatialized audio.

6.7 Technical & QA Acceptance

· Performance: locked 60 FPS at 1080p on mid-range hardware; graceful scaling to 30 FPS on integrated GPUs; no frame-time spikes >50 ms during boarding or port transitions.
· Memory: stable under a 10-hour soak test with no leaks; world state persists correctly across save/load in any state (mid-boarding, mid-storm, mid-duel).
· Compatibility: Chrome, Edge, Firefox, Safari (latest two versions), WebGPU with WebGL2 fallback.
· Determinism & saves: save files versioned, migration-safe, and capture the full simulation (ports, politics, fleets, crew, relationships, quests).
· Stability: zero crashes and zero hard progression blockers in a full 20-hour campaign QA pass; all quests completable; no soft-locks from mutiny, capture, or bankruptcy.
· Balance: all five specialties viable; no single dominant strategy; economy cannot be trivially exploited; difficulty settings (Easy/Normal/Hard) tuned and playtested.

6.8 Accessibility, Localization & Extras

· Remappable controls for keyboard/mouse and gamepad; adjustable simulation difficulty; subtitles and captions; colorblind-safe UI; screen-reader-friendly menus.
· Full localization pipeline (externalized strings) with at least English shipped and two additional languages stubbed.
· Mod support: data-driven ship, port, quest, and item definitions in JSON; documented modding API.
· Tutorial campaign and in-game codex covering sailing, combat, economy, and lore.
· Photo mode, replay/theater for naval battles, and a stats/legacy screen.

6.9 Final Completion Gate

The game is DONE only when a fresh player can: create a character in any era and specialty, sail a seamless open Caribbean, build a fleet and crew, fight, board, duel, dance, sneak, trade, besiege, explore lost cities, rescue their family, defeat all nemesis captains, romance and marry, age, retire into a ranked hall of fame, and start an heir — entirely in one continuous, bug-free, 60 FPS browser session, with every one of the above content minimums present and every system feeding the living simulation.
