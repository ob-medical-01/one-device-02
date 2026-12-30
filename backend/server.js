const express = require("express");
const cors = require("cors");
const fs = require("fs");
const crypto = require("crypto");
const path = require("path");

const app = express();
app.use(cors());
app.use(express.json({ limit: "10mb" }));

const DATA_FILE = path.join(__dirname, "device.json");
const FIREBASE_DB_URL = "https://gm-quiz-bridge-default-rtdb.asia-southeast1.firebasedatabase.app";
const DEFAULT_RENDER_URL = "https://one-device-02.onrender.com";
const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=";
const TRIAL_DURATION_MS = 24 * 60 * 60 * 1000;
const TRIAL_AI_LIMIT = 5;
const TRIAL_MAX_QUESTIONS = 50;

// === Helper: Telegram URL, Firebase & Security ===
function tgApiUrl(token, method) {
  return "https://api.telegram.org/bot" + token + "/" + method;
}

function sanitizeKey(str) {
  return String(str || "guest").trim().toLowerCase().replace(/[.#$\[\]\s\/]/g, "_");
}

function hashPass(pw) {
  return crypto.createHash("sha256").update(String(pw || "")).digest("hex");
}

function todayYMD() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

async function fbGet(pathStr) {
  try {
    const r = await fetch(FIREBASE_DB_URL + "/" + pathStr + ".json");
    if (!r.ok) return null;
    return await r.json();
  } catch (e) {
    return null;
  }
}

async function fbSet(pathStr, data) {
  await fetch(FIREBASE_DB_URL + "/" + pathStr + ".json", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data)
  });
}

async function fbPatch(pathStr, data) {
  await fetch(FIREBASE_DB_URL + "/" + pathStr + ".json", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data)
  });
}

async function sendTelegramText(text) {
  const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || "").trim();
  if (!token || !chatId) return;
  await fetch(tgApiUrl(token, "sendMessage"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text })
  }).catch(() => {});
}

// === Helper: ចាប់យកប្រភេទ Device និង Browser ===
function parseUserAgent(ua) {
  if (!ua) return { browser: "Unknown", os: "Unknown" };
  let browser = "Unknown";
  let os = "Unknown";

  if (ua.includes("Firefox")) browser = "Firefox";
  else if (ua.includes("SamsungBrowser")) browser = "Samsung Browser";
  else if (ua.includes("Opera") || ua.includes("OPR")) browser = "Opera";
  else if (ua.includes("Trident") || ua.includes("MSIE")) browser = "Internet Explorer";
  else if (ua.includes("Edge") || ua.includes("Edg")) browser = "Edge";
  else if (ua.includes("Chrome")) browser = "Chrome";
  else if (ua.includes("Safari")) browser = "Safari";

  if (ua.includes("Win")) os = "Windows";
  else if (ua.includes("Mac")) os = "MacOS";
  else if (ua.includes("X11")) os = "UNIX";
  else if (ua.includes("Linux")) os = "Linux";
  if (ua.includes("Android")) os = "Android";
  if (ua.includes("iPhone") || ua.includes("iPad")) os = "iOS";

  return { browser, os };
}

// === Helper: បង្កើត Key សម្គាល់គណនីនីមួយៗ (Username + Password) ===
function getUserKey(username, password) {
  return `${username}:::${password}`;
}

// === Helper: ស្វែងរក User តាមរយៈ Username និង Token (សម្រាប់គណនីដែលមាន Username ដូចគ្នា) ===
function findUserByUsernameAndToken(db, username, token) {
  if (!username || !token) return null;
  for (const key in db.users) {
    const u = db.users[key];
    if (u.username === username && u.sessionToken === token) {
      return u;
    }
  }
  return null;
}

// === Database Helper ===
function loadDB() {
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify({ users: {} }, null, 2));
  }
  return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
}

function saveDB(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

// === USERS CONFIG (រក្សាទុកគ្រប់គណនីដើមទាំងអស់ ១០០%) ===
const USERS = [
  { username: "Yuos_chamroeun", password: "chamroeun@2025", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Soma", password: "soma@2025", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Sokthida", password: "sokthida@2025", startDate: "2025-11-11", durationDays: 365 },
  { username: "Vutha", password: "vutha@17pro", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Simtap", password: "simtap@2025", startDate: "2025-11-11", durationDays: 365 },
  { username: "Chanlim", password: "chanlim@2025", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Raksa", password: "raksa@2025", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Sopheas", password: "sopheas@9999", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Saovanny", password: "vanny@99", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Soksangha", password: "@sangha9999", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Seanghai", password: "@seanghai99", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Saksophea", password: "sophea@2025", startDate: "2025-11-11", durationDays: 1700 },
  { username: "Virak", password: "@virak9999", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Seyha", password: "@seyha999", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Sichan", password: "@sichan99", startDate: "2025-11-11", durationDays: 1700 },
  { username: "Yang", password: "1986@Yang", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Sreysros", password: "sreysros@99", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Chetra", password: "chetra@999", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Bunnavath", password: "vath@168", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Davin", password: "davin#2025", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Davin", password: "davin168", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Sochar", password: "sochar@99", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Roza", password: "roza@9999", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Penglong", password: "long@99", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Kimhong", password: "kimhong@2025", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Kamsan", password: "kamsan@2025", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Meng_y", password: "mengy@2025", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Senghuor", password: "huor@9999", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Sipathnarath", password: "naroth@9999", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Rathana", password: "rathana@2025", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Leangmey", password: "leangmey@99", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Somnang", password: "somnang@99", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Chamroeun", password: "chomroeun03/11/1993", startDate: "2025-12-16", durationDays: 1200 },
  { username: "Mengleang", password: "meng168leang", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Chamnab", password: "chamnab@168", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Chandara", password: "dara@2025", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Kimleng", password: "kimleng@2025", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Lyheang", password: "lyheang@2025", startDate: "2025-11-11", durationDays: 1200 },

  { username: "Seavmey", password: "seavmey@2025", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Sokhethida", password: "thida@2025", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Sokla", password: "sokla@2025", startDate: "2025-11-11", durationDays: 1000 },
  { username: "Vita", password: "vita@2025", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Silin", password: "silin@2025", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Soriya", password: "soriya@9999", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Chamnab02", password: "chamnab@2025", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Virak", password: "virak@2025", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Chanvirak", password: "virak@2025", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Rethsamoun", password: "samoun@2025", startDate: "2025-11-11", durationDays: 1600 },
  { username: "Serysophea", password: "sophea@2025", startDate: "2025-11-11", durationDays: 600 },
  { username: "Soheng", password: "soheng@2025", startDate: "2025-11-11", durationDays: 365 },
  { username: "Chenda", password: "chenda@9999", startDate: "2025-11-11", durationDays: 365 },
  { username: "Siphathnaroth", password: "naroth@9999", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Senghuor", password: "senghuor@2025", startDate: "2025-11-11", durationDays: 1200 },
  { username: "Sovan", password: "van@151225", startDate: "2025-11-15", durationDays: 600 },
  { username: "Thearoth", password: "roth@151225", startDate: "2025-11-15", durationDays: 600 },
  { username: "Chungkhoang", password: "Khoang@151225", startDate: "2025-11-15", durationDays: 1200 },
  { username: "Pheaktra", password: "tra@151225", startDate: "2025-11-15", durationDays: 1200 },
  { username: "Sotheavath", password: "vath@151225", startDate: "2025-11-15", durationDays: 1200 },
  { username: "Sothynorom", password: "rom@151225", startDate: "2025-11-15", durationDays: 1200 },
  { username: "Ponareay", password: "nareay@151225", startDate: "2025-11-15", durationDays: 1200 },
  { username: "Dalin", password: "dalin@151225", startDate: "2025-11-15", durationDays: 1200 },
  { username: "Lina", password: "na@151225", startDate: "2025-11-15", durationDays: 1200 },
  { username: "Savuth", password: "savuth@151225", startDate: "2025-11-15", durationDays: 1200 },
  { username: "Makara", password: "makara@151225", startDate: "2025-11-15", durationDays: 1200 },
  { username: "Seavmey", password: "mey@151225", startDate: "2025-11-15", durationDays: 1200 },
  { username: "Oudom", password: "dom@151225", startDate: "2025-11-15", durationDays: 1200 },
  { username: "Sopheak", password: "pheak@151225", startDate: "2025-11-15", durationDays: 1200 },
  { username: "Ponleu", password: "ponleu@168", startDate: "2025-11-16", durationDays: 1000 },
  { username: "Boline", password: "boline@151225", startDate: "2025-11-15", durationDays: 1200 },
  { username: "Rangsey", password: "sey@151225", startDate: "2025-11-15", durationDays: 1200 },
  { username: "Sovannarath", password: "rath@151225", startDate: "2025-11-15", durationDays: 1200 },
  { username: "Channak", password: "nak@151225", startDate: "2025-11-15", durationDays: 1200 },
  { username: "Pichly", password: "pichly@151225", startDate: "2025-11-16", durationDays: 1200 },
  { username: "Soyvet", password: "vet@151225", startDate: "2025-11-16", durationDays: 1200 },
  { username: "Piseth", password: "seth@151225", startDate: "2025-11-16", durationDays: 1200 },
  { username: "Lyponleu", password: "ponleu@168", startDate: "2025-11-16", durationDays: 1200 },
  { username: "Sreynet", password: "net@121225", startDate: "2025-11-16", durationDays: 1200 },
  { username: "Arunrefa", password: "refa@121225", startDate: "2025-11-16", durationDays: 1200 },
  { username: "Chakriya", password: "ya@121225", startDate: "2025-11-16", durationDays: 1200 },
  { username: "Dararaksmey", password: "smey@121225", startDate: "2025-11-16", durationDays: 1200 },
  { username: "Sengpheaktra", password: "tra@121225", startDate: "2025-11-16", durationDays: 1200 },
  { username: "kimbunthav", password: "thav@171225", startDate: "2025-11-16", durationDays: 1200 },
  { username: "Sokla", password: "sokla@2025", startDate: "2025-11-16", durationDays: 1200 },
  { username: "Linda", password: "linda@2026", startDate: "2025-11-16", durationDays: 1200 },
  { username: "Sovan", password: "sovan@2025", startDate: "2025-11-16", durationDays: 1200 },
  { username: "Longpheng", password: "pheng@2026", startDate: "2026-1-10", durationDays: 1 },
  { username: "Thavongvuth", password: "vuth@168", startDate: "2026-1-10", durationDays: 1200 },
  { username: "Pichbondith", password: "bondith@168", startDate: "2026-1-14", durationDays: 1200 },
  { username: "Samart", password: "art@168", startDate: "2026-1-14", durationDays: 1200 },
  { username: "Kimsor", password: "kimsor@1280", startDate: "2026-1-14", durationDays: 365 },
  { username: "Kamsan2", password: "san@002", startDate: "2026-1-14", durationDays: 1200 },
  { username: "Chheang", password: "Chheang7272", startDate: "2026-1-28", durationDays: 1200 },
  { username: "Keyla", password: "262626", startDate: "2026-2-3", durationDays: 366 },
  { username: "Sokchan", password: "chan@168", startDate: "2026-2-3", durationDays: 1200 },
  { username: "Puthea", password: "puthea@168", startDate: "2026-2-3", durationDays: 200 },
  { username: "Vandy", password: "vandy@1280", startDate: "2026-2-3", durationDays: 168 },
  { username: "Smile", password: "Smile@12345", startDate: "2026-2-14", durationDays: 168 },
  { username: "K.Malin", password: "840876", startDate: "2026-2-21", durationDays: 1200 },
  { username: "Malin.K", password: "113268", startDate: "2026-2-21", durationDays: 1200 },
  { username: "Soksovannaro", password: "66664444@@", startDate: "2026-2-21", durationDays: 1200 },
  { username: "Lyheng", password: "1", startDate: "2026-2-21", durationDays: 600 },
  { username: "Uonsroem", password: "060820", startDate: "2026-2-21", durationDays: 365 },
  { username: "HENGSOKLIN", password: "448899", startDate: "2026-2-21", durationDays: 1200 },
  { username: "Thanphakdei", password: "Thanphakdei15", startDate: "2026-2-22", durationDays: 366 },
  { username: "Chuncheu", password: "cheu@9999", startDate: "2026-2-22", durationDays: 1300 },
  { username: "SeangE1", password: "E@9999", startDate: "2026-2-22", durationDays: 1200 },
  { username: "SeangE2", password: "E@9999", startDate: "2026-2-22", durationDays: 1200 },
  { username: "VONG123", password: "vong123", startDate: "2026-2-22", durationDays: 600 },
  { username: "Vann_Sotheara", password: "Sotheara16", startDate: "2026-2-22", durationDays: 600 },
  { username: "Cheataso", password: "22datefeb2k26kh", startDate: "2026-2-22", durationDays: 600 },
  { username: "Min_Soeurn", password: "LOVEYOU", startDate: "2026-2-22", durationDays: 600 },
  { username: "BLOOD", password: "R078688892k", startDate: "2026-2-22", durationDays: 600 },
  { username: "Dara", password: "1989", startDate: "2026-2-25", durationDays: 900 },
  { username: "Jesa", password: "jesa178", startDate: "2026-3-03", durationDays: 366 },
  { username: "Semsarith", password: "Babymilo123", startDate: "2026-3-03", durationDays: 400 },
  { username: "Phea", password: "phea168", startDate: "2026-3-03", durationDays: 390 },
  { username: "HeangphonMD10", password: "Phon@168", startDate: "2026-4-03", durationDays: 366 },
  { username: "2HeangphonMD10", password: "Phon@168", startDate: "2026-4-03", durationDays: 366 },
  { username: "3HeangphonMD10", password: "Phon@168", startDate: "2026-4-03", durationDays: 366 },
  { username: "Vannak1", password: "Nak168168", startDate: "2026-4-03", durationDays: 366 },
  { username: "Vannak2", password: "Nak168168", startDate: "2026-4-03", durationDays: 366 },
  { username: "Phearun168", password: "Phearun$168", startDate: "2026-4-03", durationDays: 366 },
  { username: "Lormengkorng33", password: "3", startDate: "2026-4-03", durationDays: 366 },
  { username: "Regina", password: "Regina1017", startDate: "2026-5-03", durationDays: 1200 },
  { username: "Kosalsen111", password: "11223344", startDate: "2026-5-03", durationDays: 366 },
  { username: "Mengleang", password: "leang12345", startDate: "2026-16-03", durationDays: 366 },
  { username: "Laydavin", password: "1314925", startDate: "2026-16-03", durationDays: 366 },
  { username: "samloth168L9", password: "sean55@", startDate: "2026-18-03", durationDays: 366 },
  { username: "vouchleng22", password: "Leng22", startDate: "2026-23-03", durationDays: 600 },
  { username: "Mony02", password: "MonyMD10", startDate: "2026-24-03", durationDays: 367 },
  { username: "Phut", password: "PhutMD10", startDate: "2026-24-03", durationDays: 366 },
  { username: "THUL.YEN", password: "19.23.19", startDate: "2026-24-03", durationDays: 366 },
  { username: "Chheng.theng", password: "2233", startDate: "2026-25-03", durationDays: 366 },
  { username: "Dakhid168", password: "Khid168", startDate: "2026-26-03", durationDays: 366 },
  { username: "Khenchanthou", password: "a12345678", startDate: "2026-26-03", durationDays: 366 },
  { username: "Sokreaksmey", password: "Smey1994", startDate: "2026-28-03", durationDays: 366 },
  { username: "Chanbopha", password: "bopha123", startDate: "2026-28-03", durationDays: 367 },
  { username: "Say", password: "saysay@98", startDate: "2026-28-03", durationDays: 600 },
  { username: "Visalkim", password: "010822", startDate: "2026-28-03", durationDays: 367 },
  { username: "Chhorn.Sokay", password: "apple009", startDate: "2026-28-03", durationDays: 367 },
  { username: "David12", password: "David1217", startDate: "2026-03-04", durationDays: 90 },
  { username: "Exam26", password: "54321", startDate: "2026-07-04", durationDays: 367 },
  { username: "Heakbunheang", password: "heang123", startDate: "2026-13-04", durationDays: 90 },
  { username: "Mony", password: "Keamony21", startDate: "2026-28-04", durationDays: 367 },
  { username: "soklyr", password: "sokly@#$123", startDate: "2026-19-05", durationDays: 367 },
  { username: "KwangNak", password: "230499", startDate: "2026-20-05", durationDays: 367 },
  { username: "Sokla2", password: "31071999", startDate: "2026-20-05", durationDays: 367 },
  { username: "Sorin", password: "sorin9999", startDate: "2026-23-05", durationDays: 367 },
  { username: "Raksmey", password: "raksmey99", startDate: "2026-10-12", durationDays: 367 },
  { username: "Longpheng", password: "pheng168", startDate: "2026-26-05", durationDays: 367 },
  { username: "Nhemchenda", password: "Chendaa15@", startDate: "2026-28-05", durationDays: 367 },
  { username: "Chansey12@V", password: "Chan12&$", startDate: "2026-28-05", durationDays: 367 },
  { username: "ChincheaCheatta", password: "Cheatta78", startDate: "2026-28-05", durationDays: 367 },
  { username: "KongSovathpanha", password: "Panha", startDate: "2026-28-05", durationDays: 367 },
  { username: "Brokh", password: "Brokh2211", startDate: "2026-29-05", durationDays: 367 },
  { username: "Bilaka", password: "heaty140301", startDate: "2026-29-05", durationDays: 367 },
  { username: "Kaknika", password: "kaknika12", startDate: "2026-01-06", durationDays: 367 },
  { username: "Sethaka", password: "ka1403", startDate: "2026-02-06", durationDays: 834 },
  { username: "Menglong", password: "12345", startDate: "2026-07-06", durationDays: 367 },
  { username: "Kimlay", password: "lay123", startDate: "2026-09-06", durationDays: 367 },
  { username: "Sothyrak", password: "Sothyrak123456", startDate: "2026-24-06", durationDays: 367 },
  { username: "LyNa", password: "Lyna200497", startDate: "2026-25-06", durationDays: 457 },
  { username: "Simnatt", password: "570033", startDate: "2026-06-07", durationDays: 367 },
  { username: "Yoeurtyen", password: "Yen0709", startDate: "2026-06-07", durationDays: 367 },
  { username: "Uklonghor", password: "848550", startDate: "2026-07-07", durationDays: 367 },
  { username: "Seyha", password: "@seyha999", startDate: "2026-07-07", durationDays: 367 },
  { username: "Bunheang", password: "heang168", startDate: "2026-08-07", durationDays: 367 },
  { username: "Sovannarom", password: "7344440", startDate: "2026-08-07", durationDays: 367 },
  { username: "Pengse", password: "123456", startDate: "2026-13-07", durationDays: 367 },
  { username: "laysreynich", password: "123456789", startDate: "2026-15-07", durationDays: 367 },
  { username: "Chamroeun2", password: "chomroeun03/11/1993", startDate: "2026-15-07", durationDays: 367 },
  { username: "Chanreaksmey", password: "mey#2025", startDate: "2026-17-07", durationDays: 367 },
  { username: "Lonponleu", password: "Leu9999", startDate: "2026-17-07", durationDays: 367 },
  { username: "Virakyut", password: "yut168", startDate: "2026-20-07", durationDays: 367 },
  { username: "Lyminh", password: "minh168", startDate: "2026-21-07", durationDays: 367 },
  { username: "Veasna", password: "211220", startDate: "2026-06-08", durationDays: 367 },
  { username: "Lyboromey", password: "mey12345", startDate: "2026-20-08", durationDays: 367 },
  { username: "SOEURAVY", password: "300594", startDate: "2026-27-08", durationDays: 367 },
  { username: "oung_ekreach", password: "20010719", startDate: "2026-03-09", durationDays: 367 },
  { username: "Soksovannaro168", password: "168168@@", startDate: "2026-09-09", durationDays: 367 },
  { username: "Sreypau", password: "Sreypau", startDate: "2026-24-09", durationDays: 367 },
  { username: "Rath", password: "rath@2026", startDate: "2026-21-10", durationDays: 367 },
  { username: "Measpisey", password: "pisey@2026", startDate: "2026-21-10", durationDays: 367 },
  { username: "Panha", password: "1808", startDate: "2026-18-11", durationDays: 367 },


  { username: "Sokla2", password: "sokla9999", startDate: "2026-21-10", durationDays: 1200 },
  { username: "Sopheap_pheakdey", password: "Pheakdey@2020", startDate: "2026-29-11", durationDays: 367 },

  //----Renew Account-----
  { username: "Reovan", password: "sovan@2025", startDate: "2025-11-11", durationDays: 1100 },
  { username: "Sovan", password: "sovan@2025", startDate: "2025-11-11", durationDays: 1100 },
  { username: "Sovan", password: "11112222", startDate: "2026-20-11", durationDays: 800 },

  //------laboratory accounts-----
  { username: "Test", password: "test@2026", startDate: "2026-29-05", durationDays: 3 },
  { username: "Test02", password: "Smey1994", startDate: "2026-01-08", durationDays: 30 },

  //------Test accounts-----

  { username: "DES01", password: "001", startDate: "2026-30-12", durationDays: 1200 },
  { username: "DES02", password: "002", startDate: "2026-30-12", durationDays: 1200 },
  { username: "DES03", password: "003", startDate: "2026-30-12", durationDays: 1200 },
  { username: "DES04", password: "004", startDate: "2026-30-12", durationDays: 1200 },
  { username: "DES05", password: "005", startDate: "2026-30-12", durationDays: 1200 },
  { username: "DES06", password: "006", startDate: "2026-30-12", durationDays: 1200 }
];

// === Initialize Users ===
(function initUsers() {
  const db = loadDB();
  if (!db.users) db.users = {};

  for (const oldKey in db.users) {
    if (!oldKey.includes(":::")) {
      delete db.users[oldKey];
    }
  }

  USERS.forEach(u => {
    const key = getUserKey(u.username, u.password);
    if (!db.users[key]) {
      db.users[key] = {
        username: u.username,
        password: u.password,
        deviceId: null,
        sessionToken: null,
        status: "logged_out",
        waitingDevice: null,
        requestId: null,
        declineMessage: null,
        lastActive: 0,
        startDate: u.startDate || null,
        durationDays: u.durationDays || 365,
        lastUrl: null,
        deviceInfo: null,
        pendingDeviceInfo: null
      };
    } else {
      db.users[key].username = u.username;
      db.users[key].password = u.password;
      if (!db.users[key].startDate) db.users[key].startDate = u.startDate || null;
      if (!db.users[key].durationDays) db.users[key].durationDays = u.durationDays || 365;
      if (db.users[key].lastUrl === undefined) db.users[key].lastUrl = null;
    }
  });

  saveDB(db);
})();

function genToken() { return crypto.randomUUID(); }

// === EXPIRATION HANDLER ===
function isExpired(user) {
  if (!user.startDate) return false;
  const start = new Date(user.startDate).getTime();
  const expire = start + user.durationDays * 24 * 60 * 60 * 1000;
  return Date.now() >= expire;
}

function expireTimestamp(user) {
  if (!user.startDate) return null;
  const start = new Date(user.startDate).getTime();
  return start + user.durationDays * 24 * 60 * 60 * 1000;
}

// === LOGIN ROUTE (គាំទ្រទាំងគណនីចាស់ USERS, គណនីទិញ Online, និង Profile/Password ថ្មី) ===
app.post("/login", async (req, res) => {
  const { username, password, deviceId } = req.body || {};
  if (!username || !password || !deviceId)
    return res.json({ success: false, message: "Missing inputs" });

  const db = loadDB();
  const key = getUserKey(username, password);
  const cleanUserKey = sanitizeKey(username);

  // ពិនិត្យមើលថា Username ចាស់ត្រូវបានប្តូរទៅឈ្មោះថ្មីហើយឬនៅ
  const disabledInfo = await fbGet("disabled_usernames/" + cleanUserKey);
  if (disabledInfo && disabledInfo.movedTo) {
    return res.json({
      success: false,
      message: "Username នេះត្រូវបានផ្លាស់ប្តូរហើយ! សូមប្រើ Username ថ្មីរបស់អ្នក។"
    });
  }

  // ពិនិត្យគណនីទិញ Online ឬគណនីដែលបានប្តូរ Profile/Password ក្នុង Firebase
  const paidUser = await fbGet("paid_users/" + cleanUserKey);
  if (paidUser) {
    const inputHash = hashPass(password);
    if (paidUser.passwordHash === inputHash) {
      if (!db.users[key]) {
        db.users[key] = {
          username: paidUser.username,
          password: password,
          deviceId: null,
          sessionToken: null,
          status: "logged_out",
          waitingDevice: null,
          requestId: null,
          declineMessage: null,
          lastActive: 0,
          startDate: paidUser.startDate,
          durationDays: paidUser.durationDays || 365,
          lastUrl: null,
          deviceInfo: null,
          pendingDeviceInfo: null
        };
      } else {
        db.users[key].startDate = paidUser.startDate;
        db.users[key].durationDays = paidUser.durationDays || 365;
      }
      saveDB(db);
    } else if (paidUser.oldPasswordHash && paidUser.oldPasswordHash === inputHash) {
      return res.json({ success: false, message: "Wrong password" });
    }
  }

  const user = db.users[key];

  if (!user) {
    const usernameExists = Object.values(db.users).some(u => u.username === username) || !!paidUser;
    if (!usernameExists) {
      return res.json({ success: false, message: "Invalid username" });
    }
    return res.json({ success: false, message: "Wrong password" });
  }

  // CHECK EXPIRATION
  if (isExpired(user)) {
    return res.json({
      success: false,
      expired: true,
      expireAt: expireTimestamp(user),
      message: "Account expired. Please contact admin."
    });
  }

  // CHECK DECLINE
  if (user.declineMessage) {
    const msg = user.declineMessage;
    user.declineMessage = null;
    saveDB(db);
    return res.json({ success: false, isDeclined: true, message: msg });
  }

  const ip = req.headers['x-forwarded-for']?.split(',')[0] || req.socket.remoteAddress || "Unknown IP";
  const ua = req.headers['user-agent'];
  const { browser, os } = parseUserAgent(ua);
  const currentDeviceInfo = { ip, browser, os };

  user.lastActive = Date.now();

  // FIRST LOGIN
  if (!user.deviceId) {
    user.deviceId = deviceId;
    user.sessionToken = genToken();
    user.deviceInfo = currentDeviceInfo;
    user.status = "active";
    saveDB(db);
    return res.json({
      success: true,
      token: user.sessionToken,
      expireAt: expireTimestamp(user),
      lastUrl: user.lastUrl
    });
  }

  // SAME DEVICE LOGIN
  if (user.deviceId === deviceId) {
    if (!user.sessionToken) user.sessionToken = genToken();
    user.deviceInfo = currentDeviceInfo;
    user.status = "active";
    saveDB(db);
    return res.json({
      success: true,
      token: user.sessionToken,
      expireAt: expireTimestamp(user),
      lastUrl: user.lastUrl
    });
  }

  // SECOND DEVICE LOGIN → REQUEST APPROVAL
  user.status = "pending";
  user.waitingDevice = deviceId;
  user.requestId = genToken();
  user.pendingDeviceInfo = currentDeviceInfo;
  saveDB(db);

  return res.json({
    success: false,
    requiresApproval: true,
    requestId: user.requestId,
    message: "Waiting for approval..."
  });
});

// === UPDATE PROGRESS ===
app.post("/update-progress", (req, res) => {
  const { username, token, url } = req.body;
  if (!username || !token || !url) return res.json({ success: false });

  const db = loadDB();
  const user = findUserByUsernameAndToken(db, username, token);

  if (user) {
    user.lastUrl = url;
    user.lastActive = Date.now();
    saveDB(db);
    return res.json({ success: true });
  }

  return res.json({ success: false, forceLogout: true, message: "Invalid token" });
});

// === CHECK REQUESTS ===
app.post("/check-requests", (req, res) => {
  const { username, token } = req.body;

  const db = loadDB();
  const user = findUserByUsernameAndToken(db, username, token);

  if (user) {
    const now = Date.now();
    if (now - user.lastActive > 10000) {
      user.lastActive = now;
      saveDB(db);
    }

    if (user.status === "pending") {
      return res.json({ hasRequest: true, requestId: user.requestId, deviceInfo: user.pendingDeviceInfo });
    }

    return res.json({ hasRequest: false });
  }

  if (username && token) {
    return res.json({ success: false, forceLogout: true, message: "Invalid token" });
  }

  return res.json({ hasRequest: false });
});

// === APPROVE ===
app.post("/approve", (req, res) => {
  const { username, requestId } = req.body;

  const db = loadDB();
  const user = Object.values(db.users).find(
    u => u.username === username && u.requestId === requestId
  );

  if (user) {
    user.deviceId = user.waitingDevice;
    user.sessionToken = genToken();
    user.deviceInfo = user.pendingDeviceInfo;
    user.status = "active";
    user.waitingDevice = null;
    user.requestId = null;
    user.pendingDeviceInfo = null;
    saveDB(db);
    return res.json({ success: true });
  }

  return res.json({ success: false });
});

// === DECLINE ===
app.post("/decline", (req, res) => {
  const { username, requestId } = req.body;

  const db = loadDB();
  const user = Object.values(db.users).find(
    u => u.username === username && (requestId ? u.requestId === requestId : u.status === "pending")
  );

  if (user) {
    user.declineMessage =
      "Sorry! Account owner did not approve. សូមទោស! ម្ចាស់គណនីមិនអនុញ្ញាតទេ។";

    user.status = "active";
    user.waitingDevice = null;
    user.requestId = null;
    user.pendingDeviceInfo = null;

    saveDB(db);
    return res.json({ success: true });
  }

  return res.json({ success: false });
});

// === LOGOUT ===
app.post("/logout", (req, res) => {
  const { token } = req.body;

  const db = loadDB();

  for (const k in db.users) {
    const u = db.users[k];

    if (u.sessionToken === token) {
      u.sessionToken = null;
      u.deviceId = null;
      u.status = "logged_out";
      saveDB(db);
      return res.json({ success: true });
    }
  }

  res.json({ success: false });
});

// === AUTO LOGOUT (30min inactive) ===
setInterval(() => {
  const db = loadDB();
  const now = Date.now();

  let updateNeeded = false;

  for (const k in db.users) {
    const u = db.users[k];

    if (u.deviceId && u.lastActive && now - u.lastActive > 30 * 60 * 1000) {
      u.deviceId = null;
      u.sessionToken = null;
      u.status = "logged_out";
      u.waitingDevice = null;
      u.requestId = null;

      updateNeeded = true;
    }
  }

  if (updateNeeded) saveDB(db);
}, 60000);

/* ========================================================= */
/* ១. FREE TRIAL LOGIN (២៤ ម៉ោង | ៥០ សំណួរដំបូង | AI ៥ ដង)   */
/* ========================================================= */
app.post("/trial-login", async (req, res) => {
  try {
    const { name, contact, deviceId } = req.body || {};
    if (!deviceId) return res.json({ success: false, message: "Missing deviceId" });

    const devKey = sanitizeKey(deviceId);
    const existing = await fbGet("trial_devices/" + devKey);
    const now = Date.now();

    if (existing) {
      if (now >= existing.expireAt) {
        return res.json({
          success: false,
          trialExpired: true,
          message: "ឧបករណ៍នេះបានប្រើប្រាស់ការសាកល្បង ២៤ ម៉ោងរួចហើយ! សូមទិញគណនីពេញ ($5/ឆ្នាំ) ដើម្បីបន្តការសិក្សា។"
        });
      }
      return res.json({
        success: true,
        isTrial: true,
        name: existing.name || "Guest",
        expireAt: existing.expireAt,
        aiUsed: existing.aiUsed || 0,
        aiLimit: TRIAL_AI_LIMIT,
        maxQuestions: TRIAL_MAX_QUESTIONS
      });
    }

    if (!name || !contact) {
      return res.json({ success: false, message: "សូមបំពេញឈ្មោះ និងលេខទូរស័ព្ទ/Telegram ជាមុនសិន!" });
    }

    const expireAt = now + TRIAL_DURATION_MS;
    const trialRecord = {
      deviceId,
      name: String(name).trim(),
      contact: String(contact).trim(),
      startedAt: now,
      expireAt,
      aiUsed: 0,
      usedQIds: []
    };
    await fbSet("trial_devices/" + devKey, trialRecord);

    sendTelegramText(`🎁 មានអ្នកចូលសាកល្បងថ្មី (Free Trial 24h)\n👤 ឈ្មោះ៖ ${trialRecord.name}\n📱 ទំនាក់ទំនង៖ ${trialRecord.contact}`);

    return res.json({
      success: true,
      isTrial: true,
      name: trialRecord.name,
      expireAt,
      aiUsed: 0,
      aiLimit: TRIAL_AI_LIMIT,
      maxQuestions: TRIAL_MAX_QUESTIONS
    });
  } catch (e) {
    return res.status(500).json({ success: false, message: e.message });
  }
});

/* ========================================================= */
/* ២. AI EXPLAIN (ដែន AI ៥ ដងសម្រាប់ Trial | ឥតកំណត់សម្រាប់ User) */
/* ========================================================= */
app.post("/ai-explain", async (req, res) => {
  try {
    const { question, correct, incorrect, isTrial, deviceId, qId } = req.body;
    let trialRecord = null;
    let devKey = null;

    if (isTrial) {
      if (!deviceId) {
        return res.status(403).json({ success: false, requireUpgrade: true, message: "មិនស្គាល់ឧបករណ៍សាកល្បង!" });
      }
      devKey = sanitizeKey(deviceId);
      trialRecord = await fbGet("trial_devices/" + devKey);
      if (!trialRecord || Date.now() >= trialRecord.expireAt) {
        return res.status(403).json({
          success: false,
          requireUpgrade: true,
          message: "អស់ម៉ោងសាកល្បង ២៤ ម៉ោងហើយ! សូមទិញគណនីពេញ ($5/ឆ្នាំ) ដើម្បីប្រើប្រាស់បន្ត។"
        });
      }
      const usedIds = Array.isArray(trialRecord.usedQIds) ? trialRecord.usedQIds : [];
      const alreadyOpenedThisQ = qId && usedIds.includes(qId);
      if (!alreadyOpenedThisQ && (trialRecord.aiUsed || 0) >= TRIAL_AI_LIMIT) {
        return res.status(403).json({
          success: false,
          requireUpgrade: true,
          aiLimitReached: true,
          aiUsed: trialRecord.aiUsed || TRIAL_AI_LIMIT,
          aiLimit: TRIAL_AI_LIMIT,
          message: "អ្នកបានប្រើ AI សាកល្បងគ្រប់ ៥ ដងហើយ! សូមទិញគណនីពេញ ($5/ឆ្នាំ) ដើម្បីប្រើ AI ដោយគ្មានដែនកំណត់។"
        });
      }
    }

    let resultData = null;
    if (qId) {
      const cached = await fbGet("ai_explanations/" + sanitizeKey(qId));
      if (cached && cached.explanation && cached.explanation !== "មិនអាចបង្កើតការពន្យល់បានទេ។") {
        resultData = {
          keywords: Array.isArray(cached.keywords) ? cached.keywords : [],
          explanation: cached.explanation
        };
      }
    }

    if (!resultData) {
      const apiKey = (process.env.GEMINI_API_KEY || "").trim();
      if (!apiKey) {
        return res.status(500).json({ success: false, message: "មិនទាន់បានដាក់ GEMINI_API_KEY ក្នុង Render Environment ទេ!" });
      }

      const prompt = `អ្នកគឺជាសាស្ត្រាចារ្យវេជ្ជសាស្ត្រជំនាញត្រៀមប្រឡងថ្នាក់ជាតិកម្ពុជា។
សំណួរ៖ ${question}
ចម្លើយត្រឹមត្រូវ៖ ${correct}
ចម្លើយផ្សេងៗ៖ ${(incorrect || []).join(" | ")}

សូមត្រឡប់មកវិញជាទម្រង់ JSON តែប៉ុណ្ណោះ៖
{
  "keywords": ["ពាក្យគន្លឹះសំខាន់ៗ ៣ ទៅ ៦ ពាក្យ ដែលដកស្រង់ចេញពីអត្ថបទសំណួរខាងលើទាំងស្រុង ដើម្បីងាយចាំនិងរកចម្លើយឃើញ"],
  "explanation": "ពន្យល់ខ្លីៗ ច្បាស់លាស់ ជាភាសាខ្មែរ អំពីមូលហេតុដែលចម្លើយត្រឹមត្រូវនោះត្រូវ និងប្រៀបធៀបសង្ខេបជាមួយចម្លើយខុស"
}`;

      const aiRes = await fetch(GEMINI_API_BASE + apiKey, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json" }
        })
      });

      const data = await aiRes.json();
      if (!aiRes.ok || data.error) {
        return res.status(500).json({
          success: false,
          message: data?.error?.message || `Gemini API Error (HTTP ${aiRes.status})`
        });
      }

      let rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
      if (!rawText) {
        return res.status(500).json({ success: false, message: "Gemini មិនបានបញ្ជូនអត្ថបទត្រឡប់មកវិញទេ។" });
      }
      rawText = rawText.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```$/i, "").trim();

      let parsed = {};
      try {
        parsed = JSON.parse(rawText);
      } catch (parseErr) {
        parsed = { keywords: [], explanation: rawText };
      }

      if (!parsed.explanation) {
        return res.status(500).json({ success: false, message: "ទម្រង់ចម្លើយ AI មិនត្រឹមត្រូវ។" });
      }

      resultData = {
        keywords: Array.isArray(parsed.keywords) ? parsed.keywords : [],
        explanation: parsed.explanation
      };

      if (qId) {
        fbSet("ai_explanations/" + sanitizeKey(qId), { ...resultData, createdAt: Date.now() }).catch(() => {});
      }
    }

    let newAiUsed = null;
    if (isTrial && trialRecord && devKey) {
      const usedIds = Array.isArray(trialRecord.usedQIds) ? trialRecord.usedQIds : [];
      if (!qId || !usedIds.includes(qId)) {
        newAiUsed = (trialRecord.aiUsed || 0) + 1;
        if (qId) usedIds.push(qId);
        await fbPatch("trial_devices/" + devKey, { aiUsed: newAiUsed, usedQIds: usedIds });
      } else {
        newAiUsed = trialRecord.aiUsed || 0;
      }
    }

    return res.json({
      success: true,
      keywords: resultData.keywords,
      explanation: resultData.explanation,
      aiUsed: newAiUsed,
      aiLimit: isTrial ? TRIAL_AI_LIMIT : null
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

/* ========================================================= */
/* ៣. បញ្ជូនវិក្កយបត្រ KHQR ទៅ Telegram Bot (Approve / Reject) */
/* ========================================================= */
app.post("/submit-payment", async (req, res) => {
  try {
    const { planType, username, password, contact, slipBase64 } = req.body || {};
    const cleanUsername = String(username || "").trim();
    const cleanPassword = String(password || "").trim();
    const cleanContact = String(contact || "").trim();

    if (!cleanUsername || !cleanPassword || !cleanContact || !slipBase64) {
      return res.json({ success: false, message: "សូមបំពេញព័ត៌មាន និងបង្ហោះរូបភាពវិក្កយបត្រឲ្យបានគ្រប់គ្រាន់!" });
    }

    const userKey = sanitizeKey(cleanUsername);
    const isRenew = planType === "renew";
    const amountLabel = isRenew ? "$2 / ១ឆ្នាំ (បន្តសុពលភាព)" : "$5 / ១ឆ្នាំ (គណនីថ្មី)";

    if (!isRenew) {
      const existsInStatic = USERS.some(u => sanitizeKey(u.username) === userKey);
      const existsInPaid = await fbGet("paid_users/" + userKey);
      if (existsInStatic || existsInPaid) {
        return res.json({
          success: false,
          message: `Username "${cleanUsername}" មានអ្នកប្រើរួចហើយ! សូមដាក់ឈ្មោះផ្សេង (ឧ. ${cleanUsername}2026) ឬជ្រើសរើស «បន្តសុពលភាព» បើជាគណនីរបស់អ្នក។`
        });
      }
    }

    const botToken = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
    const chatId = (process.env.TELEGRAM_CHAT_ID || "").trim();
    if (!botToken || !chatId) {
      return res.status(500).json({ success: false, message: "មិនទាន់បានកំណត់ TELEGRAM_BOT_TOKEN ឬ TELEGRAM_CHAT_ID លើ Render ទេ!" });
    }

    const orderId = "ORD" + Date.now().toString().slice(-6) + Math.floor(Math.random() * 90 + 10);
    const orderKey = sanitizeKey(orderId);
    const orderData = {
      orderId,
      planType: isRenew ? "renew" : "new",
      amount: isRenew ? 2 : 5,
      username: cleanUsername,
      userKey,
      passwordHash: hashPass(cleanPassword),
      contact: cleanContact,
      status: "pending",
      createdAt: Date.now()
    };
    await fbSet("payment_orders/" + orderKey, orderData);

    const match = String(slipBase64).match(/^data:(image\/\w+);base64,(.+)$/);
    const mime = match ? match[1] : "image/jpeg";
    const imgBuf = Buffer.from(match ? match[2] : slipBase64, "base64");

    const caption = [
      `💳 ការបង់ប្រាក់ថ្មី #${orderId}`,
      `📦 កញ្ចប់៖ ${amountLabel}`,
      `👤 Username៖ ${cleanUsername}`,
      `📱 ទំនាក់ទំនង៖ ${cleanContact}`,
      `🕒 ថ្ងៃទី៖ ${todayYMD()}`,
      ``,
      `សូមផ្ទៀងផ្ទាត់សារធនាគារ រួចចុចប៊ូតុងខាងក្រោម៖`
    ].join("\n");

    const form = new FormData();
    form.append("chat_id", chatId);
    form.append("photo", new Blob([imgBuf], { type: mime }), `slip_${orderId}.jpg`);
    form.append("caption", caption);
    form.append("reply_markup", JSON.stringify({
      inline_keyboard: [[
        { text: "✅ Approve (បើកគណនីភ្លាម)", callback_data: `approve_order:${orderId}` },
        { text: "❌ Reject (បដិសេធ)", callback_data: `reject_order:${orderId}` }
      ]]
    }));

    const tgRes = await fetch(tgApiUrl(botToken, "sendPhoto"), {
      method: "POST",
      body: form
    });
    const tgJson = await tgRes.json();
    if (!tgJson.ok) {
      return res.status(500).json({ success: false, message: "Telegram Error: " + (tgJson.description || "Cannot send slip") });
    }

    return res.json({ success: true, orderId });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

/* ========================================================= */
/* ៤. ពិនិត្យស្ថានភាព Order (Frontend Poll រៀងរាល់ ៣ វិនាទី)  */
/* ========================================================= */
app.get("/order-status/:orderId", async (req, res) => {
  const order = await fbGet("payment_orders/" + sanitizeKey(req.params.orderId));
  if (!order) return res.json({ success: false, status: "not_found" });
  return res.json({ success: true, status: order.status });
});

/* ========================================================= */
/* ៥. TELEGRAM WEBHOOK (ទទួលការចុច Approve / Reject ១ ចុច)  */
/* ========================================================= */
app.post("/telegram-webhook", async (req, res) => {
  try {
    const cb = req.body?.callback_query;
    if (!cb || !cb.data) return res.sendStatus(200);

    const botToken = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
    const adminChatId = String(process.env.TELEGRAM_CHAT_ID || "").trim();
    const senderChatId = String(cb.message?.chat?.id || "");

    if (!botToken || senderChatId !== adminChatId) return res.sendStatus(200);

    const [action, orderId] = cb.data.split(":");
    if (!orderId) return res.sendStatus(200);

    // គ្រប់គ្រងប៊ូតុង Approve / Reject សំណើភ្លេចលេខសម្ងាត់
    if (action === "approve_reset" || action === "reject_reset") {
      const reqKey = sanitizeKey(orderId);
      const rst = await fbGet("reset_requests/" + reqKey);
      if (!rst || rst.status !== "pending") {
        await fetch(tgApiUrl(botToken, "answerCallbackQuery"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ callback_query_id: cb.id, text: "សំណើនេះត្រូវបានដោះស្រាយរួចហើយ!" })
        });
        return res.sendStatus(200);
      }

      let notice = "";
      if (action === "approve_reset") {
        const existingFb = (await fbGet("paid_users/" + rst.userKey)) || {};
        await fbSet("paid_users/" + rst.userKey, {
          ...existingFb,
          username: rst.username,
          passwordHash: rst.newPasswordHash,
          oldPasswordHash: rst.oldPasswordHash || existingFb.oldPasswordHash || null,
          startDate: existingFb.startDate || rst.startDate,
          durationDays: existingFb.durationDays || rst.durationDays || 365,
          contact: existingFb.contact || rst.contact,
          updatedAt: Date.now()
        });
        await fbPatch("reset_requests/" + reqKey, { status: "approved", approvedAt: Date.now(), newPasswordHash: null });

        const db = loadDB();
        for (const k in db.users) {
          if (sanitizeKey(db.users[k].username) === rst.userKey) delete db.users[k];
        }
        saveDB(db);
        notice = "\n\n✅ បានអនុម័ត — លេខសម្ងាត់ថ្មីដំណើរការហើយ!";
      } else {
        await fbPatch("reset_requests/" + reqKey, { status: "rejected", rejectedAt: Date.now(), newPasswordHash: null });
        notice = "\n\n❌ បានបដិសេធសំណើ";
      }

      await fetch(tgApiUrl(botToken, "editMessageText"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: senderChatId,
          message_id: cb.message.message_id,
          text: (cb.message.text || "") + notice,
          reply_markup: { inline_keyboard: [] }
        })
      });
      await fetch(tgApiUrl(botToken, "answerCallbackQuery"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          callback_query_id: cb.id,
          text: action === "approve_reset" ? "✅ បានប្តូរលេខសម្ងាត់ជោគជ័យ!" : "❌ បានបដិសេធ!"
        })
      });
      return res.sendStatus(200);
    }

    // គ្រប់គ្រងប៊ូតុង Approve / Reject ការបង់ប្រាក់ KHQR
    const orderKey = sanitizeKey(orderId);
    const order = await fbGet("payment_orders/" + orderKey);
    if (!order) {
      await fetch(tgApiUrl(botToken, "answerCallbackQuery"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ callback_query_id: cb.id, text: "រកមិនឃើញ Order នេះទេ!" })
      });
      return res.sendStatus(200);
    }

    if (order.status !== "pending") {
      await fetch(tgApiUrl(botToken, "answerCallbackQuery"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ callback_query_id: cb.id, text: `Order នេះបាន ${order.status} រួចហើយ!` })
      });
      return res.sendStatus(200);
    }

    let statusNotice = "";
    if (action === "approve_order") {
      await fbSet("paid_users/" + order.userKey, {
        username: order.username,
        passwordHash: order.passwordHash,
        startDate: todayYMD(),
        durationDays: 365,
        contact: order.contact,
        planType: order.planType,
        updatedAt: Date.now()
      });
      await fbPatch("payment_orders/" + orderKey, { status: "approved", approvedAt: Date.now(), passwordHash: null });
      statusNotice = "\n\n✅ បានអនុម័ត (APPROVED) — គណនីបើកប្រើប្រាស់ ១ ឆ្នាំរួចរាល់!";
    } else if (action === "reject_order") {
      await fbPatch("payment_orders/" + orderKey, { status: "rejected", rejectedAt: Date.now(), passwordHash: null });
      statusNotice = "\n\n❌ បានបដិសេធ (REJECTED)";
    }

    await fetch(tgApiUrl(botToken, "editMessageCaption"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: senderChatId,
        message_id: cb.message.message_id,
        caption: (cb.message.caption || "") + statusNotice,
        reply_markup: { inline_keyboard: [] }
      })
    });

    await fetch(tgApiUrl(botToken, "answerCallbackQuery"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        callback_query_id: cb.id,
        text: action === "approve_order" ? "✅ បានបើកគណនីជោគជ័យ!" : "❌ បានបដិសេធ!"
      })
    });

    res.sendStatus(200);
  } catch (err) {
    console.error("Telegram webhook error:", err);
    res.sendStatus(200);
  }
});

/* ========================================================= */
/* ៦. ភ្ជាប់ Webhook ស្វ័យប្រវត្តិ                             */
/* ========================================================= */
async function registerTelegramWebhook() {
  const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  if (!token) return { ok: false, description: "Missing TELEGRAM_BOT_TOKEN" };
  const baseUrl = (process.env.RENDER_EXTERNAL_URL || DEFAULT_RENDER_URL).replace(/\/$/, "");
  const r = await fetch(tgApiUrl(token, "setWebhook"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: baseUrl + "/telegram-webhook" })
  });
  return await r.json();
}

app.get("/setup-telegram", async (req, res) => {
  res.json(await registerTelegramWebhook());
});

/* ========================================================= */
/* ៧. USER PROFILE (Name, Username, Sex, Password, PIN 6-Digit) */
/* ========================================================= */
app.post("/profile/get", async (req, res) => {
  const { username, token } = req.body || {};
  const db = loadDB();
  const user = findUserByUsernameAndToken(db, username, token);
  if (!user) return res.json({ success: false, message: "Session expired" });

  const userKey = sanitizeKey(user.username);
  const fbUser = await fbGet("paid_users/" + userKey);

  return res.json({
    success: true,
    profile: {
      fullName: fbUser?.fullName || user.username,
      username: user.username,
      sex: fbUser?.sex || "Male",
      hasPin: !!(fbUser && fbUser.pinHash),
      startDate: user.startDate || fbUser?.startDate || null,
      expireAt: expireTimestamp(user)
    }
  });
});

app.post("/profile/update", async (req, res) => {
  try {
    const { username, token, fullName, sex, newUsername, currentPassword, newPassword, recoveryPin } = req.body || {};
    const db = loadDB();
    const user = findUserByUsernameAndToken(db, username, token);
    if (!user) return res.json({ success: false, message: "Session ផុតកំណត់! សូម Login ម្តងទៀត។" });

    const oldUsername = user.username;
    const oldKey = sanitizeKey(oldUsername);
    const targetUsername = String(newUsername || oldUsername).trim();
    const newKey = sanitizeKey(targetUsername);
    const isChangingUsername = newKey !== oldKey;

    if (!targetUsername || targetUsername.length < 3) {
      return res.json({ success: false, message: "Username ត្រូវមានយ៉ាងតិច ៣ តួអក្សរ!" });
    }

    if (isChangingUsername) {
      const existsInStatic = USERS.some(u => sanitizeKey(u.username) === newKey);
      const existsInPaid = await fbGet("paid_users/" + newKey);
      if (existsInStatic || existsInPaid) {
        return res.json({ success: false, message: `Username "${targetUsername}" មានអ្នកប្រើរួចហើយ! សូមជ្រើសរើសឈ្មោះផ្សេង។` });
      }
    }

    let finalPassword = user.password;
    let oldPasswordHash = null;
    if (newPassword && String(newPassword).trim() !== "") {
      if (!currentPassword || String(currentPassword).trim() !== String(user.password)) {
        return res.json({ success: false, message: "លេខសម្ងាត់បច្ចុប្បន្នមិនត្រឹមត្រូវទេ!" });
      }
      if (String(newPassword).trim().length < 4) {
        return res.json({ success: false, message: "លេខសម្ងាត់ថ្មីត្រូវមានយ៉ាងតិច ៤ ខ្ទង់!" });
      }
      oldPasswordHash = hashPass(user.password);
      finalPassword = String(newPassword).trim();
    }

    const existingFb = (await fbGet("paid_users/" + oldKey)) || {};
    let finalPinHash = existingFb.pinHash || null;
    if (recoveryPin && String(recoveryPin).trim() !== "") {
      if (!/^\d{6}$/.test(String(recoveryPin).trim())) {
        return res.json({ success: false, message: "លេខកូដសង្គ្រោះ (Recovery PIN) ត្រូវតែជាលេខ ៦ ខ្ទង់គត់ (ឧ. 123456)!" });
      }
      finalPinHash = hashPass(String(recoveryPin).trim());
    }

    const updatedRecord = {
      ...existingFb,
      username: targetUsername,
      fullName: String(fullName || existingFb.fullName || targetUsername).trim(),
      sex: sex === "Female" ? "Female" : "Male",
      passwordHash: hashPass(finalPassword),
      oldPasswordHash: oldPasswordHash || existingFb.oldPasswordHash || null,
      pinHash: finalPinHash,
      startDate: user.startDate || existingFb.startDate || todayYMD(),
      durationDays: user.durationDays || existingFb.durationDays || 365,
      updatedAt: Date.now()
    };

    await fbSet("paid_users/" + newKey, updatedRecord);

    if (isChangingUsername) {
      await fbSet("disabled_usernames/" + oldKey, { movedTo: newKey, at: Date.now() });
      await fetch(FIREBASE_DB_URL + "/paid_users/" + oldKey + ".json", { method: "DELETE" }).catch(() => {});
    }

    const oldDbKey = getUserKey(oldUsername, user.password);
    const newDbKey = getUserKey(targetUsername, finalPassword);
    const clonedSession = { ...user, username: targetUsername, password: finalPassword };
    if (oldDbKey !== newDbKey) delete db.users[oldDbKey];
    db.users[newDbKey] = clonedSession;
    saveDB(db);

    return res.json({
      success: true,
      username: targetUsername,
      profile: {
        fullName: updatedRecord.fullName,
        username: targetUsername,
        sex: updatedRecord.sex,
        hasPin: !!finalPinHash,
        expireAt: expireTimestamp(clonedSession)
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

/* ========================================================= */
/* ៨. FORGOT PASSWORD — វិធីទី ១៖ ប្រើ Recovery PIN ៦ ខ្ទង់ (Auto) */
/* ========================================================= */
app.post("/forgot-password-pin", async (req, res) => {
  try {
    const { username, recoveryPin, newPassword } = req.body || {};
    const cleanUser = String(username || "").trim();
    const cleanPin = String(recoveryPin || "").trim();
    const cleanNewPass = String(newPassword || "").trim();

    if (!cleanUser || !cleanPin || !cleanNewPass) {
      return res.json({ success: false, message: "សូមបំពេញព័ត៌មានឲ្យបានគ្រប់គ្រាន់!" });
    }
    if (cleanNewPass.length < 4) {
      return res.json({ success: false, message: "លេខសម្ងាត់ថ្មីត្រូវមានយ៉ាងតិច ៤ ខ្ទង់!" });
    }

    const userKey = sanitizeKey(cleanUser);
    const fbUser = await fbGet("paid_users/" + userKey);
    if (!fbUser || !fbUser.pinHash) {
      return res.json({
        success: false,
        message: "គណនីនេះមិនទាន់បានកំណត់លេខកូដ PIN ៦ ខ្ទង់ក្នុង Profile ទេ! សូមប្រើផ្ទាំង «ស្នើសុំតាម Admin» ជំនួសវិញ។"
      });
    }
    if (fbUser.pinHash !== hashPass(cleanPin)) {
      return res.json({ success: false, message: "លេខកូដ PIN ៦ ខ្ទង់មិនត្រឹមត្រូវទេ!" });
    }

    await fbPatch("paid_users/" + userKey, {
      oldPasswordHash: fbUser.passwordHash || null,
      passwordHash: hashPass(cleanNewPass),
      updatedAt: Date.now()
    });

    const db = loadDB();
    for (const k in db.users) {
      if (sanitizeKey(db.users[k].username) === userKey) delete db.users[k];
    }
    saveDB(db);

    return res.json({ success: true, message: "✓ ប្តូរលេខសម្ងាត់ថ្មីដោយជោគជ័យ! សូមចូលប្រើប្រាស់ដោយលេខសម្ងាត់ថ្មីរបស់អ្នក។" });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

/* ========================================================= */
/* ៩. FORGOT PASSWORD — វិធីទី ២៖ ស្នើសុំតាម Telegram Bot (១ ចុច) */
/* ========================================================= */
app.post("/forgot-password-telegram", async (req, res) => {
  try {
    const { username, contact, newPassword } = req.body || {};
    const cleanUser = String(username || "").trim();
    const cleanContact = String(contact || "").trim();
    const cleanNewPass = String(newPassword || "").trim();

    if (!cleanUser || !cleanContact || !cleanNewPass) {
      return res.json({ success: false, message: "សូមបំពេញ Username, លេខទូរស័ព្ទ/Telegram និងលេខសម្ងាត់ថ្មី!" });
    }
    if (cleanNewPass.length < 4) {
      return res.json({ success: false, message: "លេខសម្ងាត់ថ្មីត្រូវមានយ៉ាងតិច ៤ ខ្ទង់!" });
    }

    const userKey = sanitizeKey(cleanUser);
    const fbUser = await fbGet("paid_users/" + userKey);
    const staticUser = USERS.find(u => sanitizeKey(u.username) === userKey);

    if (!fbUser && !staticUser) {
      return res.json({ success: false, message: `រកមិនឃើញគណនីឈ្មោះ "${cleanUser}" ក្នុងប្រព័ន្ធទេ!` });
    }

    const botToken = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
    const chatId = (process.env.TELEGRAM_CHAT_ID || "").trim();
    if (!botToken || !chatId) {
      return res.status(500).json({ success: false, message: "មិនទាន់បានកំណត់ Telegram Bot លើ Server ទេ!" });
    }

    const reqId = "RST" + Date.now().toString().slice(-6) + Math.floor(Math.random() * 90 + 10);
    const reqKey = sanitizeKey(reqId);
    const reqData = {
      reqId,
      username: fbUser ? fbUser.username : staticUser.username,
      userKey,
      contact: cleanContact,
      newPasswordHash: hashPass(cleanNewPass),
      oldPasswordHash: fbUser ? fbUser.passwordHash : hashPass(staticUser.password),
      startDate: fbUser?.startDate || staticUser?.startDate || todayYMD(),
      durationDays: fbUser?.durationDays || staticUser?.durationDays || 365,
      status: "pending",
      createdAt: Date.now()
    };
    await fbSet("reset_requests/" + reqKey, reqData);

    const msgText = [
      `🔑 សំណើសុំប្តូរលេខសម្ងាត់ថ្មី #${reqId}`,
      `👤 Username៖ ${reqData.username}`,
      `📱 ទំនាក់ទំនង៖ ${cleanContact}`,
      `🕒 ថ្ងៃទី៖ ${todayYMD()}`,
      ``,
      `បើពិតជាម្ចាស់គណនី សូមចុច Approve៖`
    ].join("\n");

    const tgRes = await fetch(tgApiUrl(botToken, "sendMessage"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: msgText,
        reply_markup: {
          inline_keyboard: [[
            { text: "✅ Approve Reset", callback_data: `approve_reset:${reqId}` },
            { text: "❌ Reject", callback_data: `reject_reset:${reqId}` }
          ]]
        }
      })
    });
    const tgJson = await tgRes.json();
    if (!tgJson.ok) {
      return res.status(500).json({ success: false, message: "Telegram Error: " + (tgJson.description || "Failed") });
    }

    return res.json({ success: true, reqId });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.get("/reset-status/:reqId", async (req, res) => {
  const item = await fbGet("reset_requests/" + sanitizeKey(req.params.reqId));
  if (!item) return res.json({ success: false, status: "not_found" });
  return res.json({ success: true, status: item.status });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log("Backend running on port " + PORT);
  registerTelegramWebhook().then(r => console.log("Telegram Webhook:", r)).catch(() => {});
});
