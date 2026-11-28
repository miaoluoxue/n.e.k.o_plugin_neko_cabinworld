# Third-party notices

> 当前开发进度：V2-only。以下第三方组件继续适用其各自许可证；本项目
> Apache-2.0 不覆盖这些组件。完整状态见 [`docs/ASSET-PROGRESS.md`](./docs/ASSET-PROGRESS.md)。

## Three.js

- Version: 0.170.0 (r170), pinned
- Source: https://github.com/mrdoob/three.js/tree/r170
- Location: `static/vendor/three/`
- License: MIT
- License text: `static/vendor/three/LICENSE.txt`
- Local changes: example-module imports point to the local pinned `three.module.js`.

## Kenney Furniture Kit

- Version: 2.0
- Creator: Kenney, https://kenney.nl/assets/furniture-kit
- Location: `static/vendor/furniture/`
- License: Creative Commons Zero 1.0 (CC0-1.0)
- License text: `static/vendor/furniture/LICENSE.txt`
- Distribution mirror: https://github.com/WaviestSun/atelier-packs/releases/download/packs-2/kenney_furniture-kit.zip
- Source archive SHA-256: `e67652d0932cee41683f74711c03d3e192a2af9979ef8e6b237711f5482d46b0`
- Local changes: 25 selected GLBs are redistributed; the loader normalizes their
  dimensions, recenters and grounds them, and applies the cabin color palette.

CC0 permits use, modification and redistribution without mandatory attribution.
The source and license are retained here for provenance. Three.js copyright and
permission notices must be retained when redistributing that code.

## Yui character assets

- Location: `static/assets/models/yui.vrm`, `static/assets/models/yui-motion.glb`
- Ownership: N.E.K.O host project
- Project: https://github.com/Project-N-E-K-O/N.E.K.O
- License: use and redistribution are subject to the host project's applicable
  terms and are not covered by this repository's Apache-2.0 license.
