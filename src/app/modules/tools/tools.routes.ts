import { Routes } from '@angular/router';

import { ImageLabComponent } from './ui/image-lab/image-lab.component';
import { LocationComponent } from './ui/location/location.component';
import { PoseSheetComponent } from './ui/pose-sheet/pose-sheet.component';
import { ProhancerComponent } from './ui/prohancer/prohancer.component';
import { StoryboardComponent } from './ui/storyboard/storyboard.component';
import { DopComponent } from './ui/dop/dop.component';

/**
 * Herramientas del cliente. Rutas abiertas a cualquier usuario autenticado
 * (el guard de tenant-admin NO aplica: son herramientas de uso, no de admin).
 */
export const toolsRoutes: Routes = [
  {
    path: 'pose-sheet',
    component: PoseSheetComponent,
  },
  {
    path: 'location',
    component: LocationComponent,
  },
  {
    path: 'storyboard',
    component: StoryboardComponent,
  },
  {
    path: 'image-lab',
    component: ImageLabComponent,
  },
  {
    path: 'prohancer',
    component: ProhancerComponent,
  },
  {
    path: 'dop',
    component: DopComponent,
  },
  {
    path: 'editor',
    loadChildren: () => import('@modules/editor/editor.routes').then((m) => m.editorRoutes),
  },
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'pose-sheet',
  },
];
