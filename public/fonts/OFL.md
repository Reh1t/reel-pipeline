# Fonts

These font files are redistributed unmodified (but for `Inter-symbols.woff2`, below) under the SIL Open Font License 1.1
(https://openfontlicense.org): Inter (The Inter Project Authors), Plus Jakarta Sans (Tokotype),
Nunito (The Nunito Project Authors), Varela Round (Joe Prince), JetBrains Mono (JetBrains),
Instrument Serif (Instrument), Noto Nastaliq Urdu and Noto Naskh Arabic (The Noto Project Authors, arabic subset only),
Noto Sans Hebrew (The Noto Project Authors, hebrew subset only).
Downloaded from Google Fonts by scripts/fonts/vendor-fonts.mjs.

`Inter-symbols.woff2` holds only the arrows, maths signs, keys, shapes and marks of Inter 4.1, at the text optical size.
It is cut from `variable/InterVariable.woff2` of the npm package `inter-ui` 4.1.1 with fonttools:

```
fonttools varLib.instancer InterVariable.woff2 opsz=14 -o Inter.ttf
pyftsubset Inter.ttf --unicodes=U+2100-214F,U+2190-23FF,U+25A0-27BF --flavor=woff2 --output-file=Inter-symbols.woff2
```

Geist (The Geist Project Authors, https://github.com/vercel/geist-font) is used by the web page only. It comes from
the npm package `@fontsource-variable/geist` 5.3.1, also unmodified and under the same licence.
