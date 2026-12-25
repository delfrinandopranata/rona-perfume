import type { Role, Route } from '../registry.ts'

const org: Role[] = ['owner', 'admin', 'manager', 'finance', 'safety', 'channels', 'marketing', 'buyer'], run: Role[] = ['manager', 'finance', 'warehouse', 'channels', 'buyer', 'safety', 'owner', 'admin']
export const routes: Route[] = [
  { path: '/staff/setup', nav: { group: 'settings', label: 'nav.setup', order: 5 }, roles: ['owner', 'admin', 'manager', 'finance', 'safety', 'buyer', 'marketing', 'studio'], load: () => import('./Setup.tsx') },
  { path: '/staff/organisation', nav: { group: 'settings', label: 'nav.organisation', order: 10 }, roles: org, load: () => import('./Organisation.tsx') },
  { path: '/staff/launch', nav: { group: 'settings', label: 'nav.launch', order: 20 }, roles: org, load: () => import('./Launch.tsx') },
  { path: '/staff/people', nav: { group: 'settings', label: 'nav.people', order: 30 }, roles: ['owner', 'admin'], load: () => import('./People.tsx') },
  { path: '/staff/operations', nav: { group: 'settings', label: 'nav.operations', order: 40 }, roles: run, load: () => import('./Operations.tsx') },
  { path: '/staff/onboarding', nav: { group: 'settings', label: 'nav.onboarding', order: 50 }, roles: ['buyer', 'admin', 'finance', 'owner'], load: () => import('./Onboarding.tsx') },
  { path: '/staff/practice', nav: { group: 'settings', label: 'nav.practice', order: 60 }, roles: ['manager', 'admin', 'owner', 'cashier', 'adviser', 'warehouse'], load: () => import('./Practice.tsx') },
  { path: '/staff/capacity', nav: { group: 'settings', label: 'nav.capacity', order: 70 }, roles: ['owner', 'admin', 'manager'], load: () => import('./Capacity.tsx') },
  { path: '/staff/audit', nav: { group: 'settings', label: 'nav.audit', order: 80 }, roles: ['owner', 'admin', 'finance', 'safety', 'manager'], load: () => import('./Audit.tsx') }
]
