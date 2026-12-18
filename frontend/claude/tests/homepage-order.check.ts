import {afterEach,expect,it,vi} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {ShopBySize} from '@/components/home/ShopBySize';
import {ShirtStyles} from '@/components/home/ShirtStyles';
import {reviewShirts} from '@/services/adapters/review-thrift';
import {curatedInventoryCollection,ownerCatalogue} from '@/services/adapters/owner-catalogue';
import {campaignHero} from '@/config/campaign-banners';
import {APPAREL_SIZES} from '@/lib/catalogue-dimensions';

afterEach(()=>vi.unstubAllEnvs());
function preview(){vi.stubEnv('CLAUDE_DESIGN_PREVIEW','1');vi.stubEnv('VERCEL_ENV','preview');for(const name of ['SUPABASE_URL','SUPABASE_PUBLISHABLE_KEY','NEXT_PUBLIC_SUPABASE_URL','NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'])vi.stubEnv(name,'');}
it('shows only in-stock size groups without treating a provisional preview M as actual stock',()=>{
 preview();const products=reviewShirts();const html=renderToStaticMarkup(createElement(ShopBySize,{products}));
 // Owner decision 2026-12-18: review-only (provisional preview)
 // products contribute no sizes — unavailable sizes render nothing,
 // not disabled buttons.
 for(const size of APPAREL_SIZES)expect(html).not.toContain(`>${size}<`);
 expect(html).not.toContain("<li");
 expect(html).not.toContain('href=');
 expect(html).not.toContain('aria-disabled="true"');
 const first=products[0];if(!first)throw new Error('Missing test inventory');
 const verified={...first,status:'published' as const,reviewOnly:false};
 const confirmed=renderToStaticMarkup(createElement(ShopBySize,{products:[verified]}));
 expect(confirmed).toContain('href="/shop?sizes=M&amp;available=1"');
 // Only M is in stock: one link, no disabled spans for the other twelve.
 expect(confirmed).not.toContain('aria-disabled="true"');
 expect(confirmed.match(/<li/g)).toHaveLength(1);
});
it('exposes styles only when matching verified published records exist',()=>{
 preview();const products=reviewShirts();expect(renderToStaticMarkup(createElement(ShirtStyles,{products}))).toBe('');
 const first=products[0];if(!first)throw new Error('Missing test inventory');
 const verified={...first,status:'published' as const,reviewOnly:false,shirtAttributes:{pattern:['striped'],occasion:['formal']},collectionSlugs:['winter']};
 const html=renderToStaticMarkup(createElement(ShirtStyles,{products:[verified]}));
 expect(html).toContain('/shop?shirt=striped');expect(html).toContain('/shop?shirt=formal');expect(html).toContain('/collections/winter');expect(html).not.toContain('linen');
});
it('curates only original inventory and preserves photos, prices and lack of fabricated publication dates',()=>{
 preview();const products=reviewShirts();const arrivals=curatedInventoryCollection(products,'new-arrivals');const featured=curatedInventoryCollection(products,'featured');
 expect(arrivals).toHaveLength(8);expect(featured).toHaveLength(8);expect(new Set([...arrivals,...featured].map(p=>p.id)).size).toBe(16);
 expect([...arrivals,...featured].every(p=>products.includes(p)&&p.createdAt==='')).toBe(true);expect(curatedInventoryCollection(products,'best-sellers')).toEqual([]);
});
it('preserves required homepage order and 3s hero auto-rotation',async()=>{
 preview();const settings=await ownerCatalogue.getStorefrontSettings();expect(settings.homepage.filter(s=>s.enabled).map(s=>s.type)).toEqual(['hero','categories','sizes','new-arrivals','featured']);expect(campaignHero.autoplayMs).toBe(3000);expect(campaignHero.slides.map(s=>s.id)).toEqual(['banner-01','banner-02','banner-03']);
 expect(settings.header.navigation.find(n=>n.label==='Shirts')?.children).toEqual([{label:'All Shirts',href:'/category/shirts'},{label:'Casual shirt',href:'/category/casual-shirt'},{label:'Formal shirt',href:'/category/formal-shirt'},{label:'Denim shirt',href:'/category/denim-shirt'},{label:'Check shirt',href:'/category/check-shirt'}]);
});
