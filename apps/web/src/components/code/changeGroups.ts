/** How much reading a changed file deserves, from its path alone; listed most important first. */
export const CHANGE_GROUPS = ["interface", "code", "test", "docs", "mechanical"] as const;
export type ChangeGroup = (typeof CHANGE_GROUPS)[number];

const MECHANICAL =
  /(^|\/)(pnpm-lock\.yaml|package-lock\.json|yarn\.lock|bun\.lockb?|Cargo\.lock|poetry\.lock|uv\.lock|go\.sum)$|\.(snap|map|min\.js|min\.css)$|(^|\/)(__snapshots__|generated|__generated__|dist|build|vendor)\/|\.generated\.|(^|\/)(translations|locales|i18n)\/.*\.(json|ya?ml|po)$/;
const TEST = /\.(test|spec)\.[^/]+$|_test\.[^/]+$|(^|\/)(__tests__|tests?|e2e|fixtures)\//;
const DOCS = /\.(md|mdx|rst|txt)$|(^|\/)docs?\//;
const INTERFACE =
  /(^|\/)(contracts?|schemas?|migrations?|proto|api)\/|\.(proto|graphql|gql|sql|d\.ts)$|(^|\/)(schema|openapi)\.[^/]+$/;

export function changeGroupOf(path: string): ChangeGroup {
  if (MECHANICAL.test(path)) return "mechanical";
  if (TEST.test(path)) return "test";
  if (DOCS.test(path)) return "docs";
  if (INTERFACE.test(path)) return "interface";
  return "code";
}
