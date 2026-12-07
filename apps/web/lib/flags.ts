/**
 * Feature flags (DEC-09). Build-time environment variables: the simplest option, no table and no network call.
 * A flag is on only when its variable is exactly "true". Set them in Vercel → Environment Variables, then redeploy.
 *
 * FF_DECISION_SUPPORT — وحدة دعم اتخاذ القرار. Off until the end of phase G and an explicit decision (docs/deferred.md).
 */
export const flags = {
  decisionSupport: process.env.NEXT_PUBLIC_FF_DECISION_SUPPORT === "true",
} as const;
