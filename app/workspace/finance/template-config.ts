export type FinanceTemplateView = {
  name: string | null;
  version: number | null;
  style: "clean" | "editorial" | "formal";
  accent: string;
  groupLineItems: boolean;
  showTaxSummary: boolean;
  showSignature: boolean;
  showTerms: boolean;
};

const DEFAULT_TEMPLATE: FinanceTemplateView = {
  name: null,
  version: null,
  style: "clean",
  accent: "#3474F5",
  groupLineItems: true,
  showTaxSummary: true,
  showSignature: true,
  showTerms: true,
};

export function readFinanceTemplate(snapshot: unknown): FinanceTemplateView {
  if (typeof snapshot !== "object" || snapshot === null || Array.isArray(snapshot)) return DEFAULT_TEMPLATE;
  const value = snapshot as Record<string, unknown>;
  const config = typeof value.configuration === "object" && value.configuration !== null && !Array.isArray(value.configuration)
    ? value.configuration as Record<string, unknown>
    : {};
  const style = config.style === "editorial" || config.style === "formal" ? config.style : "clean";
  const accent = typeof config.accent === "string" && /^#[\da-f]{6}$/i.test(config.accent) ? config.accent : DEFAULT_TEMPLATE.accent;
  return {
    name: typeof value.name === "string" ? value.name : null,
    version: typeof value.version === "number" && Number.isInteger(value.version) ? value.version : null,
    style,
    accent,
    groupLineItems: typeof config.line_groups === "boolean" ? config.line_groups : DEFAULT_TEMPLATE.groupLineItems,
    showTaxSummary: typeof config.show_tax_summary === "boolean" ? config.show_tax_summary : DEFAULT_TEMPLATE.showTaxSummary,
    showSignature: typeof config.show_signature === "boolean" ? config.show_signature : DEFAULT_TEMPLATE.showSignature,
    showTerms: typeof config.show_terms === "boolean" ? config.show_terms : DEFAULT_TEMPLATE.showTerms,
  };
}
