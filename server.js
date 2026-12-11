const express = require("express");
const http = require("http");
const path = require("path");
const { Server } = require("socket.io");
const { Pool } = require("pg");

const PORT = Number(process.env.PORT || 3000);
const MAX_SLOTS = Number(process.env.MAX_SLOTS || 4);
const BRIDGE_TOKEN = process.env.BRIDGE_TOKEN;

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL belum diatur. Isi connection string PostgreSQL di environment hosting.");
  process.exit(1);
}
if (!BRIDGE_TOKEN) {
  console.error("BRIDGE_TOKEN belum diatur. Buat token rahasia yang sama di hosting dan laptop.");
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSLMODE === "disable" ? false : { rejectUnauthorized: false }
});

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json({ limit: "20kb" }));
app.use(express.static(path.join(__dirname, "public")));

let bridgeSocket = null;
let bridgeStatus = "Penghubung Arduino belum terhubung";
let lastUid = "-";
let lastMessage = "Belum ada kartu terbaca";
let lastScanAt = 0;

async function initDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id BIGSERIAL PRIMARY KEY,
      uid TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS sessions (
      id BIGSERIAL PRIMARY KEY,
      uid TEXT NOT NULL,
      name TEXT NOT NULL,
      entry_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      exit_time TIMESTAMPTZ,
      status TEXT NOT NULL DEFAULT 'PARKIR'
    );
    CREATE INDEX IF NOT EXISTS sessions_uid_status_idx ON sessions(uid, status);
  `);
}

async function activeCount() {
  const result = await pool.query("SELECT COUNT(*)::int AS total FROM sessions WHERE status='PARKIR'");
  return result.rows[0].total;
}

async function getDashboard() {
  const [inResult, outResult, active, historyResult, usersResult] = await Promise.all([
    pool.query("SELECT COUNT(*)::int AS total FROM sessions"),
    pool.query("SELECT COUNT(*)::int AS total FROM sessions WHERE exit_time IS NOT NULL"),
    activeCount(),
    pool.query(`
      SELECT id, uid, name,
        to_char(entry_time AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI:SS') AS entry_time,
        CASE WHEN exit_time IS NULL THEN NULL
          ELSE to_char(exit_time AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI:SS') END AS exit_time,
        status
      FROM sessions ORDER BY id DESC LIMIT 30
    `),
    pool.query("SELECT id, uid, name FROM users ORDER BY name")
  ]);
  return {
    maxSlots: MAX_SLOTS,
    occupied: active,
    available: Math.max(0, MAX_SLOTS - active),
    totalIn: inResult.rows[0].total,
    totalOut: outResult.rows[0].total,
    serialStatus: bridgeStatus,
    lastUid,
    lastMessage,
    history: historyResult.rows,
    users: usersResult.rows
  };
}

async function broadcast() {
  try { io.emit("dashboard", await getDashboard()); }
  catch (error) { console.error("Gagal memperbarui dashboard:", error.message); }
}

function openGate() {
  if (bridgeSocket && bridgeSocket.connected) {
    bridgeSocket.emit("bridge:command", "OPEN");
  } else {
    console.warn("Palang tidak dapat dibuka: bridge Arduino sedang terputus.");
  }
}

async function handleCard(rawUid) {
  const uid = String(rawUid || "").trim().toUpperCase().replace(/[^0-9A-F]/g, "");
  if (!uid) return;

  const now = Date.now();
  if (uid === lastUid && now - lastScanAt < 2500) return;
  lastUid = uid;
  lastScanAt = now;

  try {
    const userResult = await pool.query("SELECT * FROM users WHERE uid=$1", [uid]);
    const user = userResult.rows[0];

    if (!user) {
      lastMessage = `Kartu ${uid} belum terdaftar`;
      io.emit("notice", { type: "warning", message: lastMessage, uid });
      await broadcast();
      return;
    }

    const activeResult = await pool.query(
      "SELECT * FROM sessions WHERE uid=$1 AND status='PARKIR' ORDER BY id DESC LIMIT 1",
      [uid]
    );
    const activeSession = activeResult.rows[0];

    if (activeSession) {
      const exitTime = new Date();
      const entryTime = new Date(activeSession.entry_time);
      const totalMinutes = Math.max(0, Math.floor((exitTime - entryTime) / 60000));
      const hours = Math.floor(totalMinutes / 60);
      const minutes = totalMinutes % 60;

      const updated = await pool.query(
        "UPDATE sessions SET exit_time=NOW(), status='SELESAI' WHERE id=$1 RETURNING exit_time",
        [activeSession.id]
      );
      const exitText = new Date(updated.rows[0].exit_time).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" });
      const entryText = new Date(activeSession.entry_time).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" });
      const receipt = {
        type: "KELUAR",
        ticket: `PKR-${String(activeSession.id).padStart(4, "0")}`,
        name: user.name,
        uid,
        entryTime: entryText,
        exitTime: exitText,
        duration: `${hours} jam ${minutes} menit`,
        status: "SELESAI"
      };
      lastMessage = `${user.name} keluar parkir`;
      openGate();
      io.emit("receipt", receipt);
      io.emit("notice", { type: "success", message: lastMessage, uid });
    } else {
      if (await activeCount() >= MAX_SLOTS) {
        lastMessage = "Parkir penuh. Kendaraan tidak dapat masuk.";
        io.emit("notice", { type: "warning", message: lastMessage, uid });
        await broadcast();
        return;
      }
      const inserted = await pool.query(
        "INSERT INTO sessions (uid, name) VALUES ($1, $2) RETURNING id, entry_time",
        [uid, user.name]
      );
      const session = inserted.rows[0];
      const entryText = new Date(session.entry_time).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" });
      const receipt = {
        type: "MASUK",
        ticket: `PKR-${String(session.id).padStart(4, "0")}`,
        name: user.name,
        uid,
        entryTime: entryText,
        exitTime: "-",
        duration: "-",
        status: "PARKIR AKTIF"
      };
      lastMessage = `${user.name} masuk parkir`;
      openGate();
      io.emit("receipt", receipt);
      io.emit("notice", { type: "success", message: lastMessage, uid });
    }
    await broadcast();
  } catch (error) {
    console.error("Gagal memproses kartu:", error);
    lastMessage = "Terjadi kesalahan saat memproses kartu.";
    await broadcast();
  }
}

// Endpoint status untuk pengecekan sederhana.
app.get("/api/health", (req, res) => res.json({ ok: true, service: "sistem-parkir-rfid" }));
app.get("/api/dashboard", async (req, res) => {
  try { res.json(await getDashboard()); }
  catch (error) { res.status(500).json({ error: "Gagal membaca database." }); }
});

app.post("/api/users", async (req, res) => {
  const uid = String(req.body.uid || "").trim().toUpperCase().replace(/[^0-9A-F]/g, "");
  const name = String(req.body.name || "").trim();
  if (!uid || !name) return res.status(400).json({ error: "UID dan nama wajib diisi." });
  if (uid.length < 4 || uid.length > 20) return res.status(400).json({ error: "Format UID tidak valid." });
  try {
    await pool.query("INSERT INTO users (uid, name) VALUES ($1, $2)", [uid, name]);
    lastMessage = `Kartu ${uid} berhasil didaftarkan untuk ${name}`;
    await broadcast();
    res.json({ ok: true });
  } catch (error) {
    res.status(400).json({ error: error.code === "23505" ? "UID kartu sudah terdaftar." : "Gagal menyimpan kartu." });
  }
});

app.delete("/api/users/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "ID tidak valid." });
  try {
    await pool.query("DELETE FROM users WHERE id=$1", [id]);
    await broadcast();
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: "Gagal menghapus kartu." });
  }
});

// Hanya laptop bridge yang mengetahui token rahasia boleh mengirim UID dan menerima perintah palang.
io.use((socket, next) => {
  const isBridge = socket.handshake.auth && socket.handshake.auth.role === "bridge";
  if (isBridge && socket.handshake.auth.token !== BRIDGE_TOKEN) {
    return next(new Error("Token bridge salah."));
  }
  socket.data.isBridge = Boolean(isBridge);
  next();
});

io.on("connection", async socket => {
  if (socket.data.isBridge) {
    bridgeSocket = socket;
    bridgeStatus = "Terhubung ke server online";
    console.log("Laptop bridge terhubung.");
    await broadcast();
    socket.on("bridge:card", uid => handleCard(uid));
    socket.on("disconnect", async () => {
      if (bridgeSocket === socket) bridgeSocket = null;
      bridgeStatus = "Penghubung Arduino terputus";
      await broadcast();
    });
    return;
  }
  socket.emit("dashboard", await getDashboard());
});

async function start() {
  await initDatabase();
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Server parkir berjalan pada port ${PORT}`);
  });
}
start().catch(error => {
  console.error("Server gagal dijalankan:", error);
  process.exit(1);
});
