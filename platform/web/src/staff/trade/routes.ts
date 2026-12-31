import type { Role, Route } from '../registry.ts'

const roles: Role[] = ['manager', 'warehouse', 'buyer', 'finance', 'owner']
export const routes: Route[] = [
  { path: '/staff/trade', nav: { group: 'customers', label: 'nav.trade', order: 30 }, roles, load: () => import('./Trade.tsx') },
  { path: '/staff/trade/quotes/:id', roles, load: () => import('./Quote.tsx') },
  { path: '/staff/trade/paper/:id', roles: ['manager', 'buyer', 'finance', 'owner'], load: () => import('./QuotePaper.tsx') },
  { path: '/staff/trade/gather', roles, load: () => import('./Gather.tsx') },
  { path: '/staff/trade/sent/:id', roles, load: () => import('./SentPaper.tsx') },
  { path: '/staff/trade/statement/:id', wide: true, roles: ['finance', 'owner'], load: () => import('./Statement.tsx') },
  { path: '/staff/seasons', nav: { group: 'customers', label: 'nav.seasons', order: 31 }, roles: ['marketing', 'manager', 'owner'], load: () => import('./Seasons.tsx') }
]
