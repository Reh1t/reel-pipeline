/**
 * Creator branding for the header and CTA: the tracked, fictional branding.json, overridden field
 * by field by a gitignored branding.local.json (your own name and handle) when that file exists.
 */
import base from "../branding.json";

type Branding = { name: string; title: string; handle: string };
type WebpackContext = { keys(): string[]; (id: string): unknown };

// require.context is resolved by Remotion's webpack at bundle time; a missing file just yields no keys.
const local = (
  require as unknown as {
    context(dir: string, deep: boolean, filter: RegExp): WebpackContext;
  }
).context("..", false, /^\.\/branding\.local\.json$/);

const override = local.keys().length
  ? (local(local.keys()[0]) as Partial<Branding>)
  : {};

export const BRANDING: Branding = { ...base, ...override };
