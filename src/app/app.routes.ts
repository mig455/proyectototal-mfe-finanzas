import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', loadComponent: () => import('./finance.component').then(m => m.FinanceComponent), data: { page: 'resumen' } },
  { path: 'reportes', loadComponent: () => import('./finance.component').then(m => m.FinanceComponent), data: { page: 'reportes' } },
  { path: 'categorias', loadComponent: () => import('./finance.component').then(m => m.FinanceComponent), data: { page: 'categorias' } },
  { path: 'gastos', loadComponent: () => import('./finance.component').then(m => m.FinanceComponent), data: { page: 'gastos' } },
  { path: 'ingresos', loadComponent: () => import('./finance.component').then(m => m.FinanceComponent), data: { page: 'ingresos' } },
  { path: 'cashback', loadComponent: () => import('./finance.component').then(m => m.FinanceComponent), data: { page: 'cashback' } },
  { path: 'espacios', loadComponent: () => import('./spaces.component').then(m => m.SpacesComponent) },
];
