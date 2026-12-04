# HomeWalk

HomeWalk is a browser-only floor plan editor with 3D and dimensioned 2D previews derived from the same `house.json` file. All dimensions are in meters.

## Run locally

Use Node.js 24 LTS with its bundled npm. Install Git if you want version control.

```sh
npm install
npm run dev
```

Open the URL Vite prints, usually `http://localhost:5173`.

| Tab       | View                        |
| --------- | --------------------------- |
| Chỉnh sửa | Interactive 2D floor editor |
| Tham quan | Three.js house preview      |
| Bản vẽ    | Dimensioned floor preview   |

The editor starts with two empty floors and restores the last autosave on subsequent visits. Choose **Tải nhà mẫu** to load the [two-story sample](public/samples/nha-ong-5x20.json). The Three.js preview requires WebGL 2.

## Check and build

```sh
npm run build
npm test
npm run lint
npm run format:check
```

The production build is written to `dist/` and can be served by a static host. Run `npm run format` to apply Prettier formatting. See [AGENTS.md](AGENTS.md) for contributor rules and [the schema](docs/SCHEMA.md) for the current data contract.
