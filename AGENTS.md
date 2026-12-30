# HomeWalk

## Project goal

HomeWalk is a browser app for editing a house layout, exploring it in a first-person 3D walkthrough, and generating detailed 2D blueprints. The project uses Vite, TypeScript, Three.js, and Vitest and runs entirely in the browser.

## Project structure

| Path             | Responsibility                               |
| ---------------- | -------------------------------------------- |
| `src/schema`     | House model, validation, and shared geometry |
| `src/editor2d`   | 2D layout editor                             |
| `src/view3d`     | Three.js scene and walkthrough controls      |
| `src/blueprint`  | Blueprint generation and presentation        |
| `src/takeoff`    | Material quantity takeoff, prices, and CSV   |
| `src/ui`         | App shell, tabs, and shared UI               |
| `public/samples` | Example house files                          |
| `scripts`        | Playwright end-to-end smoke checks           |
| `docs`           | Data format and architecture notes           |

## Coding rules

- Keep TypeScript strict. Use `unknown` and narrow it at input boundaries. Avoid explicit and implicit `any`.
- Prefer small, pure functions for validation and geometry. Keep DOM and Three.js side effects at the view boundary.
- Add Vitest unit tests for geometry changes. Cover ordinary measurements and relevant edge cases, including zero lengths and floating-point tolerances.
- Store and calculate all dimensions and coordinates in meters. Convert units only at the display or export boundary.
- Treat `house.json` as the single source of truth. Editor changes update the house model. Both the 3D scene and the 2D blueprints derive their geometry and measurements from that same model.
- Keep the app browser-only and dependencies minimal. Use ESLint for code checks and Prettier for formatting.

## Commands

| Command                | Purpose                              |
| ---------------------- | ------------------------------------ |
| `npm install`          | Install dependencies                 |
| `npm run dev`          | Start the Vite development server    |
| `npm run build`        | Check types and build the static app |
| `npm test`             | Run the Vitest suite once            |
| `npm run lint`         | Check the code with ESLint           |
| `npm run format`       | Format files with Prettier           |
| `npm run format:check` | Check file formatting                |
