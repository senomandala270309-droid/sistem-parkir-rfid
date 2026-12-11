const socket = io();
const $ = id => document.getElementById(id);

function showToast(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 3000);
}
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  }[c]));
}
function render(data) {
  $("totalIn").textContent = data.totalIn;
  $("totalOut").textContent = data.totalOut;
  $("occupied").textContent = `${data.occupied}/${data.maxSlots}`;
  $("available").textContent = data.available;
  $("serialStatus").textContent = data.serialStatus;
  $("connectionDot").style.background = data.serialStatus.startsWith("Terhubung") ? "#35c982" : "#f4b740";
  $("lastUid").textContent = data.lastUid;
  $("lastMessage").textContent = data.lastMessage;

  $("history").innerHTML = data.history.length ? data.history.map(row => `
    <tr>
      <td>${escapeHtml(row.name)}</td>
      <td><code>${escapeHtml(row.uid)}</code></td>
      <td>${escapeHtml(row.entry_time)}</td>
      <td>${escapeHtml(row.exit_time || "-")}</td>
      <td><span class="pill ${row.status === "PARKIR" ? "" : "done"}">${escapeHtml(row.status)}</span></td>
    </tr>`).join("") : '<tr><td colspan="5">Belum ada aktivitas.</td></tr>';

  $("users").innerHTML = data.users.length ? data.users.map(user => `
    <tr>
      <td>${escapeHtml(user.name)}</td>
      <td><code>${escapeHtml(user.uid)}</code></td>
      <td><button class="delete" onclick="deleteUser(${user.id})">Hapus</button></td>
    </tr>`).join("") : '<tr><td colspan="3">Belum ada kartu.</td></tr>';
}
socket.on("dashboard", render);
socket.on("notice", data => showToast(data.message));

$("registerForm").addEventListener("submit", async event => {
  event.preventDefault();
  const uid = $("uid").value.trim();
  const name = $("name").value.trim();
  const response = await fetch("/api/users", {
    method: "POST",
    headers: {"Content-Type":"application/json"},
    body: JSON.stringify({uid, name})
  });
  const result = await response.json();
  $("formMessage").textContent = response.ok ? "Kartu berhasil didaftarkan." : result.error;
  $("formMessage").style.color = response.ok ? "#187344" : "#b42318";
  if (response.ok) {
    $("registerForm").reset();
    showToast("Kartu berhasil didaftarkan");
  }
});
async function deleteUser(id) {
  if (!confirm("Hapus kartu ini dari daftar pengguna?")) return;
  const response = await fetch(`/api/users/${id}`, {method:"DELETE"});
  if (response.ok) showToast("Data kartu dihapus");
}
fetch("/api/dashboard").then(r => r.json()).then(render).catch(() => showToast("Gagal mengambil data dashboard"));

function openReceipt(receipt) {
  $("receiptTitle").textContent = receipt.type === "MASUK" ? "STRUK MASUK PARKIR" : "STRUK KELUAR PARKIR";
  $("receiptStatus").textContent = receipt.status;
  $("receiptStatus").classList.toggle("exit", receipt.type === "KELUAR");
  $("receiptTicket").textContent = receipt.ticket;
  $("receiptName").textContent = receipt.name;
  $("receiptUid").textContent = receipt.uid;
  $("receiptEntry").textContent = receipt.entryTime;
  $("receiptExit").textContent = receipt.exitTime;
  $("receiptDuration").textContent = receipt.duration;
  $("receiptOverlay").classList.add("show");
  $("receiptOverlay").setAttribute("aria-hidden", "false");
}
function closeReceipt() {
  $("receiptOverlay").classList.remove("show");
  $("receiptOverlay").setAttribute("aria-hidden", "true");
}
socket.on("receipt", openReceipt);
$("closeReceipt").addEventListener("click", closeReceipt);
$("closeReceiptBottom").addEventListener("click", closeReceipt);
$("receiptOverlay").addEventListener("click", event => {
  if (event.target === $("receiptOverlay")) closeReceipt();
});
$("shareReceipt").addEventListener("click", async () => {
  const text = [
    $("receiptTitle").textContent,
    "Nomor transaksi: " + $("receiptTicket").textContent,
    "Nama: " + $("receiptName").textContent,
    "UID: " + $("receiptUid").textContent,
    "Masuk: " + $("receiptEntry").textContent,
    "Keluar: " + $("receiptExit").textContent,
    "Durasi: " + $("receiptDuration").textContent,
    "Status: " + $("receiptStatus").textContent
  ].join("\n");
  if (navigator.share) {
    try { await navigator.share({title:"Struk Parkir", text}); }
    catch (error) { if (error.name !== "AbortError") showToast("Tidak dapat membagikan struk"); }
  } else if (navigator.clipboard) {
    try { await navigator.clipboard.writeText(text); showToast("Rincian struk disalin"); }
    catch { showToast("Silakan screenshot struk pada layar"); }
  } else {
    showToast("Silakan screenshot struk pada layar");
  }
});
