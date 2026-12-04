import { Notice } from "@/components/admin/ui";
import {
  RedirectAutoForm,
  RedirectForm,
  type RedirectFormInitial,
} from "@/components/admin/system/redirect-forms";
import { RedirectList } from "@/components/admin/system/redirect-list";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/design-system/Card";
import { PageHeader } from "@/components/design-system/PageHeader";
import {
  getRedirectAuto,
  getRedirects,
  saveRedirect,
} from "@/lib/admin/redirects";
import { setRedirectAuto } from "@/lib/admin/layout-settings";

export default async function RedirectsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const editId = typeof params.edit === "string" ? params.edit : "";
  const [redirects, autoEnabled] = await Promise.all([
    getRedirects(),
    getRedirectAuto(),
  ]);
  const editing = (redirects ?? []).find((redirect) => redirect.id === editId);
  const initial: RedirectFormInitial | null = editing
    ? {
        id: editing.id,
        source_path: editing.source_path,
        target_path: editing.target_path,
        code: editing.code,
        active: editing.active,
      }
    : null;

  return (
    <main id="main" tabIndex={-1} className="aa-main aa-main--ds">
      <div className="space-y-6">
        <PageHeader
          title="Redirects"
          description="URL redirects."
        >
          <p className="text-[13px] font-medium text-admin-text-secondary">
            System
          </p>
        </PageHeader>
        <Notice kind="info">
          Old links go to new pages.
        </Notice>
        <Card>
          <CardHeader>
            <CardTitle headingLevel="h2">Automatic redirects</CardTitle>
            <CardDescription>
              On = redirects work.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <RedirectAutoForm enabled={autoEnabled} action={setRedirectAuto} />
          </CardContent>
        </Card>
        {editing ? (
          <Card>
            <CardHeader>
              <CardTitle headingLevel="h2">{`Edit redirect — ${editing.source_path}`}</CardTitle>
            </CardHeader>
            <CardContent>
              <RedirectForm action={saveRedirect} initial={initial} />
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle headingLevel="h2">Add redirect</CardTitle>
            </CardHeader>
            <CardContent>
              <RedirectForm action={saveRedirect} initial={null} />
            </CardContent>
          </Card>
        )}
        <Card>
          <CardHeader>
            <CardTitle headingLevel="h2">Active redirects</CardTitle>
          </CardHeader>
          <CardContent>
            {redirects === null ? (
              <Notice kind="warning">
                Redirects could not be loaded.
              </Notice>
            ) : (
              <RedirectList
                redirects={redirects}
                emptyTitle="No redirects yet"
                emptyDescription="Add a redirect."
                editHref={(id) => `/admin/system/redirects?edit=${id}`}
              />
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
