# Library

Building blocks any video can reuse: `sfx/`, `music/`, `backgrounds/`, `objects/`, `clips/`.
Everything here was made by this project: sound in code, images with FLUX.2 klein and clips with
LTX-Video, all locally. Sound and images are MIT like the rest of the repo; clips follow LTX-Video's
license (free for individuals and organizations under $10M annual revenue). [`library.json`](./library.json) lists every item: what it is,
its tags (objects also list `names`, what the object is), how it was made (with the image prompt) and its license.

```bash
node scripts/library.mjs list [kind]
node scripts/library.mjs add <file> --kind objects --names "box,parcel" --tags "storage" --about "…" --license MIT
node scripts/library.mjs check
```

In a `video.json`, use a path such as `"objectImage": "library/objects/box.png"`. The studio reuses a
library object automatically when a storyboard asks for one it has.

Add only what any video could reuse and that you made or may share. One video's voice and images
belong in `public/build/`, which is never published.
