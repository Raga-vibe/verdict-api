// Local dev server, same on Windows, macOS and Linux: allows fetching the
// fixture pages on localhost (never set this on a deployed server).
process.env.ALLOW_PRIVATE_FETCH = "1";
const { app, loadSavedState } = await import("../src/server.js");
console.log(`[state] loaded: ${JSON.stringify(loadSavedState())}`);
const { config } = await import("../src/config.js");
app.listen(config.port, () => console.log(`Verdict API (dev) on :${config.port} (payments ${config.payments.mode}, localhost fetch allowed)`));
