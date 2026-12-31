import type { Role, Route } from '../registry.ts'

const floor: Role[] = ['warehouse', 'manager', 'cashier', 'adviser', 'safety', 'buyer', 'studio', 'owner', 'finance', 'channels', 'care']
export const routes: Route[] = [
  { path: '/staff/lots', nav: { group: 'stock', label: 'nav.lots', order: 10 }, roles: floor, load: () => import('./Lots.tsx') },
  { path: '/staff/lots/:id', roles: floor, load: () => import('./Lot.tsx') },
  { path: '/staff/receive', nav: { group: 'stock', label: 'nav.receive', order: 20 }, roles: ['warehouse', 'manager'], load: () => import('./Receive.tsx') },
  { path: '/staff/transfers', nav: { group: 'stock', label: 'nav.transfers', order: 30 }, roles: ['warehouse', 'manager', 'cashier', 'finance', 'buyer', 'owner'], load: () => import('./Work.tsx') },
  { path: '/staff/transfers/note', roles: ['warehouse', 'manager', 'finance', 'buyer', 'owner'], load: () => import('./RoadNote.tsx') },
  { path: '/staff/discovery', nav: { group: 'stock', label: 'nav.discovery', order: 40 }, roles: ['adviser', 'cashier', 'manager', 'warehouse', 'studio', 'buyer', 'owner', 'finance'], load: () => import('./Discovery.tsx') }
]
