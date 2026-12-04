# HomeWalk

HomeWalk is a browser-only scaffold for creating a first-person 3D walkthrough and detailed 2D blueprints from a single `house.json` file. The starter previews one rectangular room from [the sample house](public/samples/house.json). All dimensions are in meters.

## Run locally

Use Node.js 24 LTS with its bundled npm. Install Git if you want version control.

```sh
npm install
npm run dev
```

Open the URL Vite prints, usually `http://localhost:5173`.

| Tab       | Starter view                  |
| --------- | ----------------------------- |
| Chỉnh sửa | Read-only 2D layout preview   |
| Tham quan | Three.js room preview         |
| Bản vẽ    | Dimensioned footprint preview |

Interactive editing, first-person movement, and detailed blueprint generation are future work. The Three.js preview requires WebGL 2.

## Check and build

```sh
npm run build
npm test
npm run lint
npm run format:check
```

The production build is written to `dist/` and can be served by a static host. Run `npm run format` to apply Prettier formatting. See [AGENTS.md](AGENTS.md) for contributor rules and [the sample format](docs/house-json.md) for the current data contract.
