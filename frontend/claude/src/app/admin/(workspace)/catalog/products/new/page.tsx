import {
  canViewProductCosts,
  requireStaff,
} from "@/lib/admin/authorization";
import { areaRoles } from "@/lib/admin/constants";
import {
  createCatalogProduct,
  readCategoryOptionsWithStatus,
} from "@/lib/admin/catalog-products";
import { Notice } from "@/components/admin/ui";
import { ProductForm } from "@/components/admin/catalog/product-form";
import { StagedImageUploader } from "@/components/admin/catalog/staged-image-uploader";
import { PageHeader } from "@/components/design-system/PageHeader";

export const metadata = { title: "Add product" };

export default async function NewCatalogProductPage() {
  const session = await requireStaff(areaRoles("catalogue"));
  const categoryRead = await readCategoryOptionsWithStatus();
  const categories = categoryRead.options;

  return (
    <main id="main" tabIndex={-1} className="aa-main aa-main--ds">
      <div className="space-y-6">
        <PageHeader
          title="Add product"
          description="Add a new product."
        >
          <p className="text-[13px] font-medium text-admin-text-secondary">
            Catalog / Products
          </p>
        </PageHeader>
        {categoryRead.unavailable ? (
          <Notice kind="warning">
            Categories could not load. Add later.
          </Notice>
        ) : null}
        {!categoryRead.unavailable && categoryRead.skipped > 0 ? (
          <Notice kind="warning">
            {categoryRead.skipped} categor
            {categoryRead.skipped === 1 ? "y option" : "y options"} could not
            be read, so the category list below may be incomplete. You can
            still create the product and check its categories afterwards
            from the edit page.
          </Notice>
        ) : null}
        <ProductForm
          mode="create"
          action={createCatalogProduct}
          initial={{
            name: "",
            slug: "",
            description: "",
            status: "published",
            categoryId: null,
            secondaryCategoryId: null,
            brand: null,
            highlights: [],
            tags: [],
            badges: [],
            seoTitle: null,
            seoDescription: null,
            metaKeywords: null,
            youtubeVideoId: null,
            basePriceMinor: null,
            baseSaleMinor: null,
            baseCostMinor: null,
            baseStock: 1,
          }}
          variants={[]}
          categories={categories}
          canManage
          canViewCosts={canViewProductCosts(session)}
          imageCount={0}
          imagesPanel={null}
          stagedPanel={<StagedImageUploader />}
        />
      </div>
    </main>
  );
}
