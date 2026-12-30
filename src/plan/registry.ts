/** Block lookup, kept free of React imports so `node --test` runs it. The components live in blocks.tsx. */

/** `legacy.<scene>` for every scene of scripts/studio/scene-catalog.json (as studio_api/blocks.py). */
export const legacyBlockIds = (catalog: {
  scenes: ReadonlyArray<{ id: string }>;
}): string[] => catalog.scenes.map((s) => `legacy.${s.id}`);

/** The registry's entry for a block id, or null; never an inherited key like "constructor". */
export const lookupBlock = <C>(
  registry: Readonly<Record<string, C>>,
  id: string,
): C | null => (Object.hasOwn(registry, id) ? registry[id] : null);

/** Throws when the components and the shared list (src/plan/blocks.json) name different blocks. */
export function sameIds(listed: readonly string[], built: readonly string[]) {
  const missing = listed.filter((id) => !built.includes(id));
  const extra = built.filter((id) => !listed.includes(id));
  if (missing.length || extra.length)
    throw new Error(
      `src/plan/blocks.json and blocks.tsx differ: no component for [${missing.join(", ")}], not listed [${extra.join(", ")}]`,
    );
}

/** A layer's params over the block's defaults: a value of another type than its default (5 for text) is dropped. */
export const withDefaults = <T extends Record<string, unknown>>(
  defaults: T,
  params: Record<string, unknown>,
): T =>
  Object.fromEntries(
    Object.entries(defaults).map(([k, d]) => [
      k,
      typeof params[k] === typeof d && params[k] !== null ? params[k] : d,
    ]),
  ) as T;

const warned = new Set<string>();
/** console.warn a message once, so a frame loop does not repeat it. */
export const warnOnce = (message: string) => {
  if (warned.has(message)) return;
  warned.add(message);
  console.warn(message);
};
