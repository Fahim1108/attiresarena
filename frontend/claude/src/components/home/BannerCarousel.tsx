"use client";

import {ChevronLeft,ChevronRight} from 'lucide-react';
import {useEffect,useRef,useState} from 'react';
import {SmartImage} from '@/components/ui';
import type {HeroSettings} from '@/types';

/** Side arrows overlay the banner frame's left/right edges, vertically
    centred (Fahim 2026-11-28). Still no controls below the banner: no
    slide dots, no pause/play — the banner autoplays, swipes, and answers
    arrow keys; below it the categories follow directly. The section
    keeps a small 16px bottom gap (pb-4, Fahim 2026-11-28): the live
    homepage renders the hero above the catalogue flow (hero is filtered
    out of HomepageView's space-y list), so without it the categories
    would touch the banner. */
export function BannerCarousel({hero}:{hero:HeroSettings}) {
  const [index,setIndex]=useState(0);
  const [hovered,setHovered]=useState(false);
  const [focused,setFocused]=useState(false);
  // Bumped on every manual navigation so the autoplay effect below restarts
  // its interval: a manual advance gets a full fresh autoplay window.
  const [cycle,setCycle]=useState(0);
  const touch=useRef<{x:number;y:number}|null>(null);
  const count=hero.slides.length;
  const active=count?index%count:0;
  const go=(delta:number)=>{setCycle(c=>c+1);setIndex(current=>(current+delta+count)%count);};
  useEffect(()=>{
    if(count<2||hovered||focused||!hero.autoplayMs)return;
    const media=window.matchMedia('(prefers-reduced-motion: reduce)');
    let timer:number|undefined;
    const sync=()=>{
      // Start/stop only on a real running-state change: visibility and
      // media events can fire while the timer is already running, and
      // restarting the interval on each one delayed the first advance.
      if(media.matches||document.hidden){window.clearInterval(timer);timer=undefined;return;}
      if(timer!==undefined)return;
      timer=window.setInterval(()=>setIndex(current=>(current+1)%count),hero.autoplayMs);
    };
    sync();media.addEventListener('change',sync);document.addEventListener('visibilitychange',sync);
    return ()=>{window.clearInterval(timer);media.removeEventListener('change',sync);document.removeEventListener('visibilitychange',sync);};
  },[count,hovered,focused,hero.autoplayMs,cycle]);
  if(!count)return null;
  return <section aria-label="Attires Arena campaigns" aria-roledescription="carousel" className="bg-white pb-4"
    onPointerEnter={e=>{if(e.pointerType==='mouse')setHovered(true);}} onPointerLeave={()=>setHovered(false)}
    onFocusCapture={()=>setFocused(true)} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocused(false);}}
    onKeyDown={e=>{if(e.key==='ArrowLeft'){e.preventDefault();go(-1);}if(e.key==='ArrowRight'){e.preventDefault();go(1);}}}>
    {/* The artwork is 16:9 and must stay whole (contact strip along the bottom edge), so the frame matches that ratio: object-contain then fills it edge-to-edge at every width — no side gaps and no crop. The old fixed clamp heights left ~350px white gaps on each side at 1440px. */}
    <div data-banner-frame className="relative mx-auto aspect-video w-full overflow-hidden bg-white [touch-action:pan-y]"
      onTouchStart={e=>{const t=e.touches[0];if(t)touch.current={x:t.clientX,y:t.clientY};}}
      onTouchEnd={e=>{const t=e.changedTouches[0],start=touch.current;touch.current=null;if(!t||!start)return;const dx=t.clientX-start.x,dy=t.clientY-start.y;if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy))go(dx<0?1:-1);}}
      onTouchCancel={()=>{touch.current=null;}}>
      {hero.slides.map((slide,i)=>{
        // HERO SPEED (PageSpeed 2026-12-04: mobile Performance 69):
        // static campaign banners are 1920px / ~314 KiB but render
        // ~721px wide on phones, so they now go through the image
        // optimizer (sizes=100vw picks a phone-size variant; desktop
        // still gets a sharp large one). Admin-uploaded slides
        // (/api/banner-media/…) stay unoptimized: those bytes are
        // visibility-policy-gated with a 60s cache bound, and the
        // optimizer must not add a second cache layer over them.
        // Mount only the active slide and the next one, so first
        // paint fetches one banner, not all three at once; the next
        // slide stays pre-mounted for smooth autoplay. A manual jump
        // to a non-next slide loads its image on demand.
        const showImage=i===active||i===(active+1)%count;
        const staticBanner=slide.image.src.startsWith('/banners/');
        return <div key={slide.id} role="group" aria-roledescription="slide" aria-label={`${i+1} of ${count}: ${slide.title}`} aria-hidden={i!==active} inert={i!==active}
        className={`absolute inset-0 transition-[opacity,transform] duration-500 ease-out motion-reduce:transition-none motion-reduce:translate-x-0 ${i===active?'translate-x-0 opacity-100':'pointer-events-none translate-x-[2%] opacity-0'}`}>
        {showImage && <SmartImage src={slide.image.src} alt={slide.image.alt} fill sizes="100vw" priority={i===0} loading={i===0?undefined:'lazy'} unoptimized={!staticBanner} className="object-contain" />}
      </div>;})}
      {/* Side arrows (Fahim 2026-11-28): small semi-transparent circles
          with a dark chevron, overlaid on the frame edges and vertically
          centred, so they never cover the contact strip along the bottom
          edge of the artwork. Real buttons (keyboard-accessible); they use
          the same go() as the arrow keys/swipe, so a manual advance
          restarts the autoplay window. No pause button, no dots. */}
      {count>1&&<>
        <button type="button" aria-label="Previous slide" onClick={()=>go(-1)} className="absolute left-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/75 text-ink shadow-sm transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:left-3 sm:h-10 sm:w-10">
          <ChevronLeft className="h-5 w-5" aria-hidden />
        </button>
        <button type="button" aria-label="Next slide" onClick={()=>go(1)} className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/75 text-ink shadow-sm transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:right-3 sm:h-10 sm:w-10">
          <ChevronRight className="h-5 w-5" aria-hidden />
        </button>
      </>}
    </div>
  </section>;
}
