# Starter house format

The [sample house](../public/samples/house.json) describes one rectangular room. The app loads it once and passes the validated model to each tab.

| Field    | Meaning                                               |
| -------- | ----------------------------------------------------- |
| `name`   | Room name shown in the app                            |
| `units`  | Unit for every dimension. The supported value is `m`. |
| `width`  | Positive, finite width along the Three.js X axis      |
| `depth`  | Positive, finite depth along the Three.js Z axis      |
| `height` | Positive, finite height along the Three.js Y axis     |
