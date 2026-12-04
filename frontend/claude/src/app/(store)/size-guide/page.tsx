import type { Metadata } from "next";
import { logo, site } from "@/config";
import { officialShirtSizeGuide } from "@/config/shirt-size-guide";
import { InfoHeader } from "@/components/info/InfoPage";
import { SizeGuideTable } from "@/components/product/SizeGuideTable";
import { buildPageMetadata, resolveDefaultOgImage, resolveTwitterCard } from "@/lib/seo";
import { getStorefrontContent } from "@/lib/store-settings";

export async function generateMetadata(): Promise<Metadata> {
  const content = await getStorefrontContent();
  return buildPageMetadata({
    siteName: site.name,
    path: "/size-guide",
    title: "Shirt Size Guide",
    description:
      "Attires Arena shirt size guide: chest and length measurements in inches for sizes S to 10XL.",
    defaultImage: resolveDefaultOgImage(content?.settings, logo.badge, site.name),
    twitterCard: resolveTwitterCard(content?.settings) ?? "summary_large_image",
  });
}

export default function SizeGuidePage() {
  return (
    <>
      <InfoHeader
        title="Size Guide"
        eyebrow="Help Centre"
        intro="Chest and length measurements for our shirts. Every product page also shows its own Size Guide with the same measurements."
      />
      <div className="container max-w-3xl py-10">
        <SizeGuideTable guide={officialShirtSizeGuide} />
        <p className="mt-6 text-sm leading-6 text-ink-muted">
          Individual thrift garments may vary in measurements. Please check the
          actual product measurements when available, and if you are between
          sizes we recommend sizing up.
        </p>
      </div>
    </>
  );
}
