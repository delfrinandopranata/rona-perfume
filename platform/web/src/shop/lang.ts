// Storefront wording, joined to the shared language pack.
import { addPack, t } from '../lib/lang.ts'
import { copy } from './copy.ts'

export type Key = keyof typeof copy
addPack(Object.fromEntries(Object.entries(copy).map(([k, v]) => ['shop.' + k, v])) as Record<string, [string, string, string]>)
/** A missing key is a type error. */
export const s = (key: Key, vars?: Record<string, string | number>): string => t('shop.' + key, vars)
export const isKey = (k: string): k is Key => k in copy
