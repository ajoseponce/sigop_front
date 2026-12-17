import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/services/api.service';
import { PinReclamo, ReclamoMapaComponent } from './reclamo-mapa.component';

interface ReclamoUbicado {
  id: number;
  latitud: number;
  longitud: number;
  delegacion: string;
  barrio: string;
  tipo: string;
  detalle: string;
}

type ReclamoListado = Omit<ReclamoUbicado, 'latitud' | 'longitud'> & {
  latitud: number | null;
  longitud: number | null;
};

@Component({
  selector: 'app-mapa-reclamos',
  standalone: true,
  imports: [MatButtonModule, MatIconModule, RouterLink, ReclamoMapaComponent],
  template: `
    <header>
      <div>
        <h1>Mapa de reclamos</h1>
        @if (estado() === 'listo') {
          <p>{{ totalUbicados() }} de {{ reclamos().length }} reclamos con ubicación</p>
        }
      </div>
      <a mat-stroked-button routerLink="/reclamos-delegaciones/reclamos"><mat-icon>list</mat-icon>Ver listado</a>
    </header>
    @switch (estado()) {
      @case ('cargando') { <p role="status">Cargando reclamos…</p> }
      @case ('error') {
        <p role="alert">No se pudo cargar el mapa de reclamos.</p>
        <button mat-stroked-button type="button" (click)="cargar()">Reintentar</button>
      }
      @case ('listo') {
        @if (pines().length) {
          <app-reclamo-mapa [consulta]="true" [pines]="pines()" [pinActivo]="pinActivo()"
            (pinSeleccionado)="pinActivo.set($event)" />
          @if (seleccionados().length) {
            <section class="detalle" aria-label="Reclamos en el punto seleccionado">
              @for (reclamo of seleccionados(); track reclamo.id) {
                <article>
                  <h2>#{{ reclamo.id }} · {{ reclamo.tipo }}</h2>
                  <p class="barrio">{{ reclamo.delegacion }} · {{ reclamo.barrio }}</p>
                  <p>{{ reclamo.detalle }}</p>
                  <a mat-button [href]="urlMapa(reclamo)" target="_blank" rel="noopener">
                    <mat-icon>map</mat-icon>Abrir en Google Maps
                  </a>
                </article>
              }
            </section>
          }
        } @else {
          <p role="status">Todavía no hay reclamos con ubicación para mostrar en el mapa.</p>
        }
      }
    }
  `,
  styles: [`
    header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 16px; }
    h1 { margin: 0; font-size: 26px; font-weight: 800; color: #172036; }
    header p, .barrio { margin: 6px 0 0; color: #475569; }
    .detalle { display: grid; gap: 12px; margin-top: 16px; }
    article { border: 1px solid #e5e7eb; border-radius: 12px; padding: 14px; background: white; }
    article h2 { margin: 0; font-size: 17px; color: #172036; }
    article p { overflow-wrap: anywhere; white-space: pre-wrap; }
  `],
})
export class MapaReclamosComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly reclamos = signal<ReclamoListado[]>([]);
  readonly estado = signal<'cargando' | 'listo' | 'error'>('cargando');
  readonly pinActivo = signal<string | null>(null);
  private readonly grupos = computed(() => {
    const grupos = new Map<string, ReclamoUbicado[]>();
    for (const reclamo of this.reclamos()) {
      const { latitud, longitud } = reclamo;
      if (latitud == null || longitud == null) continue;
      const id = `${latitud},${longitud}`;
      const ubicado = { ...reclamo, latitud, longitud };
      const grupo = grupos.get(id);
      if (grupo) grupo.push(ubicado);
      else grupos.set(id, [ubicado]);
    }
    return grupos;
  });
  readonly seleccionados = computed(() => this.grupos().get(this.pinActivo() ?? '') ?? []);
  readonly totalUbicados = computed(() => this.pines().reduce((total, pin) => total + pin.cantidad, 0));
  readonly pines = computed<PinReclamo[]>(() => Array.from(this.grupos(), ([id, grupo]) => {
    const { latitud, longitud, barrio, tipo } = grupo[0];
    return {
      id, latitud, longitud, cantidad: grupo.length,
      etiqueta: grupo.length === 1 ? `Reclamo #${grupo[0].id}, ${tipo}, ${barrio}` : `${grupo.length} reclamos en este punto`,
    };
  }));

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.estado.set('cargando');
    this.api.get<ReclamoListado[]>('reclamos-delegaciones').subscribe({
      next: reclamos => {
        this.reclamos.set(reclamos);
        this.estado.set('listo');
      },
      error: () => this.estado.set('error'),
    });
  }

  urlMapa(punto: ReclamoUbicado): string {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${punto.latitud},${punto.longitud}`)}`;
  }
}
