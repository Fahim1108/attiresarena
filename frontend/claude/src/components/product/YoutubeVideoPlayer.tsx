/* eslint-disable @next/next/no-img-element -- YouTube thumbnails are external (i.ytimg.com); next/image would need a remotePatterns config change. Plain lazy <img> with an onError fallback chain. */
"use client";

import { Play } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import {
  isYoutubeVideoId,
  youtubeEmbedUrl,
  youtubeThumbnailUrl,
  type YoutubeThumbnailQuality,
} from "@/lib/youtube-video";

/**
 * Click-to-load YouTube player. Before activation it renders the real
 * video thumbnail (i.ytimg.com) with a play button overlay — still no
 * iframe and no YouTube script; the thumbnail image is the only
 * third-party request, made when the slide renders. Activation (click,
 * Enter or Space on the native button) swaps in the privacy-enhanced
 * youtube-nocookie embed with no autoplay. Honors reduced motion by
 * having no auto-motion at all. Renders nothing for an invalid video ID.
 *
 * Thumbnail fallback: maxres (1280x720) first, then hq (480x360) when
 * YouTube has no maxres image for the video, then the plain button
 * look when both fail to load.
 *
 * The facade fills its parent: callers control the aspect ratio
 * (gallery slide: 4/5; admin preview: 16/9).
 */
export function YoutubeVideoPlayer({
  videoId,
  title,
  label = "Watch product video",
}: {
  videoId: string;
  /** Accessible name context, e.g. the product name. */
  title: string;
  label?: string;
}) {
  const [activated, setActivated] = useState(false);
  const [thumbQuality, setThumbQuality] =
    useState<YoutubeThumbnailQuality | null>("maxres");
  const embedUrl = youtubeEmbedUrl(videoId);
  if (!isYoutubeVideoId(videoId) || !embedUrl) return null;
  const thumbUrl = thumbQuality
    ? youtubeThumbnailUrl(videoId, thumbQuality)
    : null;

  if (!activated) {
    return (
      <button
        type="button"
        onClick={() => setActivated(true)}
        aria-label={`${label}: ${title}`}
        className="relative flex h-full w-full flex-col items-center justify-center gap-3 overflow-hidden bg-[#F4F2F0] text-ink transition-[background-color] hover:bg-[#ECE8E4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
      >
        {thumbUrl && (
          <>
            <img
              src={thumbUrl}
              alt=""
              aria-hidden
              draggable={false}
              loading="lazy"
              onError={() =>
                setThumbQuality((q) => (q === "maxres" ? "hq" : null))
              }
              className="absolute inset-0 h-full w-full object-cover"
            />
            <span aria-hidden className="absolute inset-0 bg-black/30" />
          </>
        )}
        <span
          aria-hidden
          className="relative flex h-16 w-16 items-center justify-center rounded-full bg-primary text-white shadow-sm"
        >
          <Play className="ml-1 h-7 w-7 fill-current" />
        </span>
        <span
          className={cn(
            "relative text-sm font-medium",
            thumbUrl && "text-white drop-shadow",
          )}
        >
          {label}
        </span>
        <span
          className={cn(
            "relative text-xs",
            thumbUrl ? "text-white/85 drop-shadow" : "text-ink-muted",
          )}
        >
          Plays on YouTube
        </span>
      </button>
    );
  }

  return (
    <iframe
      src={embedUrl}
      title={`${title} — product video`}
      className="h-full w-full border-0"
      loading="lazy"
      allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
      allowFullScreen
    />
  );
}
