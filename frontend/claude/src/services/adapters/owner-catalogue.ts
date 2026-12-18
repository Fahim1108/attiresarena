import {readLiveReviewDrafts,projectSavedReview} from "./live-review-thrift";
import "server-only";
import { placeCheckoutOrder } from "../checkout";
import { isProductionStorefront, reviewInventoryEnabled } from "@/lib/storefront-policy";
import { officialShirtSizeGuide } from "@/config/shirt-size-guide";
import { previewPaymentConfiguration, previewReceivingConfiguration, productionPaymentConfiguration } from "@/config/payment-receiving";
import { unavailableServices } from "./unavailable";
import { customerServices } from "./customer";
import {campaignHero} from '@/config/campaign-banners';
import {reviewShirts} from './review-thrift';
import {publishedShirts,approvedReviews,readPublishedFeed} from './published-thrift';
import {mergeStorefrontFeed} from '@/lib/catalog-publication';
import {toMerchandisingCandidates} from '@/lib/merchandising';

import {storeCategories} from '@/config/catalogue';
import {defaultStorefrontSettings} from '@/config';
import {queryProducts} from '@/lib/catalog-query';
import {isProductListingCategory} from '@/lib/category-hierarchy';
import {getPublishedCategoriesResult,mergeDbCategories,getStorefrontContent,settingText} from '@/lib/store-settings';
import {publishedAvailable} from '@/lib/catalogue-dimensions';
import {categoryNavItems} from '@/lib/category-hierarchy';
import type {Category,Product} from '@/types';
import type {StorefrontDataSource} from '../types';

/** Verified publications supersede the matching design-review copy, never duplicate it. The merged list is the allowlist feed UNION published admin products (allowlist wins on collision); feedUnavailable is true only when BOTH feed data calls fail. */
export async function browsableShirtsWithStatus(options:{liveReview?:boolean}={}):Promise<{products:Product[];feedUnavailable:boolean}>{
 const feed=await readPublishedFeed();
 const published=mergeStorefrontFeed(feed.allowlist,feed.published);
 const slugs=new Set(published.map(p=>p.slug));
 let review=reviewInventoryEnabled()?reviewShirts():[];
 if(reviewInventoryEnabled()&&options.liveReview!==false){
  const saved=await readLiveReviewDrafts();
  if(saved!==null)review=saved.filter(item=>item.status!=='archived').flatMap(item=>{
   const base=review.find(p=>p.slug===item.source_id.toLowerCase());
   return base?[projectSavedReview(item,base)]:[];
  });
 }
 return {products:[...published,...review.filter(p=>!slugs.has(p.slug))],feedUnavailable:feed.feedUnavailable};
}
export async function browsableShirts(options:{liveReview?:boolean}={}){
 return (await browsableShirtsWithStatus(options)).products;
}
/** DB-driven categories: published rows override the static config (name, description, photo, banner, SEO, order); the static config is the fallback when the read fails. Static ids are kept by the merge — product filtering keys off them.
 * ROUND-2 FIX (Preview 2026-11-21: chips (0) + sub-pages "Coming Soon"):
 * the old static `categories` const (available ONLY for shirts) was
 * returned verbatim in review mode (every Vercel Preview: vercel.json
 * sets CLAUDE_DESIGN_PREVIEW=1), so getCategories() marked Casual /
 * Formal / Check available=false and getProducts() faceted against
 * the static ids (cat-casual-shirt…) while admin products carry DB
 * UUIDs — zero matches, zero counts. Review mode now uses the same
 * DB-merged list + availability as production; the merge still falls
 * back to the static config when the read fails, and
 * applyCategoryAvailability keeps every non-shirt category
 * "coming soon" by design. */
async function liveCategories():Promise<Category[]>{
 // Hide (2026-12-13): the merge must know whether the categories read
 // succeeded — only a successful read may drop a static category, so
 // an unpublished primary really hides everywhere; a failed read
 // keeps the static fallback (see mergeDbCategories).
 const { rows, ok } = await getPublishedCategoriesResult();
 return mergeDbCategories(storeCategories, rows, { readOk: ok });
}

/**
 * Representative tile photo: every listing category shows a photo of
 * one of its OWN products (owner decision 2026-12-18 — no stock or
 * Google photos; the Google samples shown earlier are superseded).
 * Rule: the first product on the category's own listing page
 * (queryProducts with the category slug, default sort) that has a
 * photo. Stock is ignored on purpose — a temporarily sold-out shirt
 * still represents its category, so a tile never blanks out while
 * its only product is out of stock. A photo the admin stored on the
 * category itself always wins; only the generic mockup/illustration
 * is replaced. A category with no product keeps its mockup.
 */
export function applyRepresentativePhotos(cats:Category[],products:Product[]):Category[]{
 return cats.map((category)=>{
  if(!isProductListingCategory(category,cats))return category;
  const current=category.thumbnail?.src??"";
  const staticPhoto=storeCategories.find((s)=>s.slug===category.slug);
  const generic=new Set([staticPhoto?.thumbnail?.src,staticPhoto?.image?.src,"/images/categories/shirts.svg"].filter((src):src is string=>typeof src==="string"&&src.length>0));
  if(current&&!generic.has(current))return category;
  const representative=queryProducts(products,cats,[],{categorySlugs:[category.slug]}).items.find((p)=>p.defaultImages[0]!==undefined);
  const photo=representative?.defaultImages[0];
  if(!photo)return category;
  return {...category,thumbnail:{src:photo.src,alt:representative.name}};
 });
}

/** Listing availability, applied on top of the merged list. The six
 * promoted shirt categories (owner decision 2026-12-18) are the
 * only listing pages — every other category stays "coming soon" by
 * design. Hide/visible fix (2026-12-13): "available" means "this
 * page lists products", not "this category is visible" — nav/chips/
 * tiles never check it. */
function applyCategoryAvailability(cats:Category[],hasPublished:boolean,catalogueUnavailable:boolean):Category[]{
 return cats.map(c=>({...c,available:isProductListingCategory(c,cats)&&hasPublished,catalogueUnavailable}));
}

/** Explicit owner inventory curation. Source order is not represented as a publication timestamp. Real publications sort newest-first by createdAt (the projector's published_at); design-review fixtures keep slug order after them. Featured prefers products badged "Featured Product" in admin; the fixture preview slice remains only when nothing is flagged. */
export function curatedInventoryCollection(products:Product[],kind:'new-arrivals'|'featured'|'best-sellers',limit=8){
 if(kind==='best-sellers')return [];
 // The limit is the caller's: it defaults to 8 (one rail), but a caller
 // that paginates (the homepage) may ask for the whole pool — the hard
 // ceiling is 500, the same ceiling the homepage catalogue fetch uses.
 const capped=Math.max(0,Math.min(limit,500));
 const fixtures=products.filter(p=>/^aa-shirt-\d{3}$/.test(p.slug)).sort((a,b)=>a.slug.localeCompare(b.slug));
 const real=products.filter(p=>!p.reviewOnly);
 const byRecency=(a:Product,b:Product)=>{
  const pa=Date.parse(a.createdAt); const pb=Date.parse(b.createdAt);
  if(Number.isFinite(pa)&&Number.isFinite(pb)&&pa!==pb)return pb-pa;
  if(Number.isFinite(pa))return -1;
  if(Number.isFinite(pb))return 1;
  return a.slug.localeCompare(b.slug);
 };
 if(kind==='new-arrivals'){
  const ranked=[...real].sort(byRecency);
  const seen=new Set(ranked.map(p=>p.slug));
  return [...ranked,...fixtures.filter(p=>!seen.has(p.slug))].slice(0,capped);
 }
 const flagged=real.filter(p=>p.isFeatured).sort(byRecency);
 return (flagged.length?flagged:fixtures.slice(8)).slice(0,capped);
}
export const ownerCatalogue:StorefrontDataSource={...unavailableServices,...customerServices,
 // Real orders only when the checkout gate opens (staging or production path); otherwise this reports "not connected".
 async placeOrder(payload){return placeCheckoutOrder(payload);},
 async getHomepageProducts(){return toMerchandisingCandidates((await browsableShirtsWithStatus()).products);},
 async getProducts(query={}){
  const {products,feedUnavailable}=await browsableShirtsWithStatus();
  // Category facets resolve slugs through the same DB-driven list the
  // category pages use, so a published DB-only category appears as a
  // filter option. Review mode keeps the static taxonomy (fixtures).
  const cats=await liveCategories();
  // Provisional preview sizes and visually proposed metadata never satisfy verified facets.
  const requiresVerified=Boolean(query.sizes?.length||query.shirtType||query.collection);
  const verified=products.filter(p=>!p.reviewOnly&&publishedAvailable(p));
  const result=queryProducts(requiresVerified?verified:products,cats,[],query);
  const sizes=queryProducts(verified,cats,[],query).facets;
  return {...result,facets:{...result.facets,sizes:sizes.sizes,sizeLabels:sizes.sizeLabels},catalogueUnavailable:feedUnavailable};
 },
 async getProductBySlug(slug){return (await browsableShirts()).find(p=>p.slug===slug)??null;},
 async getProductsByIds(ids){return (await browsableShirts()).filter(p=>ids.includes(p.id));},
 async getRelatedProducts(){return [];},
 async getCollection(kind,limit=8){return curatedInventoryCollection(await browsableShirts(),kind,limit);},
 async searchSuggestions(term,limit=6){const products=await browsableShirts();const cats=await liveCategories().catch(()=>[] as Category[]);return products.filter(p=>p.name.toLowerCase().includes(term.toLowerCase())).slice(0,limit).map(p=>({slug:p.slug,name:p.name,price:p.price,image:p.defaultImages[0]!,categoryName:cats.find(c=>c.id===p.categoryId)?.name??(p.categoryId==='cat-shirts'?'Shirts':'')}));},
 async getBrands(){return [];},async getBrandBySlug(){return null;},
 async getReviews(id){
  // Merged published feed (allowlist UNION admin-published): reviews
  // for admin-published products must display too. Design-review
  // fixtures (reviewOnly, non-UUID ids) are not in the merged feed,
  // so they still yield []. Non-published ids yield [].
  const feed=await readPublishedFeed();
  return mergeStorefrontFeed(feed.allowlist,feed.published).some(p=>p.id===id)?approvedReviews(id):[];
 },async getInitialCart(){return [];},
 async getCategories(){
  // No review-mode shortcut: the old early return served the static
  // list with only Shirts available, which rendered every shirt
  // sub-category page as "Coming Soon" on Preview (see liveCategories
  // note above). The live path below applies the same availability
  // in review and production; with no DB rows the merge falls back
  // to the static config unchanged.
  // Category availability reflects the whole browsable catalogue
  // (allowlist UNION admin-published), the same list /shop and the
  // homepage render — not the allowlist alone. The allowlist is empty
  // on production while admin-published shirts are live, which left
  // /category/casual-shirt on "Coming Soon" while /shop showed 22 products.
  // feedUnavailable is true only when BOTH feed sources fail, exactly
  // as browsableShirtsWithStatus reports it.
  const {products,feedUnavailable}=await browsableShirtsWithStatus();
  const hasPublished=products.length>0;
  // DB-driven categories merged over the static config (name,
  // description, photo, banner, SEO, order) — liveCategories() already
  // merges stored category SEO via mergeDbCategories, so the M-A
  // published_categories() RPC read stays as the fail-safe path
  // (readPublishedCategories) rather than a second merge here.
  return applyCategoryAvailability(applyRepresentativePhotos(await liveCategories(),products),hasPublished,feedUnavailable);
 },async getCategoryBySlug(slug){return (await this.getCategories()).find(c=>c.slug===slug)??null;},
 async getSizeGuide(id){return id==='tops'?officialShirtSizeGuide:null;},
 async getManualPaymentConfiguration(){
  // Admin-set receiving numbers (store_settings bkash_number /
  // nagad_number) win; env vars are only the fallback when the DB value
  // is missing/invalid (see config/payment-receiving). This same
  // configuration gates checkout display AND the server order action,
  // so an admin change applies to both. A failed settings read falls
  // back to env, never to a hardcoded number.
  const content=await getStorefrontContent().catch(()=>null);
  const adminNumbers={bkashNumber:settingText(content?.settings,'bkash_number'),nagadNumber:settingText(content?.settings,'nagad_number')};
  const configuration=previewPaymentConfiguration(previewReceivingConfiguration(adminNumbers));
  // Owner decision 2026-11-19: advance payment (TxID + sender number) is
  // required before any order can be placed. With no valid numbers,
  // collection stays off and no order can be placed. Preview stays
  // fail-closed as before.
  if(isProductionStorefront())return productionPaymentConfiguration(configuration.policy,adminNumbers);
  return reviewInventoryEnabled()?configuration:{...configuration,destinations:[],available:false};
 },
 async getHomepageConfiguration(){const s=await this.getStorefrontSettings();return {sections:s.homepage,hero:s.hero,promoBanners:s.promoBanners,valueProps:s.valueProps};},
 async getStorefrontSettings(){
  const verified=(await publishedShirts()).filter(p=>!p.reviewOnly&&publishedAvailable(p));
  // Owner request 2026-12-04: every primary category from admin
  // appears in the navigation (desktop + mobile hamburger), with
  // its secondary names as hover/tap children — dynamic from the
  // merged category list, never a hardcoded Shirts-only menu. The
  // categories read is React cache()d per request (see
  // store-settings.ts), so this adds no extra Supabase round-trip
  // on pages that already read categories.
  const categoryNav=categoryNavItems(await liveCategories());
  const winter=verified.some(p=>p.collectionSlugs?.includes('winter'));
  return {...defaultStorefrontSettings,
   // Owner-approved home description (Fahim, 2026-11-19 — target search
   // phrases). This is the sentence that actually reaches the layout
   // metadata on the live adapter (it overrides brand.ts); keep it in
   // sync with site.description in src/config/brand.ts.
   description:'Best thrift collection in Bangladesh — individual thrift shirts at reasonable prices, delivered across Bangladesh.',
   commerce:{...defaultStorefrontSettings.commerce,demoCoupons:[]},
   footer:{...defaultStorefrontSettings.footer,columns:defaultStorefrontSettings.footer.columns.map(c=>({...c,links:c.links.filter(l=>l.href!=='/collections/winter'||winter)}))},
   demo:{...defaultStorefrontSettings.demo,seedCart:false,showNotices:false},hero:campaignHero,
   homepage:defaultStorefrontSettings.homepage.map(s=>({...s,productIds:undefined,subtitle:undefined})),
   header:{...defaultStorefrontSettings.header,announcement:{...defaultStorefrontSettings.header.announcement,items:['Thrift Shirts','Carefully Selected','Individual Pieces']},navigation:defaultStorefrontSettings.header.navigation.flatMap(n=>n.label==='Men'?categoryNav:[n])},
  };
 },
};
