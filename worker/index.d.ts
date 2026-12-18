// Types for tests that call the Worker directly (tests/erglabWorker.test.ts).
declare const worker: { fetch(request: Request, env: Record<string, unknown>): Promise<Response> };
export default worker;
