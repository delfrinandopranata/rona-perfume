import type { Role, Route } from '../registry.ts'

const carers: Role[] = ['care', 'adviser', 'manager']
export const routes: Route[] = [
  { path: '/staff/customers', nav: { group: 'customers', label: 'nav.customers', order: 10 }, roles: carers, load: () => import('./Customers.tsx') },
  { path: '/staff/customers/:id', roles: carers, load: () => import('./Customer.tsx') },
  { path: '/staff/care', nav: { group: 'customers', label: 'nav.care', order: 11 }, roles: carers, load: () => import('./Care.tsx') },
  { path: '/staff/membership', nav: { group: 'customers', label: 'nav.membership', order: 20 }, roles: ['care', 'manager', 'marketing', 'finance', 'owner'], load: () => import('./Membership.tsx') },
  { path: '/staff/publishing', nav: { group: 'customers', label: 'nav.publishing', order: 40 }, roles: ['marketing', 'safety', 'owner', 'finance', 'channels'], load: () => import('./Publishing.tsx') }
]
