// Stand-in for @tanstack/react-start in a browser-only build. Lovable's server functions become plain
// async functions that run in the page; their database and AI calls go through the Claude app runtime.
type Handler<I, O> = (ctx: { data: I; context: Record<string, unknown> }) => Promise<O> | O;

function builder<I = any>(validate: (d: any) => I = (d) => d) {
  return {
    inputValidator<J>(fn: (d: any) => J) { return builder<J>(fn); },
    validator<J>(fn: (d: any) => J) { return builder<J>(fn); },
    middleware(_m: unknown[]) { return builder<I>(validate); },
    handler<O>(h: Handler<I, O>) {
      const call = async (args?: { data?: any }) => h({ data: validate(args?.data), context: {} });
      return Object.assign(call, { url: "", functionId: "" });
    },
  };
}

export function createServerFn(_opts?: { method?: string }) { return builder(); }
export function useServerFn<T>(fn: T): T { return fn; }
export function createMiddleware() {
  const m: any = { middleware: () => m, server: () => m, client: () => m, inputValidator: () => m, validator: () => m };
  return m;
}
export function createStart(fn: () => unknown) { return fn; }
export function createIsomorphicFn() {
  const f: any = { client: (c: Function) => Object.assign(c, f), server: () => f };
  return f;
}
export const getRequest = () => undefined;
export const getRequestHeader = () => undefined;
export const setResponseStatus = () => undefined;
