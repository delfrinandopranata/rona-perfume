import type { Role, Route } from '../registry.ts'

const money: Role[] = ['finance', 'owner'], reports: Role[] = ['finance', 'owner', 'manager', 'marketing']
export const routes: Route[] = [
  { path: '/staff/performance', nav: { group: 'finance', label: 'nav.performance', order: 10 }, roles: reports, load: () => import('./Performance.tsx') },
  { path: '/staff/performance/lines', roles: reports, load: () => import('./Lines.tsx') },
  { path: '/staff/profit', nav: { group: 'finance', label: 'nav.profit', order: 12 }, wide: true, roles: money, load: () => import('./Profit.tsx') },
  { path: '/staff/profit/:ym', wide: true, roles: money, load: () => import('./MonthPage.tsx') },
  { path: '/staff/budget', wide: true, roles: money, load: () => import('./Budget.tsx') },
  { path: '/staff/month', nav: { group: 'finance', label: 'nav.month', order: 5 }, wide: true, roles: money, load: () => import('./Month.tsx') },
  { path: '/staff/books', nav: { group: 'finance', label: 'nav.books', order: 40 }, wide: true, roles: money, load: () => import('./Books.tsx') },
  { path: '/staff/books/:ym/:account', wide: true, roles: money, load: () => import('./Ledger.tsx') },
  { path: '/staff/stock-value', nav: { group: 'finance', label: 'nav.worth', order: 45 }, wide: true, roles: money, load: () => import('./Worth.tsx') },
  { path: '/staff/owed', nav: { group: 'finance', label: 'nav.owed', order: 25 }, wide: true, roles: money, load: () => import('./Owed.tsx') },
  { path: '/staff/payments-ahead', nav: { group: 'finance', label: 'nav.cash', order: 26 }, wide: true, roles: money, load: () => import('./Cash.tsx') },
  { path: '/staff/filings', nav: { group: 'finance', label: 'nav.filings', order: 50 }, wide: true, roles: money, load: () => import('./Filings.tsx') },
  { path: '/staff/filings/:id', wide: true, roles: money, load: () => import('./Filing.tsx') }
]
