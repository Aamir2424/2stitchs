// Test-only stand-in for the "server-only" marker package (see tests/tsconfig.json). In the app,
// Next.js resolves "server-only" while bundling and fails the build if a client module imports a
// server one. Node's test runner has no client bundle, so the marker has nothing to guard here.
export {};
