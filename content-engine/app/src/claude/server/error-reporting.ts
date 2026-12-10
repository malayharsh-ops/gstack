// Claude app version of src/lib/lovable-error-reporting.ts: errors go to the console, not Lovable's editor telemetry.
export function reportLovableError(error: unknown, context: Record<string, unknown> = {}) {
  console.error("[content-engine]", error, context);
}
export function installLovableErrorReporting() {}
