import { WORLD_HEIGHT, WORLD_WIDTH } from '../data/townMap';

export class Camera {
  x = 0;
  y = 0;
  viewW = 1280;
  viewH = 720;
  worldW = WORLD_WIDTH;
  worldH = WORLD_HEIGHT;

  setWorldSize(w: number, h: number): void {
    this.worldW = w;
    this.worldH = h;
    this.clamp();
  }

  resize(w: number, h: number): void {
    this.viewW = Math.max(320, w);
    this.viewH = Math.max(240, h);
    this.clamp();
  }

  snapTo(targetX: number, targetY: number): void {
    this.x = targetX - this.viewW / 2;
    this.y = targetY - this.viewH / 2;
    this.clamp();
  }

  follow(targetX: number, targetY: number, dt: number): void {
    const goalX = targetX - this.viewW / 2;
    const goalY = targetY - this.viewH / 2;
    const t = 1 - Math.exp(-8.5 * dt);
    this.x += (goalX - this.x) * t;
    this.y += (goalY - this.y) * t;
    this.clamp();
  }

  private clamp(): void {
    if (this.worldW <= this.viewW) {
      this.x = (this.worldW - this.viewW) / 2;
    } else {
      const maxX = this.worldW - this.viewW;
      this.x = Math.max(0, Math.min(maxX, this.x));
    }
    if (this.worldH <= this.viewH) {
      this.y = (this.worldH - this.viewH) / 2;
    } else {
      const maxY = this.worldH - this.viewH;
      this.y = Math.max(0, Math.min(maxY, this.y));
    }
  }
}
