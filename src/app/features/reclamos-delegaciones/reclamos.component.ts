import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, TemplateRef, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { Subscription, catchError, forkJoin, of } from 'rxjs';
import { PuntoReclamo, ReclamoMapaComponent } from './reclamo-mapa.component';
import { DELEGACIONES } from './delegaciones.data';

const TIPOS = ['Poda', 'Iluminación', 'Mantenimiento de calle', 'Mantenimiento de plaza', 'Contenedor de basura', 'Reductor de velocidad', 'Bacheo', 'Otro'];
type Estado = 'SOLICITADO' | 'VISTO' | 'EN_PROCESO' | 'RESUELTO' | 'VALIDADO';
interface Historial { id: number; estado: Estado; observacion: string | null; createdAt: string; usuario: { perfil: { nombre: string; apellido: string } | null }; }
interface Reclamo { id: number; delegacion: string; barrio: string; tipo: string; detalle: string; estado: Estado; createdAt: string; historial: Historial[]; latitud: number | null; longitud: number | null; fotos: { id: number }[]; }

@Component({ selector: 'app-reclamos-delegaciones', standalone: true, imports: [CommonModule, FormsModule, MatButtonModule, MatDialogModule, MatIconModule, MatSnackBarModule, ReclamoMapaComponent], templateUrl: './reclamos.component.html', styleUrl: './reclamos.component.scss' })
export class ReclamosComponent implements OnInit, OnDestroy {
  private api = inject(ApiService); private snack = inject(MatSnackBar); private auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  readonly delegaciones = DELEGACIONES; readonly tipos = TIPOS;
  delegacion = ''; barrio = ''; tipo = ''; detalle = ''; guardando = false; modalAbierto = false; cargando = false;
  reclamos: Reclamo[] = []; busqueda = '';
  reclamoGestion: Reclamo | null = null; observacionEstado = ''; gestionando = false; validando = false; soloSeguimiento = false;
  punto: PuntoReclamo | null = null;
  mapaAbierto = false;
  buscandoGps = false;
  private solicitudGps = 0;
  fotos: { archivo: File; url: string }[] = [];
  fotosGuardadas: (string | null)[] = [];
  cargandoFotos = false;
  private cargaFotos?: Subscription;
  readonly maxFotos = 3;
  readonly formatosFoto = 'image/jpeg,image/png,image/webp';

  readonly etiquetas: Record<Estado, string> = { SOLICITADO: 'Solicitado', VISTO: 'Visto', EN_PROCESO: 'En proceso', RESUELTO: 'Terminado', VALIDADO: 'Validado' };
  get esOperadorDelegacion(): boolean { return !this.auth.tieneRol('ADMIN_RECLAMOS') && this.auth.tieneRol('DELEGACION_RECLAMOS'); }
  get puedeValidar(): boolean { return this.esOperadorDelegacion || this.auth.tieneRol('ADMIN_RECLAMOS'); }
  get esAdmin(): boolean { return this.auth.tieneRol('ADMIN') || this.auth.tieneRol('ADMIN_RECLAMOS'); }
  get delegacionAsignada(): string { return this.auth.usuario()?.perfil?.delegacion ?? ''; }
  get barrios(): string[] { return this.delegaciones.find(d => d.nombre === this.delegacion)?.barrios ?? []; }
  get reclamosFiltrados(): Reclamo[] { const texto = this.busqueda.trim().toLocaleLowerCase('es-AR'); return !texto ? this.reclamos : this.reclamos.filter(r => [r.delegacion, r.barrio, r.tipo, r.detalle, this.etiqueta(r.estado)].join(' ').toLocaleLowerCase('es-AR').includes(texto)); }
  get proximoEstado(): Estado | null { return this.reclamoGestion ? this.siguienteEstado(this.reclamoGestion) : null; }
  get requiereObservacion(): boolean { return this.validando || this.proximoEstado === 'EN_PROCESO'; }
  ngOnInit(): void { this.cargar(); }
  etiqueta(estado: Estado): string { return this.etiquetas[estado]; }
  siguienteEstado(reclamo: Reclamo): Estado | null { return ({ SOLICITADO: 'VISTO', VISTO: 'EN_PROCESO', EN_PROCESO: 'RESUELTO', RESUELTO: null, VALIDADO: null } as Record<Estado, Estado | null>)[reclamo.estado]; }
  cambiarDelegacion(): void { this.barrio = ''; }
  guardar(): void {
    if (this.guardando || this.buscandoGps || !this.delegacion || !this.barrio || !this.tipo || !this.detalle.trim() || !this.punto) return;
    const body = new FormData();
    body.append('delegacion', this.delegacion);
    body.append('barrio', this.barrio);
    body.append('tipo', this.tipo);
    body.append('detalle', this.detalle.trim());
    body.append('latitud', String(this.punto.latitud));
    body.append('longitud', String(this.punto.longitud));
    for (const foto of this.fotos) body.append('fotos', foto.archivo);

    this.guardando = true;
    this.api.post('reclamos-delegaciones', body).subscribe({
      next: () => {
        this.snack.open('Reclamo registrado como solicitado', 'Cerrar', { duration: 3500 });
        this.limpiar();
        this.modalAbierto = false;
        this.guardando = false;
        this.cargar();
      },
      error: (e: { status?: number; error?: { message?: string | string[] } }) => {
        const mensaje = e.error?.message;
        this.avisar(e.status === 413
          ? 'Las fotos superan el tamaño admitido. Probá con archivos más livianos.'
          : typeof mensaje === 'string' ? mensaje : 'No se pudo registrar el reclamo');
        this.guardando = false;
      },
    });
  }

  abrirModal(): void { this.limpiar(); this.delegacion = this.delegacionAsignada; this.modalAbierto = true; }
  cerrarModal(): void {
    if (this.guardando) return;
    this.modalAbierto = false;
    this.limpiar();
  }

  tomarGps(): void {
    if (!window.isSecureContext || !navigator.geolocation) {
      this.avisar('El GPS necesita una conexión segura y un navegador compatible. Podés elegir el punto en el mapa.');
      return;
    }

    const solicitud = ++this.solicitudGps;
    this.buscandoGps = true;
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (solicitud !== this.solicitudGps) return;
      this.seleccionarPunto({ latitud: coords.latitude, longitud: coords.longitude });
      this.mapaAbierto = false;
    }, error => {
      if (solicitud !== this.solicitudGps) return;
      this.buscandoGps = false;
      this.avisar(error.code === 1
        ? 'El navegador no tiene permiso para usar tu ubicación. Podés elegir el punto en el mapa.'
        : 'No se pudo obtener tu ubicación. Podés reintentar o elegir el punto en el mapa.');
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
  }

  seleccionarPunto(punto: PuntoReclamo): void {
    ++this.solicitudGps;
    this.buscandoGps = false;
    this.punto = punto;
  }

  agregarFoto(input: HTMLInputElement): void {
    const archivo = input.files?.item(0);
    input.value = '';
    if (!archivo || this.guardando || this.fotos.length >= this.maxFotos) return;
    if (!/\.(jpe?g|png|webp)$/i.test(archivo.name) || !this.formatosFoto.split(',').includes(archivo.type)) {
      this.avisar('Elegí una foto en formato JPG, PNG o WebP.');
      return;
    }
    if (archivo.size === 0 || archivo.size > 5 * 1024 * 1024) {
      this.avisar('Cada foto debe tener contenido y pesar hasta 5 MB.');
      return;
    }
    this.fotos.push({ archivo, url: URL.createObjectURL(archivo) });
  }

  quitarFoto(indice: number): void {
    const [foto] = this.fotos.splice(indice, 1);
    if (foto) URL.revokeObjectURL(foto.url);
  }

  abrirGestion(reclamo: Reclamo, validar = false): void {
    this.verSeguimiento(reclamo);
    this.validando = validar;
    this.soloSeguimiento = false;
    this.observacionEstado = '';
  }

  verSeguimiento(reclamo: Reclamo): void {
    this.reclamoGestion = reclamo;
    this.soloSeguimiento = true;
    this.cargarFotosGuardadas(reclamo);
  }

  verFotos(reclamo: Reclamo, galeria: TemplateRef<{ $implicit: Reclamo }>): void {
    this.cargarFotosGuardadas(reclamo);
    this.dialog.open(galeria, { data: reclamo, width: '720px', maxWidth: '94vw' })
      .afterClosed().subscribe(() => this.limpiarFotosGuardadas());
  }

  private cargarFotosGuardadas(reclamo: Reclamo): void {
    this.limpiarFotosGuardadas();
    if (!reclamo.fotos?.length) return;
    this.cargandoFotos = true;
    this.cargaFotos = forkJoin(reclamo.fotos.map(foto =>
      this.api.getBlob(`reclamos-delegaciones/${reclamo.id}/fotos/${foto.id}`)
        .pipe(catchError(() => of(null))),
    )).subscribe(fotos => {
      this.fotosGuardadas = fotos.map(foto => foto ? URL.createObjectURL(foto) : null);
      this.cargandoFotos = false;
    });
  }

  cerrarGestion(): void {
    if (this.gestionando) return;
    this.reclamoGestion = null;
    this.soloSeguimiento = false;
    this.limpiarFotosGuardadas();
  }

  urlMapa(reclamo: Reclamo): string {
    const { latitud, longitud } = reclamo;
    const punto = encodeURIComponent(`${latitud},${longitud}`);
    return `https://www.google.com/maps/search/?api=1&query=${punto}`;
  }

  ngOnDestroy(): void {
    this.limpiar();
    this.limpiarFotosGuardadas();
  }

  private avisar(mensaje: string): void {
    this.snack.open(mensaje, 'Cerrar', { duration: 5000 });
  }

  private limpiarFotosGuardadas(): void {
    this.cargaFotos?.unsubscribe();
    for (const url of this.fotosGuardadas) if (url) URL.revokeObjectURL(url);
    this.fotosGuardadas = [];
    this.cargandoFotos = false;
  }

  guardarEstado(): void {
    if (!this.reclamoGestion || (!this.validando && !this.proximoEstado) || (this.requiereObservacion && !this.observacionEstado.trim())) return;
    this.gestionando = true;
    const ruta = this.validando ? `reclamos-delegaciones/${this.reclamoGestion.id}/validar` : `reclamos-delegaciones/${this.reclamoGestion.id}/estado`;
    const body = this.validando ? { observacion: this.observacionEstado.trim() } : { estado: this.proximoEstado, observacion: this.observacionEstado.trim() || undefined };
    this.api.patch(ruta, body).subscribe({ next: () => { this.snack.open(`Reclamo marcado como ${this.etiqueta(this.validando ? 'VALIDADO' : this.proximoEstado!)}`, 'Cerrar', { duration: 3500 }); this.gestionando = false; this.cerrarGestion(); this.cargar(); }, error: (e: { error?: { message?: string } }) => { this.snack.open(e?.error?.message || 'No se pudo actualizar el estado', 'Cerrar', { duration: 4000 }); this.gestionando = false; } });
  }
  private limpiar(): void {
    this.delegacion = '';
    this.barrio = '';
    this.tipo = '';
    this.detalle = '';
    this.punto = null;
    this.mapaAbierto = false;
    this.buscandoGps = false;
    ++this.solicitudGps;
    for (const foto of this.fotos) URL.revokeObjectURL(foto.url);
    this.fotos = [];
  }
  cargar(): void { this.cargando = true; this.api.get<Reclamo[]>('reclamos-delegaciones').subscribe({ next: r => { this.reclamos = r; this.cargando = false; }, error: () => { this.cargando = false; this.snack.open('No se pudieron cargar los reclamos', 'Cerrar', { duration: 3500 }); } }); }
}
