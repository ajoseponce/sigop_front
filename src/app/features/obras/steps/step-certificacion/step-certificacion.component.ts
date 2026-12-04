import { CommonModule, registerLocaleData } from '@angular/common';
import localeEsAr from '@angular/common/locales/es-AR';
import { Component, Input, OnChanges, OnDestroy, SimpleChanges, inject } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { FormArray, FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatIconModule } from '@angular/material/icon';
import { forkJoin, Observable, of, switchMap } from 'rxjs';
import { ApiService } from 'src/app/core/services/api.service';
import {
  AnexoIIIPdfData,
  AnexoIIPdfData,
  crearAnexoIIPdf,
  descargarAnexoIIPdf,
  crearAnexoIIIPdf,
  crearCertificacionPdf,
  crearCertificadoPdf,
  crearFojaPdf,
  crearReadecuacionPdf,
  descargarAnexoIIIPdf,
  descargarCertificacionPdf,
  descargarCertificadoPdf,
  descargarFojaPdf,
  descargarReadecuacionPdf,
  MedicionPdfData,
  ReadecuacionPdfData,
} from './certificado-pdf.util';

registerLocaleData(localeEsAr);

interface ItemObra {
  id: number;
  itemRef: string;
  nombre: string;
  unidad: string;
  cantidad: string;
  precioUnitario: string;
}

interface RubroObra {
  id: number;
  rubroRef: string;
  nombre: string;
  orden: number;
  items: ItemObra[];
}

interface ContratoObra {
  tipo: string;
  montoDelta?: string;
  montoAnticipo?: string | null;
  numeroContrato?: string;
  vigenciaDesde?: string;
  plazoObraDias?: number;
  decretoAdjudicacion?: string;
  decretoContrato?: string;
  tipoAprobacionAdjudicacion?: 'DECRETO' | 'RESOLUCION';
  tipoAprobacionContrato?: 'DECRETO' | 'RESOLUCION';
  responsableLegal?: { nombre?: string; apellido?: string } | null;
  responsableTecnico?: { nombre?: string; apellido?: string } | null;
  rubros: RubroObra[];
}

interface ObraCertificacion {
  nombre?: string;
  expediente?: string;
  anioEmision?: number;
  estado?: string;
  seccion?: string;
  parcela?: string;
  calles?: string;
  inspectorNombre?: string;
  localidad?: string;
  fechaInicio?: string;
  modalidadContratacion?: { nombre?: string } | null;
  tipoObra?: { nombre?: string } | null;
  referenciaContratacion?: string | null;
  empresa?: { razonSocial?: string; cuit?: string } | null;
  contratos?: ContratoObra[];
}

interface Certificado {
  id: number;
  numero: number;
  tipo: 'ANTICIPO_FINANCIERO' | 'OBRA';
  periodo: string | null;
  fojaId: number | null;
  estado: 'BORRADOR' | 'APROBADO' | 'ANULADO';
  numeroExpediente: string | null;
  fechaExpediente: string | null;
  referenciaExpediente: string | null;
  numeroOrdenPago: string | null;
  nomenclaturaExpediente: string | null;
  porcentajeAnticipoSnapshot: string;
  montoBruto: string | null;
  montoPostAnticipo?: string | null;
  deduccionAnticipo: string | null;
  deduccionFondoReparo: string | null;
  montoFinal: string | null;
  readecuacion: ReadecuacionGuardada | null;
  detalles: Array<{
    itemId: number;
    cantidadContratadaSnapshot: string;
    cantidadPeriodo: string;
    cantidadAcumulada: string;
    montoPeriodo: string;
  }>;
}

interface ReadecuacionGuardada {
  estado: 'BORRADOR' | 'APROBADO';
  estructura: { id: number; nombre: string };
  saltos: Array<{ orden: number; mesBase: string; mesCorte: string; fap: string; automatico: boolean }>;
  fapConsolidado: string;
  montoBase: string;
  deduccionAnticipo: string;
  montoNetoActualizar: string;
  montoNetoActualizado: string;
  incremento: string;
  porcentajeFondoReparo: string;
  deduccionFondoReparo: string;
  incrementoNetoPagar: string;
}

interface SaltoReadecuacion {
  orden: number;
  mesBase: string;
  mesCorte: string;
  fapCalculado: string | null;
  faltantes: string[];
  seleccionado: boolean;
  fap: string;
}

interface OpcionesReadecuacion {
  certificado: { id: number; numero: number; periodo: string; montoBase: string; deduccionAnticipo: string; montoNetoActualizar: string; porcentajeFondoReparo: string };
  estructuraId: number;
  estructuraNombre: string;
  estructuras: Array<{ id: number; nombre: string }>;
  saltos: Array<Omit<SaltoReadecuacion, 'seleccionado' | 'fap'>>;
  planilla: PlanillaFap | null;
  guardada: ReadecuacionGuardada | null;
}

interface PlanillaFap {
  mesBase: string;
  mesCorte: string;
  filas: Array<{
    insumo: string;
    indice: string | null;
    estructura: string;
    valorBase: string | null;
    valorCorte: string | null;
    variacion: string | null;
    factor: string | null;
  }>;
  fr: string;
  variacionTotal: string;
  fap: string;
}

interface Foja {
  id: number;
  numeroFoja: number;
  periodo: string;
  fechaMedicion: string;
  estado: string;
  certificadoId: number | null;
}

@Component({
  selector: 'app-step-certificacion',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, MatSnackBarModule, MatIconModule],
  templateUrl: './step-certificacion.component.html',
  styleUrl: './step-certificacion.component.scss',
})
export class StepCertificacionComponent implements OnChanges, OnDestroy {
  private readonly fb = inject(FormBuilder);
  private readonly api = inject(ApiService);
  private readonly snack = inject(MatSnackBar);
  private readonly sanitizer = inject(DomSanitizer);

  @Input() obraId: number | null = null;
  @Input() obra: ObraCertificacion | null = null;

  readonly form = this.fb.group({
    periodo: ['', Validators.required],
    fechaMedicion: ['', Validators.required],
    descripcion: [''],
    // El expediente suele ingresarse como "número/año" (por ejemplo, 34442/2026).
    // El año se obtiene de fechaExpediente antes de persistirlo, para no duplicarlo
    // en la nomenclatura del certificado.
    numeroExpediente: ['', [Validators.required, Validators.pattern(/^\d+(?:\/\d{4})?$/), Validators.maxLength(50)]],
    fechaExpediente: ['', Validators.required],
    referenciaExpediente: ['', [Validators.required, Validators.maxLength(255)]],
    items: this.fb.array([]),
  });

  rubros: RubroObra[] = [];
  certificados: Certificado[] = [];
  ordenesPago: Record<number, string> = {};
  guardandoOrdenPagoId: number | null = null;
  fojas: Foja[] = [];
  cargando = false;
  guardando = false;
  preparandoSiguiente = false;
  editandoCertificado: Certificado | null = null;
  vistaPreviaUrl: SafeResourceUrl | null = null;
  vistaPreviaTitulo = '';
  generandoVistaPrevia = false;
  cambiandoValidacionId: number | null = null;
  readecuacionCertificado: Certificado | null = null;
  opcionesReadecuacion: OpcionesReadecuacion | null = null;
  saltosReadecuacion: SaltoReadecuacion[] = [];
  cargandoReadecuacion = false;
  guardandoReadecuacion = false;
  eliminandoReadecuacion = false;
  private vistaPreviaObjectUrl: string | null = null;

  get proximoNumeroFoja(): number {
    return this.fojas.reduce((maximo, foja) => Math.max(maximo, foja.numeroFoja), 0) + 1;
  }

  get numeroFojaActual(): string {
    if (this.editandoCertificado) {
      const foja = this.fojas.find((item) => item.id === this.editandoCertificado?.fojaId);
      return String(foja?.numeroFoja ?? this.editandoCertificado.numero).padStart(2, '0');
    }
    return String(this.proximoNumeroFoja).padStart(2, '0');
  }

  puedeEditar(certificado: Certificado): boolean {
    const numeros = this.certificados
      .filter((item) => item.tipo === 'OBRA' && item.estado !== 'ANULADO')
      .map((item) => item.numero);
    return certificado.numero === Math.max(...numeros);
  }

  guardarOrdenPago(certificado: Certificado): void {
    if (!this.obraId || this.guardandoOrdenPagoId !== null) return;
    this.guardandoOrdenPagoId = certificado.id;
    const numeroOrdenPago = this.ordenesPago[certificado.id]?.trim() || null;
    this.api.put<Certificado>(`obras/${this.obraId}/certificados/${certificado.id}/orden-pago`, { numeroOrdenPago }).subscribe({
      next: actualizado => {
        this.certificados = this.certificados.map(item => item.id === actualizado.id ? actualizado : item);
        this.ordenesPago[actualizado.id] = actualizado.numeroOrdenPago ?? '';
        this.guardandoOrdenPagoId = null;
        this.snack.open('Orden de pago guardada', 'Cerrar', { duration: 3000 });
      },
      error: error => {
        this.guardandoOrdenPagoId = null;
        this.snack.open(error?.error?.message || 'No se pudo guardar la orden de pago', 'Cerrar', { duration: 4500 });
      },
    });
  }

  get items(): FormArray {
    return this.form.controls.items;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if ((changes['obraId'] || changes['obra']) && this.obraId && this.obra) {
      this.inicializarFechaActual();
      this.cargarDatos();
    }
  }

  anterior(itemId: number): number {
    return this.certificados
      .filter((cert) =>
        cert.tipo === 'OBRA'
        && cert.estado === 'APROBADO'
        && cert.id !== this.editandoCertificado?.id,
      )
      .flatMap((cert) => cert.detalles)
      .filter((detalle) => detalle.itemId === itemId)
      .reduce((total, detalle) => total + this.numero(detalle.cantidadPeriodo), 0);
  }

  actual(index: number): number {
    return this.numero(this.items.at(index)?.value);
  }

  acumulado(itemId: number, index: number): number {
    return this.anterior(itemId) + this.actual(index);
  }

  montoActual(item: ItemObra, index: number): number {
    return this.actual(index) * this.numero(item.precioUnitario);
  }

  indiceItem(itemId: number): number {
    return this.itemsContrato().findIndex((item) => item.id === itemId);
  }

  guardarYGenerar(): void {
    const medicionInvalida = this.form.controls.periodo.invalid || this.form.controls.fechaMedicion.invalid;
    if (!this.obraId || medicionInvalida || (!this.editandoCertificado && this.form.invalid) || this.rubros.length === 0) {
      this.form.markAllAsTouched();
      this.snack.open('Completá el período, los datos del expediente y las cantidades actuales', 'Cerrar', {
        duration: 4000,
      });
      return;
    }

    const items = this.itemsContrato();
    const excedido = items.find((item, index) =>
      this.acumulado(item.id, index) > this.numero(item.cantidad),
    );
    if (excedido) {
      this.snack.open(`El ítem ${excedido.itemRef} supera la cantidad contratada`, 'Cerrar', {
        duration: 4500,
      });
      return;
    }

    const periodo = `${this.form.controls.periodo.value}-01`;
    const payload = {
      periodo,
      fechaMedicion: this.form.controls.fechaMedicion.value,
      descripcion: this.form.controls.descripcion.value || undefined,
      detalles: items.map((item, index) => ({
        itemId: item.id,
        cantidadMedida: String(this.actual(index)),
      })),
    };

    this.guardando = true;
    const operacion$ = this.editandoCertificado
      ? this.api.put<Certificado>(
        `obras/${this.obraId}/certificados/${this.editandoCertificado.id}/medicion`,
        { periodo, detalles: payload.detalles },
      )
      : this.asegurarAnticipo().pipe(
      switchMap(() => this.api.post<Foja>(`obras/${this.obraId}/fojas`, payload)),
      switchMap((foja) =>
        this.api.post<Foja>(`obras/${this.obraId}/fojas/${foja.id}/aprobar`, {}),
      ),
      switchMap((foja) =>
        this.api.post<Certificado>(`obras/${this.obraId}/certificados`, {
          periodo,
          fojaId: foja.id,
          numeroExpediente: this.numeroExpedienteSinAnio(),
          fechaExpediente: this.form.controls.fechaExpediente.value,
          referenciaExpediente: this.form.controls.referenciaExpediente.value?.trim(),
        }),
      ),
      switchMap((certificado) =>
        this.api.post<Certificado>(
          `obras/${this.obraId}/certificados/${certificado.id}/aprobar`,
          {},
        ),
      ),
      );
    operacion$.subscribe({
      next: (certificado) => {
        this.guardando = false;
        this.snack.open(
          this.editandoCertificado
            ? `Foja N° ${certificado.numero} actualizada correctamente`
            : `Foja y certificado N° ${certificado.numero} generados correctamente`,
          'Cerrar',
          { duration: 4500 },
        );
        this.editandoCertificado = null;
        this.form.patchValue({
          descripcion: '',
          numeroExpediente: '',
          fechaExpediente: '',
          referenciaExpediente: '',
        });
        this.items.controls.forEach((control) => control.setValue(0));
        this.preparandoSiguiente = true;
        this.cargarDatos();
      },
      error: (error) => {
        this.guardando = false;
        this.snack.open(
          error?.error?.message || 'No se pudo generar la foja y el certificado',
          'Cerrar',
          { duration: 5500 },
        );
      },
    });
  }

  imprimirCertificado(certificado: Certificado): void {
    if (!this.estaValidado(certificado)) {
      this.mostrarDescargaBloqueada();
      return;
    }
    descargarCertificadoPdf(this.datosPdf(certificado));
  }

  imprimirFoja(certificado: Certificado): void {
    if (!this.estaValidado(certificado)) {
      this.mostrarDescargaBloqueada();
      return;
    }
    descargarFojaPdf(this.datosPdf(certificado));
  }

  imprimirCertificacion(certificado: Certificado): void {
    if (!this.estaValidado(certificado)) {
      this.mostrarDescargaBloqueada();
      return;
    }
    descargarCertificacionPdf(this.datosPdf(certificado));
  }

  imprimirAnexoIIIB(certificado: Certificado): void {
    if (!this.estaValidado(certificado)) {
      this.mostrarDescargaBloqueada();
      return;
    }
    descargarAnexoIIIPdf(this.datosAnexoIIIPdf(certificado));
  }

  descargarAnexoExcel(certificado: Certificado, anexo: 'anexo-i' | 'anexo-iii-b'): void {
    if (!this.obraId || !this.estaValidado(certificado)) {
      this.mostrarDescargaBloqueada();
      return;
    }
    this.api.getBlob(`obras/${this.obraId}/certificados/${certificado.id}/anexos/${anexo}/excel`).subscribe({
      next: (archivo) => {
        const enlace = document.createElement('a');
        const url = URL.createObjectURL(archivo);
        enlace.href = url;
        enlace.download = `${anexo}-certificado-${String(certificado.numero).padStart(2, '0')}.xlsx`;
        enlace.click();
        URL.revokeObjectURL(url);
      },
      error: (error) => this.snack.open(error?.error?.message || 'No se pudo generar el Excel', 'Cerrar', { duration: 4500 }),
    });
  }

  estaValidado(certificado: Certificado): boolean {
    return certificado.estado === 'APROBADO';
  }

  validarCertificado(certificado: Certificado): void {
    if (!this.obraId || this.cambiandoValidacionId !== null) return;
    this.cambiandoValidacionId = certificado.id;
    this.api.post<Certificado>(
      `obras/${this.obraId}/certificados/${certificado.id}/aprobar`,
      {},
    ).subscribe({
      next: () => {
        this.cambiandoValidacionId = null;
        this.snack.open(`Certificado N° ${certificado.numero} validado`, 'Cerrar', { duration: 3500 });
        this.cargarDatos();
      },
      error: (error) => {
        this.cambiandoValidacionId = null;
        this.snack.open(error?.error?.message || 'No se pudo validar el certificado', 'Cerrar', { duration: 4500 });
      },
    });
  }

  desvalidarCertificado(certificado: Certificado): void {
    if (!this.obraId || this.cambiandoValidacionId !== null) return;
    if (!confirm(`¿Desvalidar el certificado N° ${certificado.numero}? Se bloquearán sus descargas.`)) return;
    this.cambiandoValidacionId = certificado.id;
    this.api.post<Certificado>(
      `obras/${this.obraId}/certificados/${certificado.id}/desaprobar`,
      {},
    ).subscribe({
      next: () => {
        this.cambiandoValidacionId = null;
        this.snack.open(`Certificado N° ${certificado.numero} desvalidado`, 'Cerrar', { duration: 3500 });
        this.cargarDatos();
      },
      error: (error) => {
        this.cambiandoValidacionId = null;
        this.snack.open(error?.error?.message || 'No se pudo desvalidar el certificado', 'Cerrar', { duration: 4500 });
      },
    });
  }

  abrirReadecuacion(certificado: Certificado): void {
    if (!this.obraId) return;
    this.readecuacionCertificado = certificado;
    this.opcionesReadecuacion = null;
    this.saltosReadecuacion = [];
    this.cargandoReadecuacion = true;
    this.api.get<OpcionesReadecuacion>(`obras/${this.obraId}/certificados/${certificado.id}/readecuacion/opciones`).subscribe({
      next: (opciones) => {
        const guardados = new Map((opciones.guardada?.saltos ?? []).map((salto) => [salto.orden, salto]));
        this.opcionesReadecuacion = opciones;
        this.saltosReadecuacion = opciones.saltos.map((salto) => {
          const guardado = guardados.get(salto.orden);
          return {
            ...salto,
            // Una readecuación nueva debe consolidar todos los saltos mensuales.
            seleccionado: guardado ? true : !opciones.guardada,
            // Un valor automático se recalcula cuando aparecen índices que antes faltaban.
            // Los FAP cargados manualmente por el usuario se preservan.
            fap: guardado?.automatico && salto.fapCalculado !== null
              ? salto.fapCalculado
              : guardado?.fap ?? salto.fapCalculado ?? '',
          };
        });
        this.cargandoReadecuacion = false;
      },
      error: (error) => {
        this.cargandoReadecuacion = false;
        this.cerrarReadecuacion();
        this.snack.open(error?.error?.message || 'No se pudieron cargar los ajustes FAP', 'Cerrar', { duration: 5000 });
      },
    });
  }

  cerrarReadecuacion(): void {
    if (this.guardandoReadecuacion) return;
    this.readecuacionCertificado = null;
    this.opcionesReadecuacion = null;
    this.saltosReadecuacion = [];
  }

  guardarReadecuacionPrecio(): void {
    if (!this.obraId || !this.readecuacionCertificado || !this.opcionesReadecuacion) return;
    const seleccionados = this.saltosReadecuacion.filter((salto) => salto.seleccionado);
    if (seleccionados.length === 0) {
      this.snack.open('Seleccioná al menos un ajuste mensual', 'Cerrar', { duration: 3500 });
      return;
    }
    const meses = seleccionados.map((salto) => salto.mesCorte);
    if (new Set(meses).size !== meses.length) {
      this.snack.open('No podés seleccionar dos veces el mismo mes', 'Cerrar', { duration: 3500 });
      return;
    }
    const invalido = seleccionados.find((salto) => !salto.fap || this.numero(salto.fap) <= 0);
    if (invalido) {
      this.snack.open(`Ingresá el FAP del ajuste ${invalido.orden}`, 'Cerrar', { duration: 3500 });
      return;
    }
    this.guardandoReadecuacion = true;
    this.api.put<ReadecuacionGuardada>(
      `obras/${this.obraId}/certificados/${this.readecuacionCertificado.id}/readecuacion`,
      {
        estructuraId: this.opcionesReadecuacion.estructuraId,
        saltos: seleccionados.map((salto) => ({
          orden: salto.orden,
          mesBase: salto.mesBase,
          mesCorte: salto.mesCorte,
          // Los inputs type="number" entregan un number aunque el modelo lo tipa como string.
          // La API recibe el FAP como cadena decimal para conservar la precisión exacta.
          fap: String(salto.fap) === salto.fapCalculado ? undefined : String(salto.fap),
        })),
      },
    ).subscribe({
      next: () => {
        const numeroCertificado = this.readecuacionCertificado?.numero;
        this.guardandoReadecuacion = false;
        this.cerrarReadecuacion();
        this.snack.open(`Readecuación del certificado N° ${numeroCertificado} guardada`, 'Cerrar', { duration: 4000 });
        this.cargarDatos();
      },
      error: (error) => {
        this.guardandoReadecuacion = false;
        this.snack.open(error?.error?.message || 'No se pudo guardar la readecuación', 'Cerrar', { duration: 5000 });
      },
    });
  }

  eliminarReadecuacionPrecio(): void {
    if (!this.obraId || !this.readecuacionCertificado || !this.opcionesReadecuacion || this.eliminandoReadecuacion) return;
    if (!window.confirm(`¿Eliminar la readecuación del certificado N° ${this.readecuacionCertificado.numero}? El certificado básico no se eliminará.`)) return;
    this.eliminandoReadecuacion = true;
    this.api.delete<void>(`obras/${this.obraId}/certificados/${this.readecuacionCertificado.id}/readecuacion`).subscribe({
      next: () => {
        const numeroCertificado = this.readecuacionCertificado?.numero;
        this.eliminandoReadecuacion = false;
        this.cerrarReadecuacion();
        this.snack.open(`Readecuación del certificado N° ${numeroCertificado} eliminada`, 'Cerrar', { duration: 4000 });
        this.cargarDatos();
      },
      error: (error) => {
        this.eliminandoReadecuacion = false;
        this.snack.open(error?.error?.message || 'No se pudo eliminar la readecuación', 'Cerrar', { duration: 5000 });
      },
    });
  }

  cambiarMesReadecuacion(salto: SaltoReadecuacion, mesCorte: string): void {
    const opcion = this.opcionesReadecuacion?.saltos.find((item) => item.mesCorte === mesCorte);
    if (!opcion) return;
    salto.mesBase = opcion.mesBase;
    salto.mesCorte = opcion.mesCorte;
    salto.fapCalculado = opcion.fapCalculado;
    salto.faltantes = opcion.faltantes;
    salto.fap = opcion.fapCalculado ?? '';
  }

  fapConsolidadoVista(): number {
    const producto = this.saltosReadecuacion
      .filter((salto) => salto.seleccionado)
      .reduce((total, salto) => total * this.numero(salto.fap || 1), 1);
    return Math.round((producto + Number.EPSILON) * 10000) / 10000;
  }

  incrementoVista(): number {
    return this.redondearCentavos(
      this.numero(this.opcionesReadecuacion?.certificado.montoNetoActualizar)
        * (this.fapConsolidadoVista() - 1),
    );
  }

  fondoReparoVista(): number {
    return this.redondearCentavos(
      this.incrementoVista()
        * this.numero(this.opcionesReadecuacion?.certificado.porcentajeFondoReparo) / 100,
    );
  }

  incrementoNetoVista(): number {
    return this.redondearCentavos(this.incrementoVista() - this.fondoReparoVista());
  }

  async abrirVistaPrevia(
    tipo: 'foja' | 'certificado' | 'certificacion' | 'anexo-iii-b' | 'readecuacion',
    certificado: Certificado,
  ): Promise<void> {
    this.cerrarVistaPrevia();
    this.generandoVistaPrevia = true;
    try {
      const data = this.datosPdf(certificado);
      const doc = tipo === 'foja'
        ? await crearFojaPdf(data)
        : tipo === 'certificado'
          ? await crearCertificadoPdf(data)
          : tipo === 'certificacion'
            ? await crearCertificacionPdf(data)
          : tipo === 'anexo-iii-b'
            ? await crearAnexoIIIPdf(this.datosAnexoIIIPdf(certificado))
            : await crearReadecuacionPdf(this.datosReadecuacionPdf(certificado));
      this.vistaPreviaObjectUrl = URL.createObjectURL(doc.output('blob'));
      this.vistaPreviaUrl = this.sanitizer.bypassSecurityTrustResourceUrl(
        `${this.vistaPreviaObjectUrl}#toolbar=0&navpanes=0&scrollbar=1`,
      );
      this.vistaPreviaTitulo = tipo === 'foja'
        ? `Vista previa - Foja N° ${String(data.numeroFoja).padStart(2, '0')}`
        : tipo === 'certificado'
        ? `Vista previa - Certificado N° ${data.numero}`
        : tipo === 'certificacion'
          ? `Vista previa - Certificación del certificado N° ${data.numero}`
          : tipo === 'anexo-iii-b'
            ? `Vista previa - Anexo III-B del certificado N° ${data.numero}`
            : `Vista previa - Readecuación del certificado N° ${data.numero}`;
    } catch {
      this.snack.open('No se pudo generar la vista previa', 'Cerrar', { duration: 4000 });
    } finally {
      this.generandoVistaPrevia = false;
    }
  }

  validarReadecuacion(certificado: Certificado): void {
    if (!this.obraId || this.cambiandoValidacionId !== null) return;
    this.cambiandoValidacionId = certificado.id;
    this.api.post<ReadecuacionGuardada>(`obras/${this.obraId}/certificados/${certificado.id}/readecuacion/aprobar`, {}).subscribe({
      next: () => {
        this.cambiandoValidacionId = null;
        this.snack.open('Readecuación validada correctamente', 'Cerrar', { duration: 3500 });
        this.cargarDatos();
      },
      error: (error) => {
        this.cambiandoValidacionId = null;
        this.snack.open(error?.error?.message || 'No se pudo validar la readecuación', 'Cerrar', { duration: 4500 });
      },
    });
  }

  desvalidarReadecuacion(certificado: Certificado): void {
    if (!this.obraId || this.cambiandoValidacionId !== null) return;
    this.cambiandoValidacionId = certificado.id;
    this.api.post<ReadecuacionGuardada>(`obras/${this.obraId}/certificados/${certificado.id}/readecuacion/desaprobar`, {}).subscribe({
      next: () => {
        this.cambiandoValidacionId = null;
        this.snack.open('Readecuación desvalidada', 'Cerrar', { duration: 3500 });
        this.cargarDatos();
      },
      error: (error) => {
        this.cambiandoValidacionId = null;
        this.snack.open(error?.error?.message || 'No se pudo desvalidar la readecuación', 'Cerrar', { duration: 4500 });
      },
    });
  }

  imprimirReadecuacion(certificado: Certificado): void {
    if (!certificado.readecuacion || certificado.readecuacion.estado !== 'APROBADO') return;
    descargarReadecuacionPdf(this.datosReadecuacionPdf(certificado));
  }

  imprimirAnexoII(certificado: Certificado): void {
    if (!this.obraId || !certificado.readecuacion || this.generandoVistaPrevia) return;
    this.generandoVistaPrevia = true;
    this.api.get<OpcionesReadecuacion>(`obras/${this.obraId}/certificados/${certificado.id}/readecuacion/opciones`).subscribe({
      next: (opciones) => {
        this.generandoVistaPrevia = false;
        if (!opciones.planilla) {
          this.snack.open('No hay datos de índices para generar el Anexo II', 'Cerrar', { duration: 4000 });
          return;
        }
        const data: AnexoIIPdfData = { ...this.datosPdf(certificado), planilla: opciones.planilla };
        void descargarAnexoIIPdf(data);
      },
      error: (error) => {
        this.generandoVistaPrevia = false;
        this.snack.open(error?.error?.message || 'No se pudo generar el Anexo II', 'Cerrar', { duration: 4500 });
      },
    });
  }

  abrirVistaPreviaAnexoII(certificado: Certificado): void {
    if (!this.obraId || !certificado.readecuacion || this.generandoVistaPrevia) return;
    this.cerrarVistaPrevia();
    this.generandoVistaPrevia = true;
    this.api.get<OpcionesReadecuacion>(`obras/${this.obraId}/certificados/${certificado.id}/readecuacion/opciones`).subscribe({
      next: async (opciones) => {
        try {
          if (!opciones.planilla) throw new Error('Sin índices');
          const data: AnexoIIPdfData = { ...this.datosPdf(certificado), planilla: opciones.planilla };
          const doc = await crearAnexoIIPdf(data);
          this.vistaPreviaObjectUrl = URL.createObjectURL(doc.output('blob'));
          this.vistaPreviaUrl = this.sanitizer.bypassSecurityTrustResourceUrl(
            `${this.vistaPreviaObjectUrl}#toolbar=0&navpanes=0&scrollbar=1`,
          );
          this.vistaPreviaTitulo = `Vista previa - Anexo II (FAP) del certificado N° ${data.numero}`;
        } catch {
          this.snack.open('No se pudo generar la vista previa del Anexo II', 'Cerrar', { duration: 4000 });
        } finally {
          this.generandoVistaPrevia = false;
        }
      },
      error: (error) => {
        this.generandoVistaPrevia = false;
        this.snack.open(error?.error?.message || 'No se pudo generar el Anexo II', 'Cerrar', { duration: 4500 });
      },
    });
  }

  cerrarVistaPrevia(): void {
    if (this.vistaPreviaObjectUrl) {
      URL.revokeObjectURL(this.vistaPreviaObjectUrl);
    }
    this.vistaPreviaObjectUrl = null;
    this.vistaPreviaUrl = null;
    this.vistaPreviaTitulo = '';
  }

  ngOnDestroy(): void {
    this.cerrarVistaPrevia();
  }

  private mostrarDescargaBloqueada(): void {
    this.snack.open(
      'La descarga estará disponible cuando la foja y el certificado estén validados',
      'Cerrar',
      { duration: 4500 },
    );
  }

  private numeroExpedienteSinAnio(): string {
    return this.form.controls.numeroExpediente.value?.trim().split('/')[0] ?? '';
  }

  editarFoja(certificado: Certificado): void {
    const foja = this.fojas.find((item) => item.id === certificado.fojaId);
    this.editandoCertificado = certificado;
    this.preparandoSiguiente = false;
    this.form.patchValue({
      periodo: certificado.periodo?.slice(0, 7) ?? '',
      fechaMedicion: foja?.fechaMedicion ?? '',
      numeroExpediente: certificado.numeroExpediente ?? '',
      fechaExpediente: certificado.fechaExpediente ?? '',
      referenciaExpediente: certificado.referenciaExpediente ?? '',
    });
    const porItem = new Map(certificado.detalles.map((detalle) => [detalle.itemId, detalle.cantidadPeriodo]));
    this.itemsContrato().forEach((item, index) => {
      this.items.at(index)?.setValue(this.numero(porItem.get(item.id)));
    });
  }

  cancelarEdicion(): void {
    this.editandoCertificado = null;
    this.items.controls.forEach((control) => control.setValue(0));
    this.prepararPeriodoSiguiente();
  }

  private datosPdf(certificado: Certificado): MedicionPdfData {
    const foja = this.fojas.find((item) => item.id === certificado.fojaId);
    const contrato = this.obra?.contratos?.find((item) => item.tipo === 'ORIGINAL')
      ?? this.obra?.contratos?.[0];
    return {
      numero: certificado.numero,
      numeroFoja: foja?.numeroFoja ?? certificado.numero,
      periodo: certificado.periodo,
      fechaMedicion: foja?.fechaMedicion,
      nombreObra: this.obra?.nombre ?? 'Obra',
      expediente: this.obra?.expediente,
      anioEmision: this.obra?.anioEmision,
      empresa: this.obra?.empresa?.razonSocial,
      empresaCuit: this.obra?.empresa?.cuit,
      numeroContrato: contrato?.numeroContrato,
      modalidadContratacion: this.obra?.modalidadContratacion?.nombre ?? this.obra?.referenciaContratacion ?? undefined,
      tipoObra: this.obra?.tipoObra?.nombre,
      responsableLegal: this.nombreResponsable(contrato?.responsableLegal),
      responsableTecnico: this.nombreResponsable(contrato?.responsableTecnico),
      aprobacion: contrato?.decretoContrato ?? contrato?.decretoAdjudicacion,
      aprobacionAdjudicacion: contrato?.decretoAdjudicacion,
      tipoAprobacionAdjudicacion: contrato?.tipoAprobacionAdjudicacion,
      aprobacionContrato: contrato?.decretoContrato,
      tipoAprobacionContrato: contrato?.tipoAprobacionContrato,
      localidad: this.obra?.localidad,
      fechaApertura: contrato?.vigenciaDesde,
      fechaInicio: this.obra?.fechaInicio ?? contrato?.vigenciaDesde,
      plazoObraDias: contrato?.plazoObraDias,
      ubicacion: [
        this.obra?.localidad,
        this.obra?.seccion ? `Sección ${this.obra.seccion}` : '',
        this.obra?.parcela ? `Parcela ${this.obra.parcela}` : '',
        this.obra?.calles ? `Calles ${this.obra.calles}` : '',
      ].filter(Boolean).join(' - '),
      porcentajeAnticipo: certificado.porcentajeAnticipoSnapshot,
      montoAnticipoConfigurado: contrato?.montoAnticipo ?? null,
      montoBruto: certificado.montoBruto,
      deduccionAnticipo: certificado.deduccionAnticipo,
      deduccionFondoReparo: certificado.deduccionFondoReparo,
      montoFinal: certificado.montoFinal,
      rubros: this.rubros,
      detalles: certificado.detalles,
      certificados: this.certificados,
    };
  }

  private nombreResponsable(persona?: { nombre?: string; apellido?: string } | null): string | undefined {
    const nombre = `${persona?.apellido ?? ''} ${persona?.nombre ?? ''}`.trim();
    return nombre || undefined;
  }

  private datosReadecuacionPdf(certificado: Certificado): ReadecuacionPdfData {
    if (!certificado.readecuacion) throw new Error('El certificado no tiene readecuación');
    return { ...this.datosPdf(certificado), readecuacion: certificado.readecuacion };
  }

  private datosAnexoIIIPdf(certificado: Certificado): AnexoIIIPdfData {
    return { ...this.datosPdf(certificado), certificados: this.certificados };
  }

  crearSiguienteFoja(): void {
    this.prepararPeriodoSiguiente();
    this.items.controls.forEach((control) => control.setValue(0));
    this.preparandoSiguiente = false;
  }

  private cargarDatos(): void {
    if (!this.obraId) return;
    this.cargando = true;
    forkJoin({
      certificados: this.api.get<Certificado[]>(`obras/${this.obraId}/certificados`),
      fojas: this.api.get<Foja[]>(`obras/${this.obraId}/fojas`),
    }).subscribe({
      next: ({ certificados, fojas }) => {
        this.certificados = certificados;
        this.ordenesPago = Object.fromEntries(certificados.map(certificado => [certificado.id, certificado.numeroOrdenPago ?? '']));
        this.fojas = fojas;
        this.rubros = this.contratoVigente()?.rubros ?? [];
        this.recrearControles();
        if (!this.preparandoSiguiente && this.fojas.some(
          (foja) => foja.estado !== 'RECHAZADA' && foja.periodo.slice(0, 7) === this.form.controls.periodo.value,
        )) {
          this.prepararPeriodoSiguiente();
        }
        this.cargando = false;
      },
      error: (error) => {
        this.cargando = false;
        this.snack.open(error?.error?.message || 'No se pudo cargar la certificación', 'Cerrar', {
          duration: 4500,
        });
      },
    });
  }

  private asegurarAnticipo(): Observable<Certificado | null> {
    const anticipo = this.certificados.find(
      (cert) => cert.tipo === 'ANTICIPO_FINANCIERO' && cert.estado !== 'ANULADO',
    );
    return anticipo
      ? of(anticipo)
      : this.api.post<Certificado>(`obras/${this.obraId}/certificados/anticipo`, {});
  }

  private recrearControles(): void {
    this.items.clear();
    this.itemsContrato().forEach(() =>
      this.items.push(this.fb.control(0, [Validators.required, Validators.min(0)])),
    );
  }

  private inicializarFechaActual(): void {
    const hoy = new Date();
    const fecha = [
      hoy.getFullYear(),
      String(hoy.getMonth() + 1).padStart(2, '0'),
      String(hoy.getDate()).padStart(2, '0'),
    ].join('-');

    this.form.patchValue({
      periodo: fecha.slice(0, 7),
      fechaMedicion: fecha,
      descripcion: '',
    });
  }

  private prepararPeriodoSiguiente(): void {
    const ultima = this.fojas
      .filter((foja) => foja.estado !== 'RECHAZADA')
      .slice()
      .sort((a, b) => b.periodo.localeCompare(a.periodo))[0];
    const base = ultima ? new Date(`${ultima.periodo.slice(0, 7)}-01T12:00:00`) : new Date();

    if (ultima) {
      base.setMonth(base.getMonth() + 1);
    }

    const periodo = `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}`;
    const fechaMedicion = `${periodo}-${String(
      new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate(),
    ).padStart(2, '0')}`;

    this.form.patchValue({
      periodo,
      fechaMedicion,
      descripcion: '',
      numeroExpediente: '',
      fechaExpediente: '',
      referenciaExpediente: '',
    });
  }

  private contratoVigente(): ContratoObra | undefined {
    return this.obra?.contratos?.find((contrato) => contrato.tipo === 'ORIGINAL')
      ?? this.obra?.contratos?.[0];
  }

  private itemsContrato(): ItemObra[] {
    return this.rubros
      .slice()
      .sort((a, b) => a.orden - b.orden)
      .flatMap((rubro) => rubro.items);
  }

  numero(value: unknown): number {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  private redondearCentavos(value: number): number {
    const signo = value < 0 ? -1 : 1;
    const absoluto = Math.abs(value);
    const tolerancia = Number.EPSILON * absoluto * 100;
    return signo * Math.floor(absoluto * 100 + 0.5 + tolerancia) / 100;
  }
}
