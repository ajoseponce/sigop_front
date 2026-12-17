import { Component, input, output, computed, signal } from '@angular/core';

export interface PuntoReclamo {
  latitud: number;
  longitud: number;
}

const POSADAS: PuntoReclamo = { latitud: -27.400, longitud: -55.930 };
const LADO = 256;

@Component({
  selector: 'app-reclamo-mapa',
  standalone: true,
  template: `
    <p class="instruccion" id="instruccion-mapa">
      Arrastrá para mover el mapa y tocá el lugar del reclamo.
      Con el teclado, usá las flechas y presioná Enter para seleccionar el centro.
    </p>
    <div class="mapa" tabindex="0" role="group" aria-label="Mapa para ubicar el reclamo"
      aria-describedby="instruccion-mapa"
      (pointerdown)="iniciar($event)" (pointerup)="terminar($event)"
      (pointercancel)="inicio = null" (keydown)="navegar($event)">
      @for (tile of mosaicos(); track tile.url) {
        <img [src]="tile.url" alt="" draggable="false"
          referrerpolicy="strict-origin-when-cross-origin"
          [style.left]="'calc(50% + ' + tile.x + 'px)'"
          [style.top]="'calc(50% + ' + tile.y + 'px)'">
      }
      @if (elegido(); as punto) {
        <span class="marcador" aria-hidden="true"
          [style.left]="'calc(50% + ' + punto.x + 'px)'"
          [style.top]="'calc(50% + ' + punto.y + 'px)'"></span>
      }
      <span class="centro" aria-hidden="true">+</span>
      <div class="zoom" (pointerdown)="$event.stopPropagation()">
        <button type="button" aria-label="Acercar" [disabled]="zoom() >= 19" (click)="zoom.set(zoom() + 1)">+</button>
        <button type="button" aria-label="Alejar" [disabled]="zoom() <= 4" (click)="zoom.set(zoom() - 1)">−</button>
      </div>
      <a class="atribucion" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener"
        (pointerdown)="$event.stopPropagation()">© OpenStreetMap</a>
    </div>
  `,
  styles: [`
    :host { display: block; max-width: 500px; }
    .instruccion { font-size: 13px; color: #475569; }
    .mapa { position: relative; height: 300px; overflow: hidden; border-radius: 8px;
      background: #e2e8f0; touch-action: none; cursor: grab; }
    .mapa:active { cursor: grabbing; }
    img { position: absolute; width: 256px; height: 256px; pointer-events: none; }
    .marcador, .centro { position: absolute; transform: translate(-50%, -50%); pointer-events: none; }
    .marcador { width: 16px; height: 16px; border-radius: 50%; background: #be185d;
      border: 2px solid white; box-shadow: 0 1px 4px #334155; }
    .centro { top: 50%; left: 50%; font-size: 21px; font-weight: bold; color: #172036;
      text-shadow: 0 0 3px white; }
    .zoom { position: absolute; top: 8px; left: 8px; display: grid; gap: 3px; }
    .zoom button { width: 36px; height: 36px; background: white; border-radius: 5px;
      border: 1px solid #94a3b8; cursor: pointer; font-size: 20px; }
    .atribucion { position: absolute; bottom: 0; right: 0; padding: 2px 5px;
      background: white; color: #075985; font-size: 11px; }
  `],
})
export class ReclamoMapaComponent {
  readonly punto = input<PuntoReclamo | null>(null);
  readonly seleccionado = output<PuntoReclamo>();
  readonly zoom = signal(13);
  private readonly centroManual = signal<PuntoReclamo | null>(null);
  private readonly centro = computed(() => this.centroManual() ?? this.punto() ?? POSADAS);
  private readonly origen = computed(() => this.proyectar(this.centro()));
  inicio: { x: number; y: number } | null = null;

  readonly elegido = computed(() => {
    const punto = this.punto();
    if (!punto) return null;
    const { x, y } = this.proyectar(punto);
    return { x: x - this.origen().x, y: y - this.origen().y };
  });

  readonly mosaicos = computed(() => {
    const origen = this.origen();
    const columna = Math.floor(origen.x / LADO);
    const fila = Math.floor(origen.y / LADO);
    const dimension = 2 ** this.zoom();
    const tiles: { x: number; y: number; url: string }[] = [];
    for (let y = fila - 1; y <= fila + 1; y++) {
      if (y < 0 || y >= dimension) continue;
      for (let x = columna - 1; x <= columna + 1; x++) {
        const columnaNormalizada = (x + dimension) % dimension;
        tiles.push({
          x: x * LADO - origen.x,
          y: y * LADO - origen.y,
          url: `https://tile.openstreetmap.org/${this.zoom()}/${columnaNormalizada}/${y}.png`,
        });
      }
    }
    return tiles;
  });

  iniciar(event: PointerEvent): void {
    if (!event.isPrimary || event.button !== 0) return;
    this.inicio = { x: event.clientX, y: event.clientY };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  terminar(event: PointerEvent): void {
    if (!event.isPrimary || !this.inicio) return;
    const dx = event.clientX - this.inicio.x;
    const dy = event.clientY - this.inicio.y;
    this.inicio = null;
    if (Math.hypot(dx, dy) > 6) {
      this.centroManual.set(this.desplazar(-dx, -dy));
      return;
    }
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.seleccionar(this.desplazar(event.clientX - rect.left - rect.width / 2, event.clientY - rect.top - rect.height / 2));
  }

  navegar(event: KeyboardEvent): void {
    if (event.target !== event.currentTarget) return;
    const movimientos: Record<string, [number, number]> = {
      ArrowLeft: [-100, 0], ArrowRight: [100, 0], ArrowUp: [0, -100], ArrowDown: [0, 100],
    };
    if (event.key === 'Enter') {
      event.preventDefault();
      this.seleccionar(this.centro());
    } else if (movimientos[event.key]) {
      event.preventDefault();
      this.centroManual.set(this.desplazar(...movimientos[event.key]));
    }
  }

  private seleccionar(punto: PuntoReclamo): void {
    this.centroManual.set(punto);
    this.seleccionado.emit(punto);
  }

  private proyectar(punto: PuntoReclamo): { x: number; y: number } {
    const escala = LADO * 2 ** this.zoom();
    const latitud = Math.max(-85.05112878, Math.min(85.05112878, punto.latitud));
    const mercator = Math.asinh(Math.tan(latitud * Math.PI / 180));
    return { x: (punto.longitud + 180) / 360 * escala, y: (1 - mercator / Math.PI) / 2 * escala };
  }

  private desplazar(dx: number, dy: number): PuntoReclamo {
    const escala = LADO * 2 ** this.zoom();
    const { x, y } = this.origen();
    const posicionX = ((x + dx) % escala + escala) % escala;
    const posicionY = Math.max(0, Math.min(escala, y + dy));
    return {
      latitud: Math.atan(Math.sinh(Math.PI * (1 - 2 * posicionY / escala))) * 180 / Math.PI,
      longitud: posicionX / escala * 360 - 180,
    };
  }
}
