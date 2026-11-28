import type { Metadata } from "next";
import "./admin.css";
import "./workspace.css";
import "./admin-panel.css";
import "./admin-ds.css";
// SPEED (2026-11-28): login.css and invoice.css are NOT imported here
// any more — they used to ship on every admin page. login.css is
// imported by the four auth pages that use .aa-login-* (sign-in, mfa,
// reset-password, accept-invite); invoice.css by the order detail page
// that renders the invoice (sales/orders/[id]).
import {isProductionStorefront} from '@/lib/storefront-policy';
export const metadata: Metadata = {
  title: "Administration | Attires Arena",
  robots: { index: false, follow: false },
};
export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className={'aa-admin'+(isProductionStorefront()?'':' aa-admin--workspace')}>{children}</div>;
}
