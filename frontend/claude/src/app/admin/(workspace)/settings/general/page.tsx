import Link from "next/link";
import { Download } from "lucide-react";
import { Notice } from "@/components/admin/ui";
import { Button } from "@/components/ui/Button";
import {
  ContactDetailsForm,
  GeneralDisplayForm,
  StoreNameForm,
} from "@/components/admin/settings/forms";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/design-system/Card";
import { PageHeader } from "@/components/design-system/PageHeader";
import {
  getStoreSettingsMap,
  saveGeneralDisplaySettings,
  saveStoreSettings,
} from "@/lib/admin/settings";

export default async function GeneralSettingsPage() {
  const settings = await getStoreSettingsMap();

  return (
    <main id="main" tabIndex={-1} className="aa-main aa-main--ds">
      <div className="space-y-6">
        <PageHeader
          title="General settings"
          description="Store name, contact details and display preferences. Only owners can change settings."
        >
          <p className="text-[13px] font-medium text-admin-text-secondary">
            Settings
          </p>
        </PageHeader>
        <Notice kind="info">
          SEO defaults and per-page overrides live under{" "}
          <Link href="/admin/marketing/seo">Marketing → SEO settings</Link>.
          Nothing on this page changes products, prices or checkout.
        </Notice>
        {settings === null ? (
          <Notice kind="warning">
            Settings could not be loaded. Try again later.
          </Notice>
        ) : (
          <>
            <Card>
              <CardHeader>
                <CardTitle headingLevel="h2">Store name</CardTitle>
              </CardHeader>
              <CardContent>
                <StoreNameForm action={saveStoreSettings} settings={settings} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle headingLevel="h2">Contact details</CardTitle>
              </CardHeader>
              <CardContent>
                <ContactDetailsForm action={saveStoreSettings} settings={settings} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle headingLevel="h2">Display preferences</CardTitle>
                <CardDescription>
                  Currency and timezone labels and the low-stock threshold display value. Display-only: these do not change prices, dates or inventory behaviour.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <GeneralDisplayForm
                  action={saveGeneralDisplaySettings}
                  settings={settings}
                />
              </CardContent>
            </Card>
          </>
        )}
        <Card>
          <CardHeader>
            <CardTitle headingLevel="h2">Manual backup</CardTitle>
            <CardDescription>
              Download one JSON file with products, orders, customers and
              settings to this device. Photo files are not included.
              Keep the file private — it contains customer details.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form method="post" action="/api/admin/backup">
              <Button
                type="submit"
                fullWidth
                className="sm:w-auto"
                leftIcon={<Download className="h-4 w-4" aria-hidden="true" />}
              >
                Download backup
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
