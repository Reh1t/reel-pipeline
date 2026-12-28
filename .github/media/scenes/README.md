# The scenes

<!-- Written by `npm run gallery`. Change scene-catalog.json or scene-examples.json, not this page. -->

One still of each scene in the [catalog](../../../scripts/studio/scene-catalog.json), with sample content for a
made-up product. In a video they move, and the words come in with the voice.

| Scene | What it's for |
| --- | --- |
| <img src="finder-info.jpg" alt="The finder-info scene" width="420"> | **finder-info**<br>Claims about files and storage: size vs. space used, where files live, that a drive mounts like a normal disk.<br><br>Shows: A macOS Finder window on the product's drive listing up to 7 files/folders with sizes; the cursor right-clicks one, opens Get Info, and a marker sweeps one info row (e.g. 'On disk: Zero bytes on disk') while the camera pushes in on it. |
| <img src="branch-graph.jpg" alt="The branch-graph scene" width="420"> | **branch-graph**<br>Branching and versioning only: forking a copy, working on branches in parallel, merging back, reverting to an earlier point in time. Use it only when the voice line is about forks, branches, versions or rewinds.<br><br>Shows: A version graph drawing itself: a main line, 1-3 named branches forking off with a short label each, some merging back ('landed'), an optional caption pill and an optional dashed rewind arrow back to an earlier point. |
| <img src="dot-orbit.jpg" alt="The dot-orbit scene" width="420"> | **dot-orbit**<br>Nothing on its own; it is a typographic beat.<br><br>Shows: Coloured dots in a ring around a short phrase that morphs into a second phrase. |
| <img src="sky-rail.jpg" alt="The sky-rail scene" width="420"> | **sky-rail**<br>Three short benefit statements or numbers, as captions.<br><br>Shows: Three glass cards (icon + title + subtitle) sliding over a sky clip. |
| <img src="object-line.jpg" alt="The object-line scene" width="420"> | **object-line**<br>One idea made physical: the object is a metaphor for the claim (a folder for storage, branching tubes for forks, keycaps for mounting, an hourglass for waiting, a shield for safety). Best for a single benefit per scene.<br><br>Shows: One generated 3D clay-glass object on a light background (floating, swinging or tilting) with one or two short lines typed word by word in time with the voice, and an optional caption pill. The object is ONE concrete, everyday physical thing anyone recognises at a glance (a folder, a key, an hourglass, a stopwatch, a padlock, a magnet, a paper plane); never an icon, arrow, symbol, abstract shape or a scene. The image prompt names only the object (the house style is added automatically). |
| <img src="end-card.jpg" alt="The end-card scene" width="420"> | **end-card**<br>Who the product is (opener) and what to do next (closer).<br><br>Shows: A light card with the product mark and name, then the tagline, then (optional) one call-to-action button. Use it as the OPENER (name + tagline, no cta) so the product is named in the first seconds, and again as the last scene (with cta). For a mobile app on the stores, the closer can add the official Google Play / App Store badges (set by the project, not by the writer). |
| <img src="tile-line.jpg" alt="The tile-line scene" width="420"> | **tile-line**<br>A claim made concrete with the product's own nouns: the tiles are the real things the line is about (files, sizes, agents, branches).<br><br>Shows: A big centred line typed word by word with up to six glass tiles drifting around it. Each tile is a short name with an optional note (a file and its size, a state, a feature word). |
| <img src="orb-agents.jpg" alt="The orb-agents scene" width="420"> | **orb-agents**<br>Many things working through one shared product: the chips are the real parties (agents, machines, tools) around the product.<br><br>Shows: A glass orb carrying the product name with up to six chips orbiting it (agents, machines, sandboxes) and one typed line below. |
| <img src="checklist.jpg" alt="The checklist scene" width="420"> | **checklist**<br>A short list of guarantees or steps the product ticks off (e.g. what you get, what you do not have to do).<br><br>Shows: A glass card of two to five rows that tick on one by one, with a typed line beside it. |
| <img src="word-swap.jpg" alt="The word-swap scene" width="420"> | **word-swap**<br>A claim that comes in parallel parts (for example three verbs or three nouns that all apply).<br><br>Shows: A short lead-in line, then one giant word swapping through two to four words in a glass pill. |
| <img src="type-sky.jpg" alt="The type-sky scene" width="420"> | **type-sky**<br>Opens on the viewer's problem or desire as a question, and names the product in the same breath. Use it as scene 1 (before or instead of the title card).<br><br>Shows: Hook: a painted dreamy sky (generated) with one short question typed word by word in big white type. A {chip} in the line becomes an inline glass pill with the product mark and name. |
| <img src="file-meter.jpg" alt="The file-meter scene" width="420"> | **file-meter**<br>A number that grows while another stays fixed: storage that doesn't use local disk, files bigger than the machine, quotas, a cost that stays at zero. Use the product's own file names and numbers from the sources.<br><br>Shows: A glass file card: the file's real size counts up (e.g. 48.6 GB) while a second meter holds still (e.g. 'On disk: Zero bytes'), with up to 3 more files drifting beside it and a short typed line. |
| <img src="object-3d.jpg" alt="The object-3d scene" width="420"> | **object-3d**<br>A hook, a brand moment or an end beat carried by the product's own character or object.<br><br>Shows: One of the project's own 3D models (project.json "models", .glb) in motion on a plain stage: spin, rise, a swing, or a head that dips (a character looking down at a phone), with an optional short headline above it. |

## No picture yet

- **sky-opener:** Product name and its one-line promise. Sets the mood. (no sample content)
- **mascot-orb:** One single idea or result with a short label (e.g. a folder with '0 bytes on disk'). (no sample content)
- **spatial-desktop:** Something happening on a Mac: code running, a file previewed, data in a table. (no sample content)
- **notes-highlight:** A written statement or a list being emphasized. Good for a 'but it doesn't just…' turn. (no sample content)
- **customizer-split:** Choosing among many items (agents, courses, templates) and a 3-part headline. (it draws a real company's logo)
- **interactive-grid:** A three-word rhythm ('Your agents. Your files. Your space.'). (no sample content)
- **logo-draw:** Brand sign-off and the call to action. (no sample content)
- **chat:** An exchange, e.g. an agent answering with remembered context. (no sample content)
- **split:** A clear before vs after (without the product / with it). (no sample content)
- **stat:** One sourced number. (no sample content)
- **terminal:** A CLI workflow (install, mount, run). (no sample content)
- **clip:** The real product in use, if we have footage we may use. (no sample content)
- **phone-screen:** The real app shows exactly what the voice line says, when one FOOTAGE item shows it. (it needs a recording of an app)
- **product-assemble:** The product is made of several real pieces that add up to the whole (a case, a lens, a stand), or a hands-on hardware beat that shows what the product is made of. (its shot is a Blender render)
