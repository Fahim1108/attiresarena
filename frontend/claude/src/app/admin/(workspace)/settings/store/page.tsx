import { Notice } from "@/components/admin/ui";
import {
  DeliverySettingsForm,
  PaymentNumbersForm,
  StoreSettingsForm,
} from "@/components/admin/settings/forms";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/design-system/Card";
import { PageHeader } from "@/components/design-system/PageHeader";
import {
  getStoreSettingsMap,
  saveDeliverySettings,
  saveStoreSettings,
} from "@/lib/admin/settings";

export default async function StoreSettingsPage() {
  const settings = await getStoreSettingsMap();

  return (
    <main id="main" tabIndex={-1} className="aa-main aa-main--ds">
      <div className="space-y-6">
        <PageHeader
          title="Store settings"
          description="Contact and footer."
        >
          <p className="text-[13px] font-medium text-admin-text-secondary">
            Settings
          </p>
        </PageHeader>
        <Notice kind="info">
          Changes show on the site — except Delivery charges below, which
          are stored only and do not change checkout until approved.
        </Notice>
        {settings === null ? (
          <Notice kind="warning">
            Settings could not be loaded. Try again later.
          </Notice>
        ) : (
          <>
            <Card>
              <CardHeader>
                <CardTitle headingLevel="h2">Payment &amp; WhatsApp Numbers</CardTitle>
              </CardHeader>
              <CardContent>
                <PaymentNumbersForm action={saveStoreSettings} settings={settings} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle headingLevel="h2">Contact, socials and footer</CardTitle>
              </CardHeader>
              <CardContent>
                <StoreSettingsForm action={saveStoreSettings} settings={settings} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle headingLevel="h2">Delivery charges</CardTitle>
              </CardHeader>
              <CardContent>
                <DeliverySettingsForm action={saveDeliverySettings} settings={settings} />
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </main>
  );
}
