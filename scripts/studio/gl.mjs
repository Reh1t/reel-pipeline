/** Chromium's GL backend for a render: object-3d scenes need WebGL ("angle"); other videos keep Remotion's default. */
export const glFor = (script) =>
  (script?.scenes || []).some((s) => s.type === "object-3d") ? "angle" : null;
