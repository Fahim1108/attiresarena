import { Notice } from "@/components/admin/ui";
import { LayoutTabs } from "@/components/admin/LayoutTabs";
import {
  ErrorPageForm,
  FooterLinksForm,
  NavigationLinksForm,
} from "@/components/admin/layout-forms";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/design-system/Card";
import { PageHeader } from "@/components/design-system/PageHeader";
import { requireStaff } from "@/lib/admin/authorization";
import { areaRoles } from "@/lib/admin/constants";
import {
  getLayoutSettings,
  saveErrorPage,
  saveLayoutSettingJson,
} from "@/lib/admin/layout-settings";
import {
  FOOTER_LINKS_SCHEMA,
  NAV_LINKS_SCHEMA,
  resolveErrorPage,
} from "@/lib/admin/reference-adapt";

export default async function AppearanceLayoutPage() {
  // Layout editors need the content area (settings staff are owners, who
  // are in every area). Staff outside both areas are redirected, like
  // every other admin tool page.
  await requireStaff([
    ...new Set([...areaRoles("content"), ...areaRoles("settings")]),
  ]);
  const settings = await getLayoutSettings();
  const parsedNavigation = NAV_LINKS_SCHEMA.safeParse(settings?.navigation_links);
  const navigationLinks = parsedNavigation.success ? parsedNavigation.data : [];
  const parsedFooter = FOOTER_LINKS_SCHEMA.safeParse(settings?.footer_links);
  const footerLinks = parsedFooter.success ? parsedFooter.data : [];
  const error404 = resolveErrorPage(settings?.error_404);

  return (
    <main id="main" tabIndex={-1} className="aa-main aa-main--ds">
      <div className="space-y-6">
        <PageHeader
          title="Layout"
          description="Menu, footer and error page."
        >
          <p className="text-[13px] font-medium text-admin-text-secondary">
            Appearance
          </p>
        </PageHeader>
        <LayoutTabs current="navigation" />
        <Notice kind="info">
          Edit menu, footer and 404 page.
        </Notice>
        {settings === null ? (
          <Notice kind="warning">
            Layout could not be loaded.
          </Notice>
        ) : null}

        <div id="navigation" style={{ scrollMarginTop: "1rem" }}>
          <Card>
            <CardHeader>
              <CardTitle headingLevel="h2">Navigation</CardTitle>
              <CardDescription>
                Header navigation links with optional sub-links.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Notice kind="info">
                Changes show on the site.
              </Notice>
              <NavigationLinksForm
                initial={navigationLinks}
                action={saveLayoutSettingJson}
              />
            </CardContent>
          </Card>
        </div>

        <div id="footer-links" style={{ scrollMarginTop: "1rem" }}>
          <Card>
            <CardHeader>
              <CardTitle headingLevel="h2">Footer Links</CardTitle>
              <CardDescription>
                Grouped links for the storefront footer.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Notice kind="info">
                Changes show on the site.
              </Notice>
              <FooterLinksForm
                initial={footerLinks}
                action={saveLayoutSettingJson}
              />
            </CardContent>
          </Card>
        </div>

        <div id="error-pages" className="space-y-6" style={{ scrollMarginTop: "1rem" }}>
          <Card>
            <CardHeader>
              <CardTitle headingLevel="h2">Error Pages — 404</CardTitle>
              <CardDescription>
                Title and subtitle for the storefront &apos;page not found&apos; page.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Notice kind="info">
                Changes show on the site.
              </Notice>
              <ErrorPageForm
                storageKey="error_404"
                initial={error404}
                action={saveErrorPage}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle headingLevel="h2">Error Pages — 403</CardTitle>
              <CardDescription>
                Title and subtitle for a future &apos;access denied&apos; page.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Notice kind="info">
                No 403 page yet.
              </Notice>
            </CardContent>
          </Card>
        </div>
      </div>
    </main>
  );
}
