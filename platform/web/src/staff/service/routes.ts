import type { Route } from '../registry.ts'

export const routes: Route[] = [
  { path: '/staff/returns', nav: { group: 'sell', label: 'nav.returns', order: 40 }, roles: ['cashier', 'manager', 'warehouse', 'care', 'safety', 'owner'], load: () => import('./Returns.tsx') },
  { path: '/staff/recalls', nav: { group: 'stock', label: 'nav.recalls', order: 60 }, roles: ['safety', 'owner', 'manager'], load: () => import('./Recalls.tsx') },
  { path: '/staff/recalls/:id', roles: ['safety', 'owner', 'manager'], load: () => import('./Recall.tsx') },
  { path: '/staff/labels/:id', roles: ['adviser', 'manager', 'safety'], load: () => import('./Label.tsx') },
  { path: '/staff/visits', nav: { group: 'customers', label: 'nav.visits', order: 40 }, roles: ['adviser', 'manager', 'care', 'safety', 'owner'], load: () => import('./Visits.tsx') },
  { path: '/staff/similar', nav: { group: 'customers', label: 'nav.similar', order: 42 }, roles: ['adviser', 'cashier', 'manager', 'owner'], load: () => import('./Similar.tsx') },
  { path: '/staff/smelled', nav: { group: 'customers', label: 'nav.smelled', order: 41 }, roles: ['adviser', 'cashier', 'manager', 'owner'], load: () => import('./Smelled.tsx') }
]
