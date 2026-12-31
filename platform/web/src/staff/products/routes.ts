import type { Role, Route } from '../registry.ts'

const makers: Role[] = ['owner', 'manager', 'buyer', 'studio', 'marketing', 'safety', 'finance', 'channels', 'warehouse', 'cashier', 'adviser', 'care']
export const routes: Route[] = [
  { path: '/staff/fragrances', nav: { group: 'products', label: 'nav.fragrances', order: 10 }, roles: makers, load: () => import('./Fragrances.tsx') },
  { path: '/staff/fragrances/:id', roles: makers, load: () => import('./Scent.tsx') },
  { path: '/staff/variants/:id', roles: makers, load: () => import('./Variant.tsx') },
  { path: '/staff/development', nav: { group: 'products', label: 'nav.development', order: 20 }, roles: ['studio', 'owner', 'safety', 'finance'], load: () => import('./Development.tsx') },
  { path: '/staff/partners', nav: { group: 'products', label: 'nav.partners', order: 30 }, roles: ['buyer', 'finance', 'manager', 'warehouse', 'owner'], load: () => import('./Partners.tsx') },
  { path: '/staff/partners/brand/:id', wide: true, roles: ['buyer', 'finance', 'owner'], load: () => import('./BrandReport.tsx') },
  { path: '/staff/partners/order/:id', roles: ['buyer', 'finance', 'owner'], load: () => import('./OrderPaper.tsx') },
  { path: '/staff/partners/sent-back', roles: ['buyer', 'finance', 'manager', 'warehouse', 'owner'], load: () => import('./BackNote.tsx') },
  { path: '/staff/partners/settlement', roles: ['buyer', 'finance', 'owner'], load: () => import('./SettlementPaper.tsx') },
  { path: '/staff/partners/account/:id', wide: true, roles: ['buyer', 'finance', 'owner'], load: () => import('./SupplierAccount.tsx') },
  { path: '/staff/market-files', nav: { group: 'products', label: 'nav.marketfiles', order: 40 }, roles: ['safety', 'studio', 'buyer', 'owner', 'manager', 'marketing'], load: () => import('./MarketFiles.tsx') },
  { path: '/staff/prices', nav: { group: 'products', label: 'nav.prices', order: 50 }, roles: ['finance', 'owner', 'manager', 'marketing', 'buyer', 'channels'], load: () => import('./Prices.tsx') },
  { path: '/staff/shelf-cards', nav: { group: 'products', label: 'nav.shelf', order: 60 }, roles: ['manager', 'cashier', 'adviser', 'marketing', 'owner'], load: () => import('./ShelfCards.tsx') }
]
