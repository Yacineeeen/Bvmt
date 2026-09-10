import { Routes } from '@angular/router';
import { AppLayoutComponent } from './shared/layout/app-layout/app-layout.component';
import { MarketComponent } from './pages/dashboard/market/market.component';
import { StocksComponent } from './pages/dashboard/stocks/stocks.component';
import { AnalyseComponent } from './pages/dashboard/analyse/analyse.component';
import { ProfileComponent } from './pages/profile/profile.component';
import { SignInComponent } from './pages/auth-pages/sign-in/sign-in.component';
import { SignUpComponent } from './pages/auth-pages/sign-up/sign-up.component';
import { NotFoundComponent } from './pages/other-page/not-found/not-found.component';
import { authGuard, guestGuard } from './core/guards/auth.guard';

export const routes: Routes = [
  {
    path: '',
    component: AppLayoutComponent,
    canActivate: [authGuard],
    children: [
      { path: '', redirectTo: 'market', pathMatch: 'full' },
      {
        path: 'market',
        component: MarketComponent,
        title: 'Marché BVMT | Nasoft',
      },
      {
        path: 'stocks',
        component: StocksComponent,
        title: 'Prévisions IA (LSTM) | Nasoft',
      },
      {
        path: 'analyse',
        component: AnalyseComponent,
        title: 'Analyse Technique & Sentiment | Nasoft',
      },
      {
        path: 'profile',
        component: ProfileComponent,
        title: 'Mon Profil | Nasoft',
      },
    ],
  },
  {
    path: 'signin',
    component: SignInComponent,
    canActivate: [guestGuard],
    title: 'Connexion | Nasoft',
  },
  {
    path: 'signup',
    component: SignUpComponent,
    canActivate: [guestGuard],
    title: 'Inscription | Nasoft',
  },
  {
    path: '**',
    component: NotFoundComponent,
    title: 'Page non trouvée | Nasoft',
  },
];
