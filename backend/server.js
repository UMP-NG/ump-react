import cluster from "cluster";
import os from "os";
import http from "http";
import { Server } from "socket.io";
import mongoose from "mongoose";
import dotenv from "dotenv";
import jwt from "jsonwebtoken";
import cookie from "cookie";
import app from "./app.js";
import Message from "./models/Message.js";
import { setIO } from "./utils/socket.js";
import { startAutoCancelJob } from "./utils/autoCancel.js";
import { checkExpiredPromotions } from "./controllers/promotionController.js";
import { notify } from "./utils/notify.js";
import { getOrCreateOfficialSeller } from "./controllers/umpStoreController.js";
import { backfillPasswordManuallySet } from "./utils/backfillPasswordState.js";
import { backfillIdentityVerified } from "./utils/backfillIdentityVerified.js";
import { resumePendingBroadcastEmails } from "./controllers/adminBroadcastController.js";

dotenv.config();

// ── Cluster mode ──────────────────────────────────────────────────────────────
// Activated by setting CLUSTER=true in production. Requires REDIS_URL so
// Socket.io state is shared across all workers via the Redis adapter.
// Without REDIS_URL, cluster mode is silently disabled to avoid broken sockets.
const ENABLE_CLUSTER =
  process.env.NODE_ENV === "production" &&
  process.env.CLUSTER === "true" &&
  !!process.env.REDIS_URL;

if (ENABLE_CLUSTER && cluster.isPrimary) {
  // WEB_CONCURRENCY is set automatically by Render on paid plans based on RAM.
  // Default to 2 so a 512 MB instance (free/starter) doesn't OOM spawning one
  // process per CPU core (Render VMs report 8 cores but share 512 MB RAM).
  const count = Math.min(
    os.cpus().length,
    parseInt(process.env.WEB_CONCURRENCY || "2", 10)
  );
  console.log(`[Cluster] Primary ${process.pid} — starting ${count} workers`);

  // Explicitly designate exactly one worker to run cron-style singleton jobs
  // (auto-cancel, keep-alive ping, official-store provisioning). Worker ids
  // are a monotonically-increasing counter that's never reused, so pinning
  // this to a fixed id (e.g. "worker 1") permanently loses the job the first
  // time that worker restarts. Re-assigning it here on every fork/replace
  // means the job always has exactly one live owner.
  let cronWorkerId = null;
  function forkAndTrack(isCronWorker) {
    const worker = cluster.fork();
    if (isCronWorker) {
      cronWorkerId = worker.id;
      worker.on("online", () => worker.send({ type: "cron-worker" }));
    }
    return worker;
  }
  for (let i = 0; i < count; i++) forkAndTrack(i === 0);

  // Once the primary itself is being torn down (Render sends SIGTERM to the
  // whole process group on redeploy/scale), workers exiting as part of that
  // shutdown must NOT be replaced — without this flag the primary would keep
  // forking new workers while trying to shut down, fighting its own exit.
  let shuttingDown = false;
  process.on("SIGTERM", () => { shuttingDown = true; });
  process.on("SIGINT",  () => { shuttingDown = true; });

  cluster.on("exit", (worker, code) => {
    if (shuttingDown) {
      console.log(`[Cluster] Worker ${worker.process.pid} exited (code ${code}) during shutdown — not replacing`);
      return;
    }
    console.warn(`[Cluster] Worker ${worker.process.pid} exited (code ${code}) — replacing`);
    forkAndTrack(worker.id === cronWorkerId);
  });
} else {
  // ── Worker (or single-process when CLUSTER is off) ────────────────────────
  const PORT = process.env.PORT || 5000;
  const MONGO_URI = process.env.MONGO_URI;

  // 🚨 CRITICAL: Validate required environment variables at startup
  console.log("\n🔍 [STARTUP] Validating environment configuration...");

  if (!process.env.JWT_SECRET) {
    console.error("\n❌ [CRITICAL] JWT_SECRET is not defined!");
    console.error("   This will cause ERR_EMPTY_RESPONSE on login");
    console.error("   Fix: Add JWT_SECRET to Backend/.env");
    process.exit(1);
  }
  console.log(`✅ JWT_SECRET loaded: ${process.env.JWT_SECRET.length} chars available`);

  if (!MONGO_URI) {
    console.error("\n❌ [CRITICAL] MONGO_URI is not defined!");
    console.error("   Fix: Add MONGO_URI to Backend/.env");
    process.exit(1);
  }
  console.log(`✅ MONGO_URI configured`);

  if (!process.env.NODE_ENV) {
    // On Render (RENDER_EXTERNAL_URL is set automatically for every service),
    // a missing NODE_ENV means someone reset env vars and forgot to pin it —
    // that silently weakens cookie flags (secure/sameSite) and error-message
    // redaction in what is actually a live deployment, so fail fast instead
    // of limping along as "development". Local dev (no RENDER_EXTERNAL_URL)
    // keeps the soft default so the existing workflow isn't disrupted.
    if (process.env.RENDER_EXTERNAL_URL) {
      console.error("\n❌ [CRITICAL] NODE_ENV is not defined on what looks like a Render deployment!");
      console.error("   Fix: set NODE_ENV=production in the Render dashboard.");
      process.exit(1);
    }
    console.warn("\n⚠️  [WARN] NODE_ENV is not defined — defaulting to 'development'");
    process.env.NODE_ENV = "development";
  }
  console.log(`✅ NODE_ENV: ${process.env.NODE_ENV}`);

  if (!process.env.FIELD_ENCRYPTION_KEY || process.env.FIELD_ENCRYPTION_KEY.length < 64) {
    console.error("\n❌ [CRITICAL] FIELD_ENCRYPTION_KEY is not defined or is shorter than 64 hex characters!");
    console.error("   Bank account numbers will NOT be encrypted securely without this key.");
    console.error("   Generate one with: node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\"");
    console.error("   Fix: Add FIELD_ENCRYPTION_KEY to Backend/.env");
    process.exit(1);
  }
  console.log(`✅ FIELD_ENCRYPTION_KEY configured`);
  console.log(`✅ Environment validation passed\n`);

  // Whether this worker owns cron-style singleton jobs — see the primary's
  // forkAndTrack() above. In single-process mode (no cluster) this worker is
  // trivially the only one, so it always owns them. Registered synchronously
  // so it can't miss the primary's message, which arrives well before the
  // Mongo connection below resolves.
  let isCronWorker = !cluster.isWorker;
  if (cluster.isWorker) {
    process.on("message", (msg) => {
      if (msg?.type === "cron-worker") isCronWorker = true;
    });
  }

  // 🧩 Create HTTP server first (Socket.io needs the server object before DB connects)
  const server = http.createServer(app);

  // Set timeout for file uploads (2 minutes)
  server.timeout = 120000;
  server.keepAliveTimeout = 120000;
  server.headersTimeout = 120000;

  // ⚡ Attach Socket.io
  const io = new Server(server, {
    cors: {
      origin: [
        "http://localhost:3000",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:5500",
        "http://localhost:5500",
        "https://ump-ng.github.io",
        "https://ump-react.onrender.com",
        "https://exquisite-cactus-a9264f.netlify.app",
        "https://www.myump.com.ng",
        "https://myump.com.ng",
        "http://www.myump.com.ng",
        "http://myump.com.ng",
        /^https:\/\/ump-react[\w-]*\.vercel\.app$/,
      ],
      credentials: true,
    },
  });

  // ── Redis adapter (optional) ──────────────────────────────────────────────
  // Activated when REDIS_URL is set. Required for cluster mode so every worker
  // can reach sockets on any other worker. Also useful on a single instance to
  // persist online-user state across restarts.
  if (process.env.REDIS_URL) {
    (async () => {
      try {
        const { default: Redis } = await import("ioredis");
        const { createAdapter } = await import("@socket.io/redis-adapter");

        // Parse the URL manually — ioredis can be fussy about non-standard schemes
        // like rediss:// when the URL is passed as a plain string with extra options.
        const u = new URL(process.env.REDIS_URL.trim());
        const isLocal = ["localhost", "127.0.0.1", "::1"].includes(u.hostname);
        const redisOpts = {
          host:        u.hostname,
          port:        parseInt(u.port) || 6379,
          username:    u.username ? decodeURIComponent(u.username) : undefined,
          password:    u.password ? decodeURIComponent(u.password) : undefined,
          tls:         (!isLocal || u.protocol === "rediss:") ? {} : undefined,
          lazyConnect: true,
        };

        const pub = new Redis(redisOpts);
        const sub = pub.duplicate();
        await Promise.all([pub.connect(), sub.connect()]);
        io.adapter(createAdapter(pub, sub));
        console.log("✅ Socket.io Redis adapter connected");
      } catch (err) {
        console.warn("⚠️  Redis adapter failed — falling back to in-memory:", err.message);
      }
    })();
  }

  // Register io singleton so controllers can use it without importing server.js
  setIO(io);

  // 🧠 Track online users
  const onlineUsers = new Map();

  // 💬 Socket.io Events
  io.on("connection", (socket) => {
    // Resolve the verified user identity from the JWT cookie at connection time.
    // This prevents a client from registering as a different user's ID.
    let verifiedUserId = null;
    try {
      const cookies = cookie.parse(socket.handshake.headers.cookie || "");
      const decoded = jwt.verify(cookies.token || "", process.env.JWT_SECRET);
      verifiedUserId = decoded.id?.toString();
    } catch {
      // Unauthenticated socket — real-time delivery won't work until user signs in
    }

    socket.on("register", (userId) => {
      if (!userId) return;
      // Reject if the client tries to impersonate a different user
      if (verifiedUserId && userId.toString() !== verifiedUserId) return;
      onlineUsers.set(userId, socket.id);
      socket.join(userId); // enables io.to(userId) in controllers
    });

    // Handle sending messages
    socket.on("send_message", async (data) => {
      try {
        const { sender, receiver, text, attachments = [] } = data;
        if (!sender || !receiver || (!text && !attachments.length)) return;

        // Require an authenticated socket — unauthenticated connections cannot send
        if (!verifiedUserId) return;
        // Reject if the client claims to be a different user than their JWT says
        if (sender.toString() !== verifiedUserId) return;

        // cap text length so the socket can't bypass the HTTP body-size limit
        if (text && text.length > 5000) return;

        const message = await Message.create({
          sender: verifiedUserId || sender, // always use the server-verified identity
          receiver,
          text,
          attachments,
        });

        const populated = await message.populate(
          "sender receiver",
          "name avatar role"
        );

        // Room-based delivery works across all cluster workers via the Redis adapter.
        // Each user joins a room named after their userId on "register".
        io.to(sender).emit("new_message", populated);
        io.to(receiver).emit("new_message", populated);

        // Persist a notification and emit new_notification so the recipient's
        // badge and banner update — mirrors what messageController does on the HTTP path.
        notify(receiver, {
          type: "message",
          title: populated.sender?.name || "New message",
          message: text ? (text.length > 60 ? text.slice(0, 60) + "…" : text) : "📎 Attachment",
          link: `/messages?with=${sender}`,
        }).catch((err) => console.warn("⚠️  notify failed (socket send):", err.message));

        console.log(`💬 Message sent from ${sender} → ${receiver}`);
      } catch (err) {
        console.error("❌ Error handling send_message:", err);
      }
    });

    // Handle disconnects
    socket.on("disconnect", () => {
      for (const [userId, socketId] of onlineUsers.entries()) {
        if (socketId === socket.id) {
          onlineUsers.delete(userId);
          break;
        }
      }
    });
  });

  // Log Atlas connection state changes so drops are immediately visible in the terminal
  // Mongoose 8 handles reconnection automatically — no manual reconnect needed here.
  mongoose.connection.on("disconnected", () =>
    console.warn("⚠️  [MongoDB] Disconnected — Mongoose will reconnect automatically when network is available")
  );
  mongoose.connection.on("reconnected", () =>
    console.log("✅ [MongoDB] Reconnected")
  );
  mongoose.connection.on("error", (err) =>
    console.error("❌ [MongoDB] Connection error:", err.message)
  );

  // 🚀 Connect to MongoDB, then start accepting HTTP connections
  // Starting the server before MongoDB is ready causes 500 "Database error" on
  // the first few requests (race condition during Mongoose connection handshake).
  mongoose
    .connect(MONGO_URI, {
      serverSelectionTimeoutMS: 30000, // 30 s — more time for Atlas to elect a primary
      connectTimeoutMS: 30000,
      socketTimeoutMS: 45000,          // 45 s — wait for slow Atlas responses
      bufferTimeoutMS: 10000,          // fail buffered ops after 10 s instead of hanging forever
    })
    .then(() => {
      console.log("✅ MongoDB connected");

      // Run the auto-cancel job only in the designated cron worker (or in
      // single-process mode) to avoid N duplicate cron runs when cluster mode
      // is active.
      if (isCronWorker) startAutoCancelJob();

      // Reverts any admin Promotion whose duration has run out and notifies
      // admins — same once-at-boot-then-hourly pattern as the auto-cancel job.
      if (isCronWorker) {
        checkExpiredPromotions();
        setInterval(checkExpiredPromotions, 60 * 60 * 1000);
      }

      // Ensure the official UMP Store exists so it shows up on /store immediately —
      // doesn't depend on an admin first opening the admin UMP Store page.
      if (isCronWorker) {
        getOrCreateOfficialSeller()
          .then(() => console.log("✅ Official UMP Store ready"))
          .catch((err) => console.error("❌ Failed to provision official UMP Store:", err.message));

        backfillPasswordManuallySet()
          .catch((err) => console.error("❌ passwordManuallySet backfill failed:", err.message));

        backfillIdentityVerified()
          .catch((err) => console.error("❌ identityVerified backfill failed:", err.message));

        resumePendingBroadcastEmails()
          .catch((err) => console.error("❌ Failed to resume pending broadcast emails:", err.message));
      }

      // Graceful shutdown — Render sends SIGTERM on every redeploy/restart/
      // scale event; the default behaviour is an immediate hard kill, which
      // can cut off an in-flight webhook mid-processing (e.g. a Payment left
      // stuck in "processing" forever). Stop accepting new connections, let
      // in-flight ones finish (bounded by a timeout so a stuck request can't
      // block shutdown forever), then close the Mongo connection.
      let shuttingDown = false;
      function gracefulShutdown(signal) {
        if (shuttingDown) return;
        shuttingDown = true;
        console.log(`\n🛑 ${signal} received — shutting down gracefully...`);
        const forceExit = setTimeout(() => {
          console.warn("⚠️  Graceful shutdown timed out — forcing exit");
          process.exit(1);
        }, 10000);
        server.close(async () => {
          try { await mongoose.connection.close(); } catch { /* ignore */ }
          clearTimeout(forceExit);
          console.log("✅ Shutdown complete");
          process.exit(0);
        });
      }
      process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
      process.on("SIGINT",  () => gracefulShutdown("SIGINT"));

      server.listen(PORT, () => {
        const workerTag = cluster.isWorker ? ` [worker ${cluster.worker.id}]` : "";
        console.log(`✅ Server running on port ${PORT}${workerTag}`);

        // Keep-alive ping for Render free tier (spins down after 15min inactivity).
        // Only the first worker pings — no point in N workers all pinging.
        const SELF_URL = process.env.RENDER_EXTERNAL_URL;
        if (SELF_URL && isCronWorker) {
          let pingTimer = null;
          const scheduleNextPing = () => {
            const delay = Math.floor(Math.random() * (10 - 4 + 1) + 4) * 60 * 1000;
            pingTimer = setTimeout(async () => {
              try {
                const { default: https } = await import("https");
                https.get(`${SELF_URL}/health`, (res) => {
                  console.log(`🏓 Keep-alive ping — ${res.statusCode}`);
                }).on("error", (err) => {
                  console.warn(`⚠️  Keep-alive ping failed: ${err.message}`);
                });
              } catch (err) {
                console.warn(`⚠️  Keep-alive ping error: ${err.message}`);
              }
              scheduleNextPing();
            }, delay);
          };
          scheduleNextPing();
          console.log("✅ Keep-alive ping scheduled (4–10 min random interval)");
          server.on("close", () => { if (pingTimer) clearTimeout(pingTimer); });
        }
      });
    })
    .catch((err) => {
      console.error("❌ MongoDB connection failed:", err.message);
      console.error("   Server will NOT start — fix MONGO_URI or check network access.");
      process.exit(1);
    });
}
