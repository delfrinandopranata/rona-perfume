import { transports } from '../adapters.ts'
import { blibli } from './blibli.ts'
import { lazada } from './lazada.ts'
import { shopee } from './shopee.ts'
import { tiktok } from './tiktok.ts'
Object.assign(transports, { shopee, lazada, tiktok, blibli })
