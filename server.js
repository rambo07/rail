/**
 * IRPULSE Cloud Proxy Server
 * Deploy this to Railway.app, Render.com, or any Node host.
 * It gives you a public HTTPS URL that the claude.ai dashboard can reach.
 *
 * Security: requests must include a secret header X-Proxy-Secret
 * that you set as an environment variable PROXY_SECRET on the host.
 * This prevents strangers from using your proxy.
 */

var express = require("express");
var cors    = require("cors");
var fetch   = require("node-fetch");

var app  = express();
var PORT = process.env.PORT || 3001;

// ── CORS: allow requests from claude.ai and anywhere ─────────────────────────
app.use(cors({ origin: "*", methods: ["GET", "OPTIONS"], allowedHeaders: ["Authorization", "Content-Type", "X-Proxy-Secret"] }));
app.options("*", cors());
app.use(express.json());

// ── OPTIONAL SECRET CHECK ─────────────────────────────────────────────────────
// Set PROXY_SECRET env var on your host to lock down the proxy.
// Leave it unset to skip this check (fine for personal use).
function checkSecret(req, res, next) {
  var secret = process.env.PROXY_SECRET;
  if (!secret) return next(); // no secret configured, allow all
  var provided = req.headers["x-proxy-secret"] || req.query.secret;
  if (provided !== secret) {
    return res.status(403).json({ error: "Forbidden: invalid proxy secret" });
  }
  next();
}

// ── ROOT ──────────────────────────────────────────────────────────────────────
app.get("/", function(req, res) {
  res.json({
    name:    "IRPULSE Twitter/X Proxy",
    status:  "running",
    time:    new Date().toISOString(),
    routes:  ["/health", "/test-token?bearer=XXX", "/proxy/twitter/*"]
  });
});

// ── HEALTH ────────────────────────────────────────────────────────────────────
app.get("/health", function(req, res) {
  res.json({ ok: true, time: new Date().toISOString() });
});

// ── TOKEN TEST: GET /test-token?bearer=AAAA… ─────────────────────────────────
app.get("/test-token", function(req, res) {
  var bearer = req.query.bearer;
  if (!bearer) return res.status(400).json({ error: "Pass ?bearer=YOUR_TOKEN" });

  fetch("https://api.twitter.com/2/users/by/username/RailMinIndia", {
    headers: { "Authorization": "Bearer " + bearer }
  })
  .then(function(r) {
    return r.json().then(function(data) {
      res.status(r.status).json({ ok: r.ok, twitter_status: r.status, data: data });
    });
  })
  .catch(function(e) {
    res.status(502).json({ ok: false, error: e.message });
  });
});

// ── MAIN PROXY ────────────────────────────────────────────────────────────────
app.get("/proxy/twitter/*", checkSecret, function(req, res) {
  var twitterPath = req.params[0];
  var qs          = new URLSearchParams(req.query).toString();
  var url         = "https://api.twitter.com/2/" + twitterPath + (qs ? "?" + qs : "");
  var auth        = req.headers["authorization"];

  if (!auth || auth.indexOf("Bearer ") !== 0) {
    return res.status(401).json({ error: "Missing Authorization: Bearer TOKEN" });
  }

  console.log("[" + new Date().toISOString() + "] GET " + url);

  fetch(url, { headers: { "Authorization": auth, "User-Agent": "IRPulse/1.0" } })
  .then(function(r) {
    var remaining = r.headers.get("x-rate-limit-remaining");
    if (remaining !== null) console.log("  rate-limit remaining: " + remaining);
    return r.json().then(function(data) {
      if (!r.ok) console.warn("  Twitter " + r.status + ": " + JSON.stringify(data).slice(0, 200));
      res.status(r.status).json(data);
    });
  })
  .catch(function(err) {
    console.error("  Fetch error: " + err.message);
    res.status(502).json({ error: "Proxy fetch failed", message: err.message });
  });
});

app.use(function(req, res) {
  res.status(404).json({ error: "Unknown route: " + req.path });
});

app.listen(PORT, function() {
  console.log("IRPULSE Proxy running on port " + PORT);
});
