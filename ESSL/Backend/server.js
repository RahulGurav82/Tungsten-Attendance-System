import express from "express";
import bodyParser from "body-parser";
import ZKLib from "node-zklib";

const app = express();
const PORT = process.env.PORT || 4000;

// Support JSON + URL Encoded
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// Support raw text (for device logs)
app.use(bodyParser.text({ type: "*/*" }));

// ---------------------
// Parser function for ATTLOG lines
// ---------------------
function parseAttendanceLogs(rawData) {
  const logs = [];
  const lines = rawData.split("\n").filter((l) => l.trim() !== "");

  for (const line of lines) {
    const parts = line.split(",");
    if (parts.length >= 5) {
      const [userId, timestamp, verifyMode, inOut, workCode] = parts.map((p) =>
        p.trim()
      );

      logs.push({
        userId,
        timestamp,
        mode:
          verifyMode === "1"
            ? "fingerprint"
            : verifyMode === "2"
            ? "password"
            : verifyMode === "3"
            ? "card"
            : "unknown",
        status:
          inOut === "0" ? "check-in" : inOut === "1" ? "check-out" : "unknown",
        workCode,
      });
    }
  }

  return logs;
}

// ---------------------
// Device TCP Connection
// ---------------------
const deviceIp = "192.168.1.120";
const devicePort = 4370;
const deviceTimeout = 5000;

// Fetch all users
async function fetchAllUsers() {
  const zk = new ZKLib(deviceIp, devicePort, deviceTimeout);

  try {
    await zk.createSocket();
    console.log("✅ Connected to device");

    await zk.disableDevice();

    // Fetch users
    const raw = await zk.getUsers();
    console.log("Raw users data:", raw);

    if (!raw || !raw.data || !Array.isArray(raw.data) || raw.data.length === 0) {
      console.log("⚠️ No users found on device.");
      await zk.enableDevice();
      zk.disconnect();
      return;
    }

    const users = raw.data;
    console.log("📥 Total users fetched:", users.length);

    const formattedUsers = users.map((u) => ({
      userId: u.userId,
      name: u.name,
      role: u.role,
      password: u.password,
      cardNo: u.cardno,
    }));

    console.log(formattedUsers);

    await zk.enableDevice();
    zk.disconnect();
    console.log("✅ Device re-enabled and disconnected");
  } catch (err) {
    console.error("❌ Error:", err);
  }
}


// Call fetchAllUsers on startup
fetchAllUsers();

// ---------------------
// Handle HTTP requests from device
// ---------------------
app.use((req, res) => {
  console.log("📥 Request received:");
  console.log("URL:", req.url);
  console.log("Method:", req.method);

  if (req.url.includes("ATTLOG") && req.method === "POST") {
    const parsed = parseAttendanceLogs(req.body);
    console.log("✅ Parsed Attendance Logs:", parsed);
  } else {
    console.log("Body:", req.body);
  }

  res.send("OK");
});

app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
});
