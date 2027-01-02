import { Routes } from '@angular/router';
import { sessionGuard } from './auth/auth.service';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./home/home.page').then((module) => module.HomePage),
    title: 'SedePulso · Mantenimiento preventivo por sede',
  },
  {
    path: 'acceso',
    loadComponent: () => import('./auth/sign-in.page').then((module) => module.SignInPage),
    title: 'Entrar · SedePulso',
  },
  {
    path: 'recuperar',
    loadComponent: () =>
      import('./auth/password-reset.page').then((module) => module.PasswordResetPage),
    title: 'Recupera tu contraseña · SedePulso',
  },
  {
    path: 'registro',
    loadComponent: () =>
      import('./registration/registration.page').then((module) => module.RegistrationPage),
    title: 'Crea tu cuenta · SedePulso',
  },
  {
    path: 'app/piloto/cierre',
    canActivate: [sessionGuard],
    loadComponent: () =>
      import('./pilot-decision/pilot-decision.page').then((module) => module.PilotDecisionPage),
    title: 'Cierre del piloto · SedePulso',
  },
  {
    path: 'app/piloto/revisiones',
    canActivate: [sessionGuard],
    loadComponent: () =>
      import('./pilot-reviews/pilot-reviews.page').then((module) => module.PilotReviewsPage),
    title: 'Revisiones semanales · SedePulso',
  },
  {
    path: 'app/piloto',
    canActivate: [sessionGuard],
    loadComponent: () => import('./pilot/pilot.page').then((module) => module.PilotPage),
    title: 'Inscribe tu piloto · SedePulso',
  },
  {
    path: 'app',
    canActivate: [sessionGuard],
    loadComponent: () =>
      import('./maintenance/maintenance.page').then((module) => module.MaintenancePage),
    title: 'Tu operación · SedePulso',
  },
  {
    path: 'auth/callback',
    loadComponent: () => import('./auth/callback.page').then((module) => module.CallbackPage),
    title: 'Acceso · SedePulso',
  },
  {
    path: 'status',
    loadComponent: () => import('./health/health.page').then((module) => module.HealthPage),
    title: 'Disponibilidad · SedePulso',
  },
  { path: '**', redirectTo: '' },
];
