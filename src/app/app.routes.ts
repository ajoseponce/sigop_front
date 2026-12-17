import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { loginGuard } from './core/guards/login.guard';
export const routes: Routes = [
  { path: 'reclamos-delegaciones', redirectTo: 'reclamos-delegaciones/reclamos', pathMatch: 'full' },
  {
    path: 'login',
    canActivate: [loginGuard],
    loadComponent: () =>
      import('./features/auth/login/login.component').then(m => m.LoginComponent),
  },
  {
    path: 'obras/:id/caratula',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/obras/obra-caratula/obra-caratula.component').then(m => m.ObraCaratulaComponent),
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./layout/shell/shell.component').then(m => m.ShellComponent),
    children: [
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./features/dashboard/dashboard.component').then(m => m.DashboardComponent),
      },
      {
        path: 'admin/usuarios',
        loadComponent: () =>
          import('./features/usuarios/usuarios.component').then(m => m.UsuariosComponent),
      },
      {
        path: 'admin/roles',
        loadComponent: () =>
          import('./features/roles/roles.component').then(m => m.RolesComponent),
      },
      {
        path: 'admin/areas',
        loadComponent: () =>
          import('./features/areas/areas.component').then(m => m.AreasComponent),
      },
      {
        path: 'admin/personas',
        loadComponent: () =>
          import('./features/personas/personas.component').then(m => m.PersonasComponent),
      },
      {
        path: 'admin/empresas',
        loadComponent: () =>
          import('./features/empresas/empresas.component').then(m => m.EmpresasComponent),
      },
      {
        path: 'panol',
        redirectTo: 'panol/movimientos',
        pathMatch: 'full',
      },
      {
        path: 'panol/movimientos',
        loadComponent: () =>
          import('./features/panol/panol-movimientos.component').then(m => m.PanolMovimientosComponent),
      },
      {
        path: 'panol/categorias',
        loadComponent: () =>
          import('./features/panol/panol.component').then(m => m.PanolComponent),
      },
      {
        path: 'panol/materiales',
        loadComponent: () =>
          import('./features/panol/panol-materiales.component').then(m => m.PanolMaterialesComponent),
      },
      {
        path: 'combustible',
        redirectTo: 'combustible/cargas',
        pathMatch: 'full',
      },
      {
        path: 'combustible/cargas',
        loadComponent: () =>
          import('./features/combustible/combustible.component').then(m => m.CombustibleComponent),
      },
      {
        path: 'combustible/choferes',
        loadComponent: () =>
          import('./features/combustible/choferes/choferes.component').then(m => m.ChoferesComponent),
      },
      {
        path: 'combustible/estadisticas',
        loadComponent: () =>
          import('./features/combustible/estadisticas/estadisticas.component').then(m => m.EstadisticasComponent),
      },
      {
        path: 'obras/nueva',
        loadComponent: () =>
          import('./features/obras/obra-wizard/obra-wizard.component').then(m => m.ObraWizardComponent),
      },
      {
        path: 'obras/fap',
        loadComponent: () => import('./features/obras/fap/fap.component').then(m => m.FapComponent),
      },
      {
        path: 'obras/analisis-documental',
        loadComponent: () => import('./features/obras/analisis-documental/analisis-documental.component').then(m => m.AnalisisDocumentalComponent),
      },
      {
        path: 'obras/informe-pendientes',
        loadComponent: () => import('./features/obras/informe-pendientes/informe-pendientes.component').then(m => m.InformePendientesComponent),
      },
      {
        path: 'obras',
        loadComponent: () =>
          import('./features/obras/obras-list/obras-list.component').then(m => m.ObrasListComponent),
      },
      {
        path: 'reclamos-delegaciones/delegaciones',
        loadComponent: () => import('./features/reclamos-delegaciones/delegaciones.component').then(m => m.DelegacionesComponent),
      },
      {
        path: 'reclamos-delegaciones/mapa',
        loadComponent: () => import('./features/reclamos-delegaciones/mapa-reclamos.component').then(m => m.MapaReclamosComponent),
      },
      {
        path: 'reclamos-delegaciones/reclamos',
        loadComponent: () => import('./features/reclamos-delegaciones/reclamos.component').then(m => m.ReclamosComponent),
      },
      {
        path: 'obras/:id/editar',
        loadComponent: () =>
          import('./features/obras/obra-wizard/obra-wizard.component').then(m => m.ObraWizardComponent),
      },
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
    ],
  },
  { path: '**', redirectTo: 'dashboard' },
];
