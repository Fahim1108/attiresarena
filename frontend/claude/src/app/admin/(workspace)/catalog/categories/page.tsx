import { listCategories } from "@/lib/admin/catalog-categories";
import {
  buildCategoryTree,
  flattenCategoryOptions,
} from "@/lib/admin/catalog-variants";
import { staffSession } from "@/lib/admin/access";
import { resolveDisplayData } from "@/lib/admin/sample-data";
import { sampleCatalogCategories } from "@/lib/admin/sample-catalogue";
import { Notice } from "@/components/admin/ui";
import { SampleBadge } from "@/components/admin/SampleBadge";
import { CategoryForm } from "@/components/admin/catalog/category-form";
import { CategoryList } from "@/components/admin/catalog/category-list";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/design-system/Card";
import { PageHeader } from "@/components/design-system/PageHeader";

export const metadata = { title: "Categories" };

export default async function CatalogCategoriesPage() {
  const live = await listCategories();
  await staffSession();
  // Null means UNAVAILABLE (not empty): labelled sample rows with no
  // working mutations, instead of the error boundary. A live empty
  // list stays an honest empty state.
  const display = resolveDisplayData(
    live?.categories ?? null,
    sampleCatalogCategories,
  );
  const isSample = display.isSample;
  const canManage = live?.canManage ?? false;
  const malformedRows = live?.malformedRows ?? 0;
  const tree = buildCategoryTree(display.items);

  return (
    <main id="main" tabIndex={-1} className="aa-main aa-main--ds">
      <div className="space-y-6">
        <PageHeader
          title="Categories"
          description="Manage product categories."
        >
          <p className="text-[13px] font-medium text-admin-text-secondary">
            Catalog
          </p>
        </PageHeader>

        {isSample ? (
          <div
            className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-admin-card border border-admin-border border-l-4 border-l-admin-primary bg-admin-soft-bg px-4 py-3 text-sm leading-6 text-admin-text"
            role="status"
          >
            <SampleBadge />
            <span>
              Could not load. Sample data only.
            </span>
          </div>
        ) : null}

        <Notice kind="info">
          Changes show on the site.
        </Notice>
        {!isSample && malformedRows > 0 ? (
          <Notice kind="warning">
            {malformedRows} categor{malformedRows === 1 ? "y" : "ies"} could
            not be read and {malformedRows === 1 ? "is" : "are"} hidden below.
            The categories shown are complete and editable.
          </Notice>
        ) : !isSample && !canManage ? (
          <Notice kind="warning">
            Your role can view categories but cannot change them.
          </Notice>
        ) : null}

        {canManage && !isSample ? (
          <Card>
            <CardHeader>
              <CardTitle headingLevel="h2">Create category</CardTitle>
            </CardHeader>
            <CardContent>
              <CategoryForm
                category={null}
                parentOptions={flattenCategoryOptions(tree, new Set())}
              />
            </CardContent>
          </Card>
        ) : null}

        <CategoryList tree={tree} flat={display.items} canManage={canManage} />
      </div>
    </main>
  );
}
