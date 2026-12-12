// SSRF guard for evidence fetches. No external network: a loopback server
// stands in for "a public site" by mapping test hostnames to 127.0.0.1 and
// treating only that address as public for the test.
// Run: npm test
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import zlib from "node:zlib";
import { isPublicIp, guardedLookup, fetchText } from "../src/evidence.js";

let server;
let port;
before(async () => {
  server = http.createServer((req, res) => {
    if (req.url === "/to-metadata") { res.writeHead(302, { Location: "http://169.254.169.254/latest/meta-data/" }); return res.end(); }
    if (req.url === "/to-private-name") { res.writeHead(302, { Location: "http://intranet.test/" }); return res.end(); }
    if (req.url === "/to-ipv6-mapped") { res.writeHead(302, { Location: "http://[::ffff:7f00:1]/" }); return res.end(); }
    if (req.url === "/big") { res.writeHead(200, { "Content-Type": "text/plain" }); return res.end("x".repeat(1_100_000)); }
    if (req.url === "/bomb") { res.writeHead(200, { "Content-Type": "text/plain", "Content-Encoding": "gzip" }); return res.end(zlib.gzipSync(Buffer.alloc(5_000_000))); }
    if (req.url === "/gz") { res.writeHead(200, { "Content-Type": "text/html", "Content-Encoding": "gzip" }); return res.end(zlib.gzipSync("<p>Hello <b>world</b></p>")); }
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end("<title>ok</title><p>fine</p>");
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  port = server.address().port;
});
after(() => server.close());

// "site.test" is the stand-in public site; "intranet.test" resolves private.
const names = { "site.test": [{ address: "127.0.0.1", family: 4 }], "intranet.test": [{ address: "10.0.0.5", family: 4 }], "rebind.test": [{ address: "127.0.0.1", family: 4 }], "mixed.test": [{ address: "93.184.216.34", family: 4 }, { address: "127.0.0.1", family: 4 }] };
const resolve = (host, cb) => (names[host] ? cb(null, names[host]) : cb(new Error("ENOTFOUND")));
const testPolicy = { resolve, allowPrivate: false, isPublic: (ip) => ip === "127.0.0.1" || isPublicIp(ip) };

test("isPublicIp: private, reserved and IPv4-embedding IPv6 forms are not public", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "198.51.100.7", "203.0.113.9",
    "::1", "::", "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:a9fe:a9fe", "64:ff9b::7f00:1", "2002:7f00:1::", "2001:0:4136::1", "fe80::1", "fd00::1", "ff02::1", "2001:db8::1", "::7f00:1", "fec0::1"]) {
    assert.equal(isPublicIp(ip), false, ip);
  }
  for (const ip of ["8.8.8.8", "93.184.216.34", "2606:4700:4700::1111", "::ffff:8.8.8.8", "64:ff9b::808:808"]) assert.equal(isPublicIp(ip), true, ip);
  assert.equal(isPublicIp("not-an-ip"), false);
});

test("guardedLookup refuses a DNS answer with any private address", async () => {
  const lookup = guardedLookup({ resolve, allowPrivate: false });
  const run = (host, opts) => new Promise((r) => lookup(host, opts, (err, a, f) => r({ err, a, f })));
  assert.match((await run("mixed.test", {})).err.message, /non-public/);
  assert.match((await run("rebind.test", { all: true })).err.message, /non-public/);
  assert.match((await run("nope.test", {})).err.message, /did not resolve/);
  const ok = guardedLookup({ resolve: (h, cb) => cb(null, [{ address: "8.8.8.8", family: 4 }]), allowPrivate: false });
  const res = await new Promise((r) => ok("x.test", {}, (err, a, f) => r({ err, a, f })));
  assert.equal(res.err, null);
  assert.equal(res.a, "8.8.8.8");
  assert.equal(res.f, 4);
});

test("DNS rebinding: the address is checked by the connection's own lookup", async () => {
  // rebind.test answers 127.0.0.1; with the real policy (only public IPs)
  // the connection is refused before any byte is sent.
  await assert.rejects(fetchText(`http://rebind.test:${port}/`, 100, { resolve, allowPrivate: false }), /non-public/);
});

test("redirects to private targets are refused on every hop", async () => {
  await assert.rejects(fetchText(`http://site.test:${port}/to-metadata`, 100, testPolicy), /not a public address/);
  await assert.rejects(fetchText(`http://site.test:${port}/to-private-name`, 100, testPolicy), /non-public/);
  await assert.rejects(fetchText(`http://site.test:${port}/to-ipv6-mapped`, 100, testPolicy), /not a public address/);
});

test("schemes, credentials and literal private hosts are refused", async () => {
  await assert.rejects(fetchText("file:///etc/passwd", 100, testPolicy), /scheme not allowed/);
  await assert.rejects(fetchText("ftp://example.com/", 100, testPolicy), /scheme not allowed/);
  await assert.rejects(fetchText(`http://u:p@site.test:${port}/`, 100, testPolicy), /credentials/);
  await assert.rejects(fetchText("http://[::1]/", 100, { resolve, allowPrivate: false }), /not a public address/);
  await assert.rejects(fetchText("http://0x7f000001/", 100, { resolve, allowPrivate: false }), /not a public address/);
});

test("a public page is fetched, decompressed and converted to text", async () => {
  const page = await fetchText(`http://site.test:${port}/gz`, 100, testPolicy);
  assert.equal(page.status, 200);
  assert.equal(page.text, "Hello world");
});

test("body cap holds, including after gzip decompression", async () => {
  await assert.rejects(fetchText(`http://site.test:${port}/big`, 100, testPolicy), /byte limit/);
  await assert.rejects(fetchText(`http://site.test:${port}/bomb`, 100, testPolicy), /byte limit/);
});
