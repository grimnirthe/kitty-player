# art-incoming

Kitty Player art files, stored as base64 text because the upload tool only writes text.
The two big images were saved as high-quality WebP (quality 95) copies of the PNG originals.

## Decode

Run this from the repo root:

```sh
cd art-incoming
for f in *.b64; do base64 -d "$f" > "${f%.b64}"; done
sha256sum -c SHA256SUMS
```

Each `<name>.b64` decodes to `<name>`:

| Base64 file | Decoded file | Decoded bytes |
|---|---|---|
| kitty-icon-1024.png.b64 | kitty-icon-1024.png | 202891 |
| kitty-icon-512.png.b64 | kitty-icon-512.png | 74335 |
| kitty-icon-maskable-1024.png.b64 | kitty-icon-maskable-1024.png | 186213 |
| kitty-icon-maskable-512.png.b64 | kitty-icon-maskable-512.png | 66513 |
| kitty-icon-monochrome-1024.png.b64 | kitty-icon-monochrome-1024.png | 24675 |
| kitty-icon-monochrome-512.png.b64 | kitty-icon-monochrome-512.png | 11673 |
| now-playing-mockup.webp.b64 | now-playing-mockup.webp (from now-playing-mockup.png, 1080x2340) | 221752 |
| splash-aurora-portrait.webp.b64 | splash-aurora-portrait.webp (from splash-aurora-portrait.png, 1008x1792) | 211824 |
| splash-aurora-animated-6s.mp4.b64 | splash-aurora-animated-6s.mp4 | 857704 |

`now-playing.html` is plain text, not base64.

This folder is only a delivery drop for the build. Don't ship it inside the app.
