import type { Route } from '../registry.ts'

export const routes: Route[] = [
  { path: '/staff/channels', nav: { group: 'channels', label: 'nav.shops', order: 0 }, roles: ['channels', 'owner', 'manager', 'finance'], load: () => import('./Channels.tsx') },
  { path: '/staff/settlement', nav: { group: 'finance', label: 'nav.settlement', order: 20 }, wide: true, roles: ['finance', 'owner', 'channels'], load: () => import('./Settlement.tsx') },
  { path: '/staff/margin', nav: { group: 'finance', label: 'nav.margin', order: 21 }, wide: true, roles: ['finance', 'owner'], load: () => import('./Margin.tsx') }
]
