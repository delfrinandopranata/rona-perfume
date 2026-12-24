import { Link } from '../../lib/router.tsx'
import { Button } from '../../ui/index.tsx'
import { useShop } from '../context.tsx'
import { s } from '../lang.ts'
import { isSet } from '../lib/catalogue.ts'
import { ScentRow } from '../parts.tsx'

export function Home() {
  const { scents, to, cat } = useShop(), own = scents.filter(x => x.own && !isSet(x)), other = scents.filter(x => !x.own), alt = cat.items.find(i => i.media)?.media?.alt[useShop().route.lang]
  return <>
    <section className="-mx-4 grid bg-[#d8bd9d] sm:-mx-8 lg:mx-0 lg:grid-cols-1">
      <div className="z-1 grid content-center gap-5 bg-wash px-4 py-10 sm:px-8 lg:col-start-1 lg:row-start-1 lg:max-w-md lg:content-start lg:self-start lg:bg-transparent lg:p-12">
        <h1 className="font-display text-6xl leading-[.88] tracking-tight text-wine sm:text-7xl">{s('home_t')}</h1><p className="max-w-[42ch] text-lg">{s('home_b')}</p>
        <div className="flex flex-wrap gap-3"><Button asChild><Link href={to('sets')}>{s('home_cta')}</Link></Button><Button asChild look="plain"><Link href={to('finder')}>{s('home_quiz')}</Link></Button></div>
      </div>
      <img src="/assets/rona-campaign.webp" srcSet="/assets/rona-campaign-768.webp 768w, /assets/rona-campaign.webp 1536w" sizes="(min-width: 1280px) 1216px, 100vw" width={1536} height={1024} alt={alt ?? ''} fetchPriority="high" className="h-auto w-full object-cover lg:col-start-1 lg:row-start-1 lg:h-[40rem] lg:object-[50%_78%]" />
    </section>
    <section className="pt-16"><h2 className="pb-6 font-display text-4xl text-wine">{s('home_three')}</h2>{own.map(x => <ScentRow key={x.slug} scent={x} heading="h3" />)}</section>
    {other.length > 0 && <section className="pt-16"><h2 className="pb-6 font-display text-4xl text-wine">{s('home_houses')}</h2>{other.map(x => <ScentRow key={x.slug} scent={x} heading="h3" />)}</section>}
    <Button asChild look="plain" className="mt-8"><Link href={to('collection')}>{s('home_all')}</Link></Button>
  </>
}
