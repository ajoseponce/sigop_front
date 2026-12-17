import { MatIconModule } from '@angular/material/icon';
import { Component, ElementRef, computed, effect, input, output, signal, viewChild } from '@angular/core';

export interface PuntoReclamo {
  latitud: number;
  longitud: number;
}

export interface PinReclamo extends PuntoReclamo {
  id: string;
  etiqueta: string;
  cantidad: number;
}

const POSADAS: PuntoReclamo = { latitud: -27.400, longitud: -55.930 };
const LADO = 256;

@Component({
  selector: 'app-reclamo-mapa',
  standalone: true,
  imports: [MatIconModule],
  host: { '[class.consulta]': 'consulta()' },
  template: `
    <p class="instruccion">
      @if (consulta()) {
        Arrastrá para mover el mapa y tocá un pin para ver el reclamo.
      } @else {
        Arrastrá para mover el mapa y tocá el lugar del reclamo.
        Con el teclado, usá las flechas y presioná Enter para seleccionar el centro.
      }
    </p>
    <div #visor class="mapa" [class.mapa-consulta]="consulta()" tabindex="0" role="group"
      [attr.aria-label]="consulta() ? 'Mapa de reclamos' : 'Mapa para ubicar el reclamo'"
      (pointerdown)="iniciar($event)" (pointerup)="terminar($event)"
      (pointercancel)="inicio = null" (keydown)="navegar($event)">
      @for (tile of mosaicos(); track tile.id) {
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
      @if (!consulta()) {
        <span class="centro" aria-hidden="true">+</span>
      }
      @for (pin of pinesVisibles(); track pin.id) {
        <button type="button" class="pin" [class.pin-activo]="pin.id === pinActivo()"
          [attr.aria-label]="pin.etiqueta" [attr.aria-pressed]="pin.id === pinActivo()"
          [style.left]="'calc(50% + ' + pin.x + 'px)'"
          [style.top]="'calc(50% + ' + pin.y + 'px)'"
          (pointerdown)="$event.stopPropagation()" (click)="pinSeleccionado.emit(pin.id)">
          <mat-icon aria-hidden="true">location_on</mat-icon>
          @if (pin.cantidad > 1) { <span aria-hidden="true">{{ pin.cantidad }}</span> }
        </button>
      }
      <div class="zoom" (pointerdown)="$event.stopPropagation()">
        <button type="button" aria-label="Acercar" [disabled]="zoom() >= 19" (click)="cambiarZoom(1)">+</button>
        <button type="button" aria-label="Alejar" [disabled]="zoom() <= (consulta() ? 1 : 4)" (click)="cambiarZoom(-1)">−</button>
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
    :host(.consulta) { max-width: none; }
    .mapa-consulta { height: clamp(320px, 56dvh, 650px); }
    .pin { position: absolute; transform: translate(-50%, -90%); display: flex; align-items: center;
      min-width: 36px; min-height: 36px; justify-content: center; color: #a51158; background: white;
      border: 1px solid #f3aacb; border-radius: 20px; box-shadow: 0 2px 5px #33415566; cursor: pointer; }
    .pin span { font-weight: 700; }
    .pin-activo { z-index: 1; color: white; background: #a51158; }
    .zoom, .atribucion { z-index: 2; }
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
  readonly consulta = input(false);
  readonly pines = input<PinReclamo[]>([]);
  readonly pinActivo = input<string | null>(null);
  readonly seleccionado = output<PuntoReclamo>();
  readonly pinSeleccionado = output<string>();

  private readonly visor = viewChild<ElementRef<HTMLElement>>('visor');
  private readonly tamano = signal({ ancho: 0, alto: 0 });
  private readonly centroManual = signal<PuntoReclamo | null>(null);
  private readonly zoomManual = signal<number | null>(null);
  private readonly encuadre = computed(() => this.calcularEncuadre());
  readonly zoom = computed(() => this.zoomManual() ?? this.encuadre().zoom);
  private readonly centro = computed(() => this.centroManual() ?? this.encuadre().centro);
  private readonly origen = computed(() => this.proyectar(this.centro()));
  inicio: { x: number; y: number } | null = null;

  constructor() {
    effect(onCleanup => {
      const elemento = this.visor()?.nativeElement;
      if (!elemento) return;
      const observer = new ResizeObserver(([entrada]) => {
        const { width, height } = entrada.contentRect;
        this.tamano.set({ ancho: width, alto: height });
      });
      observer.observe(elemento);
      onCleanup(() => observer.disconnect());
    });
  }

  cambiarZoom(cambio: number): void {
    this.centroManual.set(this.centro());
    this.zoomManual.set(this.zoom() + cambio);
  }

  readonly elegido = computed(() => {
    const punto = this.punto();
    return punto ? this.posicionEnMapa(punto) : null;
  });

  readonly pinesVisibles = computed(() => {
    const { ancho, alto } = this.tamano();
    return this.pines().map(pin => ({ ...pin, ...this.posicionEnMapa(pin) })).filter(pin =>
      Math.abs(pin.x) <= ancho / 2 && Math.abs(pin.y) <= alto / 2,
    );
  });

  readonly mosaicos = computed(() => {
    const { ancho, alto } = this.tamano();
    if (!ancho || !alto) return [];
    const origen = this.origen();
    const dimension = 2 ** this.zoom();
    const tiles: { id: string; x: number; y: number; url: string }[] = [];
    const primeraFila = Math.max(0, Math.floor((origen.y - alto / 2) / LADO));
    const ultimaFila = Math.min(dimension - 1, Math.floor((origen.y + alto / 2) / LADO));
    const primeraColumna = Math.floor((origen.x - ancho / 2) / LADO);
    const ultimaColumna = Math.floor((origen.x + ancho / 2) / LADO);
    for (let y = primeraFila; y <= ultimaFila; y++) {
      for (let x = primeraColumna; x <= ultimaColumna; x++) {
        const columnaNormalizada = ((x % dimension) + dimension) % dimension;
        tiles.push({
          id: `${this.zoom()}/${x}/${y}`,
          x: x * LADO - origen.x,
          y: y * LADO - origen.y,
          url: `https://tile.openstreetmap.org/${this.zoom()}/${columnaNormalizada}/${y}.png`,
        });
      }
    }
    return tiles;
  });

  private calcularEncuadre(): { centro: PuntoReclamo; zoom: number } {
    const pines = this.pines();
    if (!pines.length) return { centro: this.punto() ?? POSADAS, zoom: 13 };

    let oeste = Infinity;
    let este = -Infinity;
    let norte = Infinity;
    let sur = -Infinity;
    for (const pin of pines) {
      const { x, y } = this.proyectar(pin, 0);
      oeste = Math.min(oeste, x);
      este = Math.max(este, x);
      norte = Math.min(norte, y);
      sur = Math.max(sur, y);
    }
    const { ancho, alto } = this.tamano();
    const escala = Math.min(
      Math.max(1, ancho - 90) / Math.max(este - oeste, 0.00001),
      Math.max(1, alto - 100) / Math.max(sur - norte, 0.00001),
    );
    return {
      centro: this.desproyectar((oeste + este) / 2, (norte + sur) / 2, 0),
      zoom: Math.max(1, Math.min(16, Math.floor(Math.log2(escala)))),
    };
  }

  private posicionEnMapa(punto: PuntoReclamo): { x: number; y: number } {
    const escala = LADO * 2 ** this.zoom();
    const { x, y } = this.proyectar(punto);
    const dx = x - this.origen().x;
    return { x: ((dx + 1.5 * escala) % escala) - escala / 2, y: y - this.origen().y };
  }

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
    if (this.consulta()) return;
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.seleccionar(this.desplazar(event.clientX - rect.left - rect.width / 2, event.clientY - rect.top - rect.height / 2));
  }

  navegar(event: KeyboardEvent): void {
    if (event.target !== event.currentTarget) return;
    const movimientos: Record<string, [number, number]> = {
      ArrowLeft: [-100, 0], ArrowRight: [100, 0], ArrowUp: [0, -100], ArrowDown: [0, 100],
    };
    if (event.key === 'Enter' && !this.consulta()) {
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

  private proyectar(punto: PuntoReclamo, zoom = this.zoom()): { x: number; y: number } {
    const escala = LADO * 2 ** zoom;
    const latitud = Math.max(-85.05112878, Math.min(85.05112878, punto.latitud));
    const mercator = Math.asinh(Math.tan(latitud * Math.PI / 180));
    return { x: (punto.longitud + 180) / 360 * escala, y: (1 - mercator / Math.PI) / 2 * escala };
  }

  private desplazar(dx: number, dy: number): PuntoReclamo {
    const { x, y } = this.origen();
    return this.desproyectar(x + dx, y + dy, this.zoom());
  }

  private desproyectar(x: number, y: number, zoom: number): PuntoReclamo {
    const escala = LADO * 2 ** zoom;
    const posicionX = ((x % escala) + escala) % escala;
    const posicionY = Math.max(0, Math.min(escala, y));
    return {
      latitud: Math.atan(Math.sinh(Math.PI * (1 - 2 * posicionY / escala))) * 180 / Math.PI,
      longitud: posicionX / escala * 360 - 180,
    };
  }
}
