# reel-pipeline

**Make a launch video for your product on your own computer. Free, every time.**

> Want the technical details: how it works, every command, the hardware table, the studio API and guardrails?
> Read the **[detailed README](../README.md)** (the README you get when you clone).

<p align="center">
  <a href="media/launch-2.mp4"><img src="media/launch-2.webp" alt="NollaFrame launch film: watch parts close into a watch, a coin spins on a desk, and the NollaFrame logo ends it" width="720"></a>
</p>

<p align="center"><a href="https://reh1t.github.io/reel-pipeline/">See more example videos</a></p>

## What it does

You tell it about your product and the kind of video you want. It:

1. **reads about your product** and writes a short script for the video,
2. **shows you every scene** as a picture, so you can change anything,
3. **makes the video only after you press Approve**: voice, music, 3D objects and all,
4. **checks the result**: 24 checks in all, such as sound level, pacing and silences, and tells you what passed.

## Why people use it

- **$0 per video.** Everything runs on your computer. No subscriptions, no accounts, no API keys.
- **You stay in charge.** Nothing is made until you approve the script.
- **True claims only.** A number it can't find in your product's facts is blocked.
- **Open source.** Free to use, read and change (MIT).

## Try it

You need a computer with a recent NVIDIA graphics card (8 GB), 16 GB of memory and about 25 GB of free space.
Other computers: see the [hardware table](../README.md#hardware-and-platforms).

```bash
git clone https://github.com/Reh1t/reel-pipeline.git
cd reel-pipeline
npm run setup
```

`setup` checks your computer, installs what's missing and asks before it downloads the AI models. Rather do it by
hand? The [setup steps](../README.md#prerequisites) have every link.

Then make your first video, a quick 8-second test:

```bash
node scripts/studio.mjs start --product https://your-product.example --idea "A calm 8-second launch video" --seconds 8 --quick
```

Your browser opens with the script and a picture of every scene. Press **Approve**, and the video is made.

## Questions

- **Is it really free?** Yes. You need the computer and the electricity, nothing else. (Companies of more than 3
  people need a [Remotion licence](https://www.remotion.dev/docs/license) for the video engine.)
- **Does my product data leave my computer?** No. It only reads your product's web page.
- **Something broke?** [Open an issue](https://github.com/Reh1t/reel-pipeline/issues/new/choose): it helps everyone.

Made by [NollaFrame](https://reh1t.github.io/reel-pipeline/). MIT licence.
