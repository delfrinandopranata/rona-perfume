import type { Role, Route } from '../registry.ts'

const all: Role[] = ['owner', 'admin', 'manager', 'cashier', 'adviser', 'warehouse', 'buyer', 'finance', 'safety', 'marketing', 'channels', 'care', 'studio']
export const routes: Route[] = [
  { path: '/staff/till', nav: { group: 'sell', label: 'nav.till', order: 10 }, roles: ['cashier', 'manager'], load: () => import('./Till.tsx') },
  { path: '/staff/orders', nav: { group: 'sell', label: 'nav.orders', order: 20 }, roles: all, load: () => import('./Orders.tsx') },
  { path: '/staff/orders/:id', roles: all, load: () => import('./Order.tsx') },
  { path: '/staff/orders/:id/receipt', roles: ['cashier', 'manager'], load: () => import('./Receipt.tsx') },
  { path: '/staff/gift-value/:id', roles: ['cashier', 'manager'], load: () => import('./GiftValue.tsx') },
  { path: '/staff/dispatch', nav: { group: 'sell', label: 'nav.dispatch', order: 30 }, roles: ['warehouse', 'manager', 'cashier', 'adviser'], load: () => import('./Dispatch.tsx') },
  { path: '/staff/checklist', nav: { group: 'sell', label: 'nav.checklist', order: 40 }, roles: ['owner', 'manager', 'cashier', 'adviser', 'warehouse'], load: () => import('./Checklist.tsx') },
  { path: '/staff/day', nav: { group: 'sell', label: 'nav.day', order: 42 }, roles: ['owner', 'manager'], load: () => import('./DayReport.tsx') },
  { path: '/staff/wishes', nav: { group: 'sell', label: 'nav.wishes', order: 55 }, roles: ['owner', 'manager', 'cashier', 'adviser', 'buyer'], load: () => import('./Wishes.tsx') },
  { path: '/staff/visitors', nav: { group: 'sell', label: 'nav.visitors', order: 50 }, roles: ['owner', 'manager', 'cashier', 'adviser'], load: () => import('./Visitors.tsx') },
  { path: '/staff/roster', nav: { group: 'sell', label: 'nav.roster', order: 45 }, roles: ['owner', 'manager', 'cashier', 'adviser', 'warehouse'], load: () => import('./Roster.tsx') },
  { path: '/staff/payments', nav: { group: 'finance', label: 'nav.payments', order: 10 }, roles: ['finance', 'owner', 'manager'], load: () => import('./Payments.tsx') },
  { path: '/staff/shifts', nav: { group: 'finance', label: 'nav.shifts', order: 20 }, roles: ['manager', 'finance', 'owner'], load: () => import('./Shifts.tsx') },
  { path: '/staff/shifts/:id', roles: ['manager', 'finance', 'owner'], load: () => import('./Slip.tsx') }
]
