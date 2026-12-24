// Names and versions of the tax layouts. Shared by the server and the staff screens, so it imports nothing.
/** The official version each layout was compared with. Another version in a document is flagged, never guessed. */
export const layouts = { coretax: '1.6.1', coretax_retail: '1.A5/1.A9/1.B', myinvois: '1.0', myinvois_month: '1.0', internal: '1' } as const
export type Layout = keyof typeof layouts
export const layoutsOf = (market: string): Layout[] => market === 'ID' ? ['coretax', 'coretax_retail', 'internal'] : ['myinvois', 'myinvois_month', 'internal']
export const monthly = (t: string) => t === 'coretax_retail' || t === 'myinvois_month'
export const taxCodes: Record<Layout, string[]> = { coretax: ['ID01', 'ID04'], coretax_retail: ['Normal', '07', '08', 'NoVAT'], myinvois: ['MY01', 'MY06', 'MYE'], myinvois_month: ['MY01', 'MY06', 'MYE'], internal: [] }
