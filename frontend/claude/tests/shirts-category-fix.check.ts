import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {dataSource} from '@/services/adapters';

// Regression: 2026-11-19 live on www.attiresarena.com — /shop showed 22
// admin-published shirts while /category/shirts (nav "All Shirts") showed
// "Coming Soon". Two causes, both fixed here:
//  1. getCategories() counted only the allowlist (thrift) feed, which is
//     empty on production, so the listing page's available was false.
//  2. queryProducts() matched categorySlugs only against the static
//     id "cat-shirts", while admin-published products keep their
//     database category UUID — so even an available page listed 0.
//
// Owner decision 2026-12-18: Shirts as a parent is retired; the six
// shirt types are main categories now. This file keeps the same
// regression coverage against the type pages (Casual here — the
// fixture product is filed under Casual); /category/shirts redirects
// to /categories instead.
const adminRow={id:'30000000-0000-4000-8000-000000000001',slug:'casual-shirt',name:'Casual shirt',description:'A thrift shirt.',category_id:'40000000-0000-4000-8000-000000000001',highlights:[],tags:[],badges:[],created_at:'2026-11-19T00:00:00Z',published_at:'2026-11-19T00:00:00Z',youtube_video_id:null,seo_title:null,seo_description:null,meta_keywords:null,variants:[{id:'50000000-0000-4000-8000-000000000001',size:'M',color:'Navy',price_minor:45000,sale_price_minor:null,available:1}],media:[{path:'60000000-0000-4000-8000-000000000001/70000000-0000-4000-8000-000000000001.jpg',alt:'Casual shirt'}]};
const thriftRow={id:'10000000-0000-4000-8000-000000000001',variant_id:'20000000-0000-4000-8000-000000000001',slug:'aa-shirt-001',name:'Verified physical garment',size:'L',color:'Navy',price_minor:55000,in_stock:true,image_path:'/inventory/thrift-shirts/AA-SHIRT-001-front.jpg',created_at:'2026-10-24T00:00:00Z'};
// Hide fix 2026-12-13: a successful categories read is now
// authoritative — a 200 with zero rows means nothing is published, so
// these tests serve the live-shaped published taxonomy (the six
// promoted types as top-level rows, plus the other primaries) instead
// of relying on the old static fallback for an empty read.
const categoryRows=[
 {id:'40000000-0000-4000-8000-000000000001',parent_id:null,name:'Casual',slug:'casual-shirt',published:true,description:'',image_storage_path:null,banner_storage_path:null,seo_title:null,seo_description:null,sort_position:1},
 {id:'40000000-0000-4000-8000-000000000002',parent_id:null,name:'Formal',slug:'formal-shirt',published:true,description:'',image_storage_path:null,banner_storage_path:null,seo_title:null,seo_description:null,sort_position:2},
 {id:'40000000-0000-4000-8000-000000000004',parent_id:null,name:'Denim',slug:'denim-shirt',published:true,description:'',image_storage_path:null,banner_storage_path:null,seo_title:null,seo_description:null,sort_position:3},
 {id:'40000000-0000-4000-8000-000000000005',parent_id:null,name:'Solid',slug:'solid-shirt',published:true,description:'',image_storage_path:null,banner_storage_path:null,seo_title:null,seo_description:null,sort_position:4},
 {id:'40000000-0000-4000-8000-000000000006',parent_id:null,name:'Print',slug:'print-shirt',published:true,description:'',image_storage_path:null,banner_storage_path:null,seo_title:null,seo_description:null,sort_position:5},
 {id:'40000000-0000-4000-8000-000000000003',parent_id:null,name:'Check',slug:'check-shirt',published:true,description:'',image_storage_path:null,banner_storage_path:null,seo_title:null,seo_description:null,sort_position:6},
 {id:'33333333-3333-4333-8333-333333333333',parent_id:null,name:'Pants',slug:'pants',published:true,description:'',image_storage_path:null,banner_storage_path:null,seo_title:null,seo_description:null,sort_position:7},
 {id:'80000000-0000-4000-8000-000000000001',parent_id:null,name:'Sneakers',slug:'sneakers',published:true,description:'',image_storage_path:null,banner_storage_path:null,seo_title:null,seo_description:null,sort_position:8},
 {id:'80000000-0000-4000-8000-000000000006',parent_id:null,name:'Belt',slug:'belts',published:true,description:'',image_storage_path:null,banner_storage_path:null,seo_title:null,seo_description:null,sort_position:9},
 {id:'80000000-0000-4000-8000-000000000007',parent_id:null,name:'Wallet',slug:'wallets',published:true,description:'',image_storage_path:null,banner_storage_path:null,seo_title:null,seo_description:null,sort_position:10},
 {id:'80000000-0000-4000-8000-000000000008',parent_id:null,name:'Watches',slug:'watches',published:true,description:'',image_storage_path:null,banner_storage_path:null,seo_title:null,seo_description:null,sort_position:11},
];
beforeEach(()=>{vi.stubEnv('VERCEL_ENV','production');vi.stubEnv('CLAUDE_DESIGN_PREVIEW','1');vi.stubEnv('SUPABASE_URL','https://euoannuvovsbwxjqnriw.supabase.co');vi.stubEnv('SUPABASE_PUBLISHABLE_KEY','sb_publishable_isolated_unit_fixture');});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
function feeds(thrift:unknown[],admin:unknown[]){vi.stubGlobal('fetch',vi.fn(async(url:string)=>new Response(JSON.stringify(url.includes('/rpc/published_thrift_catalogue')?thrift:url.includes('/rpc/published_admin_catalogue')?admin:url.includes('/rest/v1/categories')?categoryRows:[]),{status:200})));}
it('casual-shirt is available when only admin-published products exist',async()=>{feeds([],[adminRow]);
 expect((await dataSource.getCategoryBySlug('casual-shirt'))?.available).toBe(true);
 expect((await dataSource.getCategoryBySlug('pants'))?.available).toBe(false);});
it('admin-published shirts list under /category/casual-shirt when the allowlist is empty',async()=>{feeds([],[adminRow]);
 const casual=await dataSource.getProducts({categorySlugs:['casual-shirt']});
 expect(casual.items.map(p=>p.id)).toEqual([adminRow.id]);
 expect(casual.facets.categories.find(c=>c.slug==='casual-shirt')?.count).toBe(1);
 expect(casual.facets.sizes).toContain('M');
 expect((await dataSource.getProducts({})).total).toBe(1);});
it('a non-shirt category never lists admin-published shirts',async()=>{feeds([],[adminRow]);
 expect((await dataSource.getProducts({categorySlugs:['pants']})).total).toBe(0);
 expect((await dataSource.getProducts({categorySlugs:['sneakers']})).total).toBe(0);});
it('allowlist shirts list on /shop but on no type page',async()=>{feeds([thriftRow],[]);
 // The allowlist fixture carries the legacy categoryId "cat-shirts",
 // which matches no category now — it shows on /shop only.
 expect((await dataSource.getCategoryBySlug('casual-shirt'))?.available).toBe(true);
 expect((await dataSource.getProducts({categorySlugs:['casual-shirt']})).items.map(p=>p.id)).toEqual([]);
 expect((await dataSource.getProducts({})).items.map(p=>p.id)).toEqual([thriftRow.id]);
 expect(await dataSource.getCategoryBySlug('shirts')).toBeNull();});
it('a genuinely empty catalogue still shows type pages as coming soon',async()=>{feeds([],[]);
 expect((await dataSource.getCategoryBySlug('casual-shirt'))?.available).toBe(false);
 expect((await dataSource.getCategoryBySlug('casual-shirt'))?.catalogueUnavailable).toBe(false);
 expect((await dataSource.getProducts({categorySlugs:['casual-shirt']})).total).toBe(0);});
it('a failed feed is unavailable, not coming soon',async()=>{vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new Error('offline')));
 const casual=await dataSource.getCategoryBySlug('casual-shirt');
 expect(casual?.available).toBe(false);
 expect(casual?.catalogueUnavailable).toBe(true);});
