// Program ini dijalankan di LAPTOP yang terhubung USB ke Arduino.
// Tutup Serial Monitor Arduino IDE sebelum menjalankan bridge.
const { SerialPort } = require("serialport");
const { ReadlineParser } = require("@serialport/parser-readline");
const { io } = require("socket.io-client");

const SERVER_URL = process.env.SERVER_URL;
const BRIDGE_TOKEN = process.env.BRIDGE_TOKEN;
const SERIAL_PORT = process.env.SERIAL_PORT || "COM3";
const SERIAL_BAUD = 9600;

if (!SERVER_URL || !BRIDGE_TOKEN) {
  console.error("Atur SERVER_URL dan BRIDGE_TOKEN terlebih dahulu.");
  process.exit(1);
}

const socket = io(SERVER_URL, {
  auth: { role: "bridge", token: BRIDGE_TOKEN },
  transports: ["websocket", "polling"],
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 2000
});

let serial;

socket.on("connect", () => console.log("Terhubung ke server online:", SERVER_URL));
socket.on("connect_error", error => console.error("Koneksi server:", error.message));
socket.on("disconnect", reason => console.log("Koneksi server terputus:", reason));

function connectArduino() {
  SerialPort.list().then(ports => {
    console.log("Port serial terdeteksi:", ports.map(p => p.path).join(", ") || "(tidak ada)");
    serial = new SerialPort({ path: SERIAL_PORT, baudRate: SERIAL_BAUD, autoOpen: false });

    serial.open(error => {
      if (error) {
        console.error(`Tidak dapat membuka ${SERIAL_PORT}:`, error.message);
        console.error("Periksa kabel USB, nama COM, dan pastikan Serial Monitor ditutup.");
        return;
      }
      console.log(`Arduino terhubung pada ${SERIAL_PORT}. Tempelkan kartu RFID.`);
      const parser = serial.pipe(new ReadlineParser({ delimiter: "\n" }));
      parser.on("data", line => {
        const message = line.trim();
        console.log("Arduino:", message);
        if (message.startsWith("CARD:")) {
          const uid = message.slice(5).trim();
          if (socket.connected) socket.emit("bridge:card", uid);
          else console.warn("UID belum dikirim karena server online terputus.");
        }
      });
      serial.on("error", err => console.error("Serial error:", err.message));
      serial.on("close", () => console.log("Koneksi USB Arduino tertutup."));
    });
  }).catch(error => console.error("Gagal membaca daftar port:", error.message));
}

socket.on("bridge:command", command => {
  if (command === "OPEN" && serial && serial.isOpen) {
    serial.write("OPEN\n", error => {
      if (error) console.error("Gagal mengirim perintah ke Arduino:", error.message);
      else console.log("Perintah OPEN dikirim ke Arduino.");
    });
  }
});

connectArduino();
