import Link from "next/link";
import { Card, CardContent } from "@/components/design-system/Card";
import { PageHeader } from "@/components/design-system/PageHeader";

export const metadata = { title: "Activity log" };

/**
 * REMOVED (owner item 13): the Activity log was removed from the admin UI.
 * This page stays as an explicit note instead of a silent redirect to
 * /admin (admin-findings C, 2026-12-17), so a bookmarked /admin/audit
 * link explains where the log went instead of bouncing with no
 * explanation. The underlying admin_audit_logs records are untouched
 * and are still written by the admin RPCs — only this viewing page
 * was removed. Do NOT restore the list here without Fahim's approval.
 */
export default function AuditPage() {
  return (
    <main id="main" tabIndex={-1} className="aa-main aa-main--ds">
      <div className="space-y-6">
        <PageHeader title="Activity log">
          <p className="text-[13px] font-medium text-admin-text-secondary">
            System
          </p>
        </PageHeader>
        <Card>
          <CardContent>
            <p>
              The activity log was removed from the admin panel, so there
              is no activity list to show here.
            </p>
            <p>
              Admin actions are still recorded in the audit log in the
              database; only this viewing page was removed.
            </p>
            <p>
              <Link href="/admin">Back to the dashboard</Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
