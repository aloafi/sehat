import next from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

/**
 * Lint rules. `sehat/no-arabic-jsx` keeps user-facing text out of components so it can live in i18n/ar.json;
 * it warns until the text extraction of phase A is done, then it becomes an error.
 */
const arabicInJsx = {
  meta: { type: "suggestion", schema: [] },
  create(ctx) {
    const AR = /[؀-ۿ]/;
    return {
      JSXText(node) { if (AR.test(node.value)) ctx.report({ node, message: "نص عربي مكتوب مباشرة في JSX — انقليه إلى i18n/ar.json" }); },
    };
  },
};

export default [
  ...next,
  ...nextTs,
  { ignores: [".next/**", "node_modules/**", "playwright-report/**", "test-results/**", "next-env.d.ts"] },
  {
    plugins: { sehat: { rules: { "no-arabic-jsx": arabicInJsx } } },
    rules: {
      "sehat/no-arabic-jsx": "warn",
      "@typescript-eslint/no-explicit-any": "error",
      // React Compiler advisories on existing effects; tracked as debt and fixed page by page in phase A.
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/refs": "warn",
    },
  },
];
