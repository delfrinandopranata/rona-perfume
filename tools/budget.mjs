import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
const config=JSON.parse(readFileSync(new URL('../specs/cloudflare.json',import.meta.url)))
export function check(load){
 const levels=Object.entries(config.limits).map(([k,max])=>{
  const n=load[k]
  if(!Number.isFinite(n)||n<0)throw Error('Missing/invalid '+k)
  return {metric:k,used:n,limit:max,ratio:n/max}
 }).sort((a,b)=>b.ratio-a.ratio)
 const peak=levels[0].ratio
 return {action:peak>=1?'BLOCK':peak>=config.preserve?'PRESERVE':peak>=config.pause_bulk?'PAUSE_BULK':peak>=config.warn?'REVIEW':'NORMAL',levels}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 for(const name of ['example','heavy']){
  const result=check(config[name])
  console.log(name,result.action);console.table(result.levels)
 }
}
