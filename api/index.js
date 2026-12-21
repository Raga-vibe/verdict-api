// Vercel entry: the whole Express app as one function. Sentry is
// initialised first; after each response the spans are flushed with
// waitUntil so the function is not frozen before they are sent.
import "../src/instrument.js";
import * as Sentry from "@sentry/node";
import { waitUntil } from "@vercel/functions";
import { app } from "../src/server.js";

export default function handler(req, res) {
  res.on("finish", () => { try { waitUntil(Sentry.flush(5000)); } catch {} });
  return app(req, res);
}
