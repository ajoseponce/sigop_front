import { AuthService } from '../../core/services/auth.service';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { forkJoin } from 'rxjs';
import { ApiService } from '../../core/services/api.service';

type Catalogo = { id: number; nombre: string; legajo?: string | null };
type FiltrosConsumo = { fecha: string; interno: string; choferId: number | null; puntoCargaId: number | null };

@Component({
  selector: 'app-combustible',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, MatButtonModule, MatFormFieldModule, MatIconModule,
    MatInputModule, MatSelectModule, MatSnackBarModule, MatTableModule, MatTooltipModule, DatePipe, DecimalPipe],
  templateUrl: './combustible.component.html',
  styleUrls: ['./combustible.component.scss'],
})
export class CombustibleComponent implements OnInit {
  private auth = inject(AuthService);
  private readonly soloConsulta = computed(() => this.auth.tieneRol('COMBUSTIBLE'));
  readonly puedeEditar = computed(() => !this.soloConsulta() && (this.auth.esAdmin() || this.auth.tieneRol('SUPERVISOR')));
  readonly puedeEliminar = computed(() => !this.soloConsulta() && this.auth.esAdmin());

  private api = inject(ApiService);
  private fb = inject(FormBuilder);
  private snack = inject(MatSnackBar);

  consumos = signal<any[]>([]);
  choferes = signal<Catalogo[]>([]);
  puntosCarga = signal<Catalogo[]>([]);
  filtros = signal<FiltrosConsumo>({ fecha: '', interno: '', choferId: null, puntoCargaId: null });
  estadoChofer = signal<'idle' | 'buscando' | 'encontrado' | 'no-encontrado'>('idle');
  cargando = signal(false);
  modalOpen = signal(false);
  editando = signal<any | null>(null);
  readonly columnas = computed(() => ['fecha', 'hora', 'interno', 'kms', 'chofer', 'litros', 'puntoCarga', ...(this.puedeEditar() ? ['acciones'] : [])]);

  filtrosForm = this.fb.group({
    fecha: [''],
    interno: [''],
    choferId: [null as number | null],
    puntoCargaId: [null as number | null],
  });

  consumosFiltrados = computed(() => {
    const filtros = this.filtros();
    const interno = filtros.interno.trim();
    return this.consumos().filter(consumo => {
      const fecha = String(consumo.fecha).slice(0, 10);
      const coincideFecha = !filtros.fecha || fecha === filtros.fecha;
      const coincideInterno = !interno || String(consumo.interno).includes(interno);
      const coincideChofer = !filtros.choferId || (consumo.choferId ?? consumo.chofer?.id) === filtros.choferId;
      const coincidePunto = !filtros.puntoCargaId || (consumo.puntoCargaId ?? consumo.puntoCarga?.id) === filtros.puntoCargaId;
      return coincideFecha && coincideInterno && coincideChofer && coincidePunto;
    });
  });

  form = this.fb.group({
    fecha: [this.hoy(), Validators.required],
    hora: ['', [Validators.required, Validators.pattern(/^([01]\d|2[0-3]):[0-5]\d$/)]],
    choferLegajo: ['', [Validators.required, Validators.pattern(/^\d{1,5}$/)]],
    choferNombre: [{ value: '', disabled: true }],
    litros: [null as number | null, [Validators.required, Validators.min(0.01)]],
    puntoCargaId: [null as number | null, Validators.required],
    interno: ['', [Validators.required, Validators.pattern(/^\d{1,3}$/)]],
    kms: [null as number | null, [Validators.min(0), Validators.pattern(/^\d+$/)]],
  });

  ngOnInit() {
    this.filtrosForm.valueChanges.subscribe(valores => {
      this.filtros.set({
        fecha: valores.fecha ?? '',
        interno: valores.interno?.replace(/\D/g, '').slice(0, 3) ?? '',
        choferId: valores.choferId ?? null,
        puntoCargaId: valores.puntoCargaId ?? null,
      });
    });
    this.cargarTodo();
  }

  limpiarFiltros() { this.filtrosForm.reset({ fecha: '', interno: '', choferId: null, puntoCargaId: null }); }

  cargarTodo() {
    this.cargando.set(true);
    forkJoin({
      consumos: this.api.get<any[]>('combustible/consumos'),
      choferes: this.api.get<Catalogo[]>('combustible/choferes'),
      puntos: this.api.get<Catalogo[]>('combustible/puntos-carga'),
    }).subscribe({
      next: ({ consumos, choferes, puntos }) => {
        this.consumos.set(consumos); this.choferes.set(choferes); this.puntosCarga.set(puntos); this.cargando.set(false);
      },
      error: () => { this.cargando.set(false); this.snack.open('No se pudieron cargar los consumos', 'Cerrar', { duration: 4000 }); },
    });
  }

  abrirModal(consumo?: any) {
    if (!this.puedeEditar()) return;
    this.editando.set(consumo ?? null);
    this.form.reset({ fecha: consumo ? String(consumo.fecha).slice(0, 10) : this.hoy(), hora: consumo?.hora ?? '',
      choferLegajo: consumo?.choferLegajo ?? consumo?.chofer?.legajo ?? '', choferNombre: consumo?.chofer?.nombre ?? '',
      litros: consumo ? Number(consumo.litros) : null, puntoCargaId: consumo?.puntoCargaId ?? null,
      interno: consumo ? String(consumo.interno) : '', kms: consumo?.kms ?? null });
    this.estadoChofer.set(consumo?.chofer ? 'encontrado' : consumo?.choferLegajo ? 'no-encontrado' : 'idle');
    this.modalOpen.set(true);
  }
  cerrarModal() { this.modalOpen.set(false); this.editando.set(null); }

  limitarInterno(event: Event) {
    const input = event.target as HTMLInputElement;
    const limpio = input.value.replace(/\D/g, '').slice(0, 3);
    input.value = limpio;
    this.form.controls.interno.setValue(limpio);
  }

  buscarChoferPorLegajo(event: Event) {
    const input = event.target as HTMLInputElement;
    const legajo = input.value.replace(/\D/g, '').slice(0, 5);
    input.value = legajo;
    this.form.controls.choferLegajo.setValue(legajo);
    this.form.controls.choferNombre.setValue('');
    if (legajo.length === 0) { this.estadoChofer.set('idle'); return; }
    this.estadoChofer.set('buscando');
    this.api.get<any>(`combustible/choferes/legajo/${legajo}`).subscribe({
      next: chofer => {
        if (this.form.controls.choferLegajo.value !== legajo) return;
        this.form.controls.choferNombre.setValue(chofer.nombre);
        this.estadoChofer.set('encontrado');
      },
      error: () => {
        if (this.form.controls.choferLegajo.value !== legajo) return;
        this.form.controls.choferNombre.setValue('');
        this.estadoChofer.set('no-encontrado');
      },
    });
  }

  guardar() {
    if (!this.puedeEditar()) return;
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const raw = this.form.getRawValue();
    const body = { fecha: raw.fecha!, hora: raw.hora!, choferLegajo: raw.choferLegajo!, litros: Number(raw.litros),
      puntoCargaId: Number(raw.puntoCargaId), interno: Number(raw.interno),
      ...(raw.kms !== null ? { kms: Number(raw.kms) } : {}) };
    const op = this.editando()
      ? this.api.put(`combustible/consumos/${this.editando().id}`, body)
      : this.api.post('combustible/consumos', body);
    op.subscribe({
      next: () => { this.snack.open(this.editando() ? 'Consumo actualizado' : 'Consumo registrado', '', { duration: 3000 }); this.cerrarModal(); this.cargarTodo(); },
      error: err => this.snack.open(err?.error?.message ?? 'No se pudo guardar', 'Cerrar', { duration: 4000 }),
    });
  }

  eliminar(consumo: any) {
    if (!this.puedeEliminar()) return;
    if (!confirm(`¿Eliminar el consumo del interno ${consumo.interno}?`)) return;
    this.api.delete(`combustible/consumos/${consumo.id}`).subscribe({
      next: () => { this.snack.open('Consumo eliminado', '', { duration: 3000 }); this.cargarTodo(); },
      error: err => this.snack.open(err?.error?.message ?? 'No se pudo eliminar', 'Cerrar', { duration: 4000 }),
    });
  }

  private hoy() {
    const ahora = new Date();
    return `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}-${String(ahora.getDate()).padStart(2, '0')}`;
  }
}
