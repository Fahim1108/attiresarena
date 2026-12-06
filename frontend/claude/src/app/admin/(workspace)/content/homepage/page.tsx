import Link from "next/link";
import { StatusBadge, Notice } from "@/components/admin/ui";
import { LayoutTabs } from "@/components/admin/LayoutTabs";
import { AnnouncementForm } from "@/components/admin/content/forms";
import { HomepageSectionsForm } from "@/components/admin/content/HomepageSectionsForm";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/design-system/Card";
import { PageHeader } from "@/components/design-system/PageHeader";
import { getAnnouncementBarValue, getBanners, getHomepageSectionsValue } from "@/lib/admin/content";
import { saveAnnouncementBar, saveHomepageSections } from "@/lib/admin/settings";
import { header } from "@/config";
import { homepageSectionsConfigOrDefault } from "@/lib/homepage-sections";
import { getCategories, getProducts } from "@/services";
import { isLegacyFreeShippingAnnouncement } from "@/lib/store-settings";

export default async function HomepageContentPage() {
  const [announcement, banners, storedSections, catalogue, categories] = await Promise.all([
    getAnnouncementBarValue(),
    getBanners(),
    getHomepageSectionsValue(),
    getProducts({ pageSize: 500 }),
    getCategories(),
  ]);
  const sectionProducts = catalogue.items.map((product) => ({
    id: product.id,
    name: product.name,
  }));
  const sectionCategories = categories.map((category) => ({
    slug: category.slug,
    name: category.name,
  }));
  const heroBanners = (banners ?? []).filter((banner) => banner.placement === "hero");
  const fallbackText = header.announcement.left ?? "";

  return (
    <main id="main" tabIndex={-1} className="aa-main aa-main--ds">
      <div className="space-y-6">
        <PageHeader
          title="Homepage content"
          description="Announcement bar, hero slides and homepage sections."
        >
          <p className="text-[13px] font-medium text-admin-text-secondary">
            Content
          </p>
        </PageHeader>
        <LayoutTabs current="homepage-sections" />
        <Notice kind="info">
          Changes show on the site.
        </Notice>
        <Card>
          <CardHeader>
            <CardTitle headingLevel="h2">Announcement bar</CardTitle>
            <CardDescription>
              Top message bar.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <AnnouncementForm
              action={saveAnnouncementBar}
              initialText={announcement && !isLegacyFreeShippingAnnouncement(announcement.text) ? announcement.text : fallbackText}
              initialVisible={announcement?.visible ?? header.announcement.enabled}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <CardTitle headingLevel="h2">Hero slides</CardTitle>
              <CardDescription className="mt-1">
                Current hero slides.
              </CardDescription>
            </div>
            <Link className="aa-row-action shrink-0" href="/admin/content/banners">
              Manage banners
            </Link>
          </CardHeader>
          <CardContent>
            {banners === null ? (
              <Notice kind="warning">Banners could not be loaded. Try again later.</Notice>
            ) : heroBanners.length === 0 ? (
              <p className="text-sm leading-6 text-admin-text-secondary">
                No hero banner yet.
              </p>
            ) : (
              <ol className="list-decimal space-y-2 pl-6 text-sm leading-6">
                {heroBanners.map((banner) => (
                  <li key={banner.id}>
                    {banner.title}{" "}
                    <StatusBadge tone={banner.visible ? "success" : "neutral"}>
                      {banner.visible ? "Visible" : "Hidden"}
                    </StatusBadge>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle headingLevel="h2">Homepage sections</CardTitle>
            <CardDescription>
              Turn sections on or off, change their order, or add your own
              product and text sections. Save to apply on the homepage.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <HomepageSectionsForm
              action={saveHomepageSections}
              initial={homepageSectionsConfigOrDefault(storedSections)}
              products={sectionProducts}
              categories={sectionCategories}
            />
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
