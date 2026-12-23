// Exact integration of two cascaded first-order filters. Pending mouse pixels
// drain into the camera without losing distance at low or variable frame rates.
export class MouseLook {
  private x = 0;
  private y = 0;
  private x2 = 0;
  private y2 = 0;
  add(dx: number, dy: number) {
    this.x += dx;
    this.y += dy;
  }
  reset() {
    this.x = this.y = this.x2 = this.y2 = 0;
  }
  tick(dt: number, turn: (x: number, y: number) => void) {
    if (!this.x && !this.y && !this.x2 && !this.y2) return;
    const x = this.x + this.x2,
      y = this.y + this.y2;
    const t = dt * 30,
      q = Math.exp(-t);
    this.x2 = (this.x2 + t * this.x) * q;
    this.y2 = (this.y2 + t * this.y) * q;
    this.x *= q;
    this.y *= q;
    if (
      Math.abs(this.x) +
        Math.abs(this.x2) +
        Math.abs(this.y) +
        Math.abs(this.y2) <
      0.01
    )
      this.reset();
    turn(x - this.x - this.x2, y - this.y - this.y2);
  }
}

export async function lockMouse(canvas: HTMLCanvasElement) {
  try {
    await canvas.requestPointerLock({ unadjustedMovement: true });
  } catch (error) {
    if (
      !(error instanceof TypeError) &&
      !(error instanceof DOMException && error.name === 'NotSupportedError')
    )
      throw error;
    await canvas.requestPointerLock();
  }
}
