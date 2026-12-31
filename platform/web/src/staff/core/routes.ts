import type { Route } from '../registry.ts'

export const routes: Route[] = [
  { path: '/staff', nav: { group: 'home', label: 'nav.today', order: 0 }, load: () => import('./Today.tsx') },
  { path: '/staff/approvals', nav: { group: 'home', label: 'nav.approvals', order: 1 }, load: () => import('./Approvals.tsx') },
  { path: '/staff/ahead', nav: { group: 'home', label: 'nav.ahead', order: 1.5 }, load: () => import('./Ahead.tsx') },
  { path: '/staff/guides', nav: { group: 'home', label: 'nav.guides', order: 1.7 }, load: () => import('./Guides.tsx') },
  { path: '/staff/guides/:id', load: () => import('./Guide.tsx') },
  { path: '/staff/records', nav: { group: 'home', label: 'nav.records', order: 2 }, load: () => import('./Records.tsx') },
  { path: '/staff/records/:kind', load: () => import('./Records.tsx') }
]
