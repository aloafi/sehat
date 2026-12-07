import { BrandOption } from "@/components/brand/preview";
import { BRANDS } from "@/styles/tokens";
import { t } from "@/lib/i18n";

export const metadata = { title: "Brand preview" };

/** DEC-10 / phase A.1: three brand options on the V5 visual-comfort system. Internal page, not in the navigation. */
export default function BrandPreviewPage() {
  return (
    <div className="mx-auto grid max-w-[1400px] gap-10 p-4 sm:p-6">
      <header className="grid gap-2">
        <h1 className="text-2xl font-bold text-ink">{t("brandPreview.title")}</h1>
        <p className="max-w-[60ch] text-sm text-muted">{t("brandPreview.subtitle")}</p>
        <p className="max-w-[60ch] text-sm text-muted">{t("brandPreview.illustrative")} {t("brandPreview.howToChoose")}</p>
      </header>
      {BRANDS.map((b) => <BrandOption key={b.id} brand={b.id} />)}
    </div>
  );
}
