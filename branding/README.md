# TraderApp logo

- `TraderApp-logo-bw.png`: final requested monochrome minimalist artwork.
- `TraderApp-logo.ico`: Windows icon containing 16, 24, 32, 48, 64, 128 and 256 px images.
- `TraderApp-logo.png`: earlier teal proposal, retained separately; not the active source.

Generated with the built-in image generation tool. The active prompt requested a black and
white geometric T monogram with an ascending negative-space cut, one black rounded app tile,
no candlestick bars, no wordmark, no gradients, no mockups and transparent exterior.

`npm run icons` converts the monochrome source through Electron nativeImage, preserving
the design and writing `build-resources/icon.ico` and `build-resources/icon.png`.
`npm run build:electron` copies the icon for development; electron-builder includes it
in a new packaged app. Existing installers and installed copies are not modified by this step.
