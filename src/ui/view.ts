// The camera over the side-on lagoon: zoom, pan and screen/tile conversion.
import { H, SUB, SURFACE, W } from '../sim/constants';
import { idx, inside } from '../sim/grid';

/** Pixels per tile at zoom 1. */
export const TILE = 16;

export class Camera {
  zoom = 1;
  /** World pixel at the top-left of the canvas. */
  x = 0;
  y = 0;
  width = 800;
  height = 600;

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.clamp();
  }

  /** Zoom so the water column (surface to just below the deepest floor) fills the height. */
  fit(deepest = H - 6): void {
    const rows = deepest + 3 - (SURFACE - 2);
    this.zoom = Math.max(0.5, Math.min(2.5, this.height / (rows * TILE)));
    this.zoom = Math.max(this.zoom, Math.min(2.5, this.width / (W * TILE)));
    this.x = 0;
    this.y = (SURFACE - 2) * TILE;
    this.clamp();
  }

  get scale(): number {
    return this.zoom;
  }

  clamp(): void {
    const maxX = Math.max(0, W * TILE - this.width / this.zoom);
    const maxY = Math.max(0, H * TILE - this.height / this.zoom);
    this.x = Math.min(maxX, Math.max(0, this.x));
    this.y = Math.min(maxY, Math.max(0, this.y));
  }

  zoomAt(factor: number, sx: number, sy: number): void {
    const wx = this.x + sx / this.zoom;
    const wy = this.y + sy / this.zoom;
    this.zoom = Math.min(3, Math.max(0.5, this.zoom * factor));
    this.x = wx - sx / this.zoom;
    this.y = wy - sy / this.zoom;
    this.clamp();
  }

  pan(dx: number, dy: number): void {
    this.x -= dx / this.zoom;
    this.y -= dy / this.zoom;
    this.clamp();
  }

  /** Screen position of a world pixel. */
  sx(px: number): number {
    return (px - this.x) * this.zoom;
  }

  sy(py: number): number {
    return (py - this.y) * this.zoom;
  }

  /** Screen position of a sim position in sub-tile units. */
  simX(x: number): number {
    return this.sx((x * TILE) / SUB);
  }

  simY(y: number): number {
    return this.sy((y * TILE) / SUB);
  }

  /** Tile under a screen point, or -1 outside the lagoon. */
  tileAt(sx: number, sy: number): number {
    const tx = Math.floor((this.x + sx / this.zoom) / TILE);
    const ty = Math.floor((this.y + sy / this.zoom) / TILE);
    return inside(tx, ty) ? idx(tx, ty) : -1;
  }

  /** Sim position (sub-tile units) under a screen point. */
  simAt(sx: number, sy: number): [number, number] {
    return [((this.x + sx / this.zoom) * SUB) / TILE, ((this.y + sy / this.zoom) * SUB) / TILE];
  }
}
