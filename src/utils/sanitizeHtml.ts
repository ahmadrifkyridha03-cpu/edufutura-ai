import DOMPurify from "dompurify";

/**
 * Sanitasi konten HTML sebelum dirender ke DOM.
 * Mencegah Cross-Site Scripting (XSS) dari konten eksternal/AI
 * dengan tetap mempertahankan tag & atribut styling dokumen (tabel, border, font, dsb)
 * serta membatasi selector body pada <style> agar tidak merusak tema dark/light halaman utama.
 */
export function sanitizeHtml(rawHtml: string): string {
  if (!rawHtml) return "";

  // Scope rules seperti `body { ... }` di dalam <style> ke `.document-preview-sheet`
  // agar tidak menimpa background/color <body> aplikasi saat Dark Mode aktif.
  const scopedHtml = rawHtml.replace(
    /<style([^>]*)>([\s\S]*?)<\/style>/gi,
    (_match, attrs, cssContent: string) => {
      const safeCss = cssContent.replace(
        /(^|\}|\media[^{]+\{)\s*body\s*\{/gi,
        "$1 .document-preview-sheet {"
      );
      return `<style${attrs}>${safeCss}</style>`;
    }
  );

  if (typeof window === "undefined") return scopedHtml;

  return DOMPurify.sanitize(scopedHtml, {
    USE_PROFILES: { html: true, svg: true },
    ADD_TAGS: ["style", "table", "thead", "tbody", "tfoot", "tr", "th", "td", "colgroup", "col", "font"],
    ADD_ATTR: [
      "style",
      "class",
      "colspan",
      "rowspan",
      "border",
      "cellpadding",
      "cellspacing",
      "width",
      "height",
      "align",
      "valign",
      "bgcolor",
      "color",
      "data-lkpd-theme",
      "viewBox",
      "xmlns",
      "preserveAspectRatio"
    ],
    FORCE_BODY: true
  });
}
