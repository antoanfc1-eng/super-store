require("dotenv").config();
const express = require("express");
const session = require("express-session");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, "data");
const UPLOAD_DIR = path.join(ROOT, "uploads");
const PRODUCTS_FILE = path.join(DATA_DIR, "products.json");
const ORDERS_FILE = path.join(DATA_DIR, "orders.json");
const CATEGORIES = ["سيارة", "شخصية", "هليات", "فتح عصابة"];
const MANAGER_ROLE_IDS = ["1552747531501445221", "1552747530343682108", "1573825672734965930"];

for (const dir of [DATA_DIR, UPLOAD_DIR]) fs.mkdirSync(dir, { recursive: true });
for (const file of [PRODUCTS_FILE, ORDERS_FILE]) if (!fs.existsSync(file)) fs.writeFileSync(file, "[]");
if (process.env.NODE_ENV === "production" && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32)) {
  throw new Error("Set a strong SESSION_SECRET (at least 32 characters) in production.");
}
app.set("trust proxy", 1);
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(session({
  name: "super.store.sid",
  secret: process.env.SESSION_SECRET || "local-development-only-change-this-secret",
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 7 * 24 * 60 * 60 * 1000 }
}));
app.use("/uploads", express.static(UPLOAD_DIR));
app.use(express.static(path.join(ROOT, "public")));

const readJson = file => JSON.parse(fs.readFileSync(file, "utf8"));
const writeJson = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2));
const readProducts = () => readJson(PRODUCTS_FILE);
const readOrders = () => readJson(ORDERS_FILE);
const hasDiscordConfig = () => ["DISCORD_CLIENT_ID", "DISCORD_CLIENT_SECRET", "DISCORD_REDIRECT_URI", "DISCORD_GUILD_ID", "DISCORD_BOT_TOKEN"].every(k => process.env[k]);

async function getMemberRoles(userId) {
  const url = `https://discord.com/api/v10/guilds/${process.env.DISCORD_GUILD_ID}/members/${userId}`;
  const response = await fetch(url, { headers: { Authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}` } });
  if (!response.ok) return [];
  const member = await response.json();
  return member.roles || [];
}
function manager(req) {
  return !!req.session.user && Array.isArray(req.session.roles) && req.session.roles.some(role => MANAGER_ROLE_IDS.includes(role));
}
function requireManager(req, res, next) {
  if (!manager(req)) return res.status(403).json({ error: "ليس لديك صلاحية إدارة المتجر." });
  next();
}

const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, UPLOAD_DIR),
  filename: (_, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(5).toString("hex")}${path.extname(file.originalname).toLowerCase()}`)
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_, file, cb) => {
    const ok = ["image/jpeg", "image/png", "image/webp"].includes(file.mimetype);
    cb(ok ? null : new Error("يسمح فقط بصور JPG و PNG و WEBP."), ok);
  }
});

app.get("/api/me", (req, res) => res.json({ loggedIn: !!req.session.user, user: req.session.user || null, canManage: manager(req) }));
app.get("/api/products", (_, res) => res.json(readProducts()));
app.get("/api/payment-info", (_, res) => res.json({ instructions: process.env.PAYMENT_INSTRUCTIONS || "ستتواصل معك الإدارة لتأكيد الطلب وإرسال طريقة الدفع." }));

app.get("/auth/discord", (req, res) => {
  if (!hasDiscordConfig()) return res.status(503).send("يرجى إعداد بيانات Discord OAuth في ملف .env أولاً.");
  const state = crypto.randomBytes(24).toString("hex");
  req.session.oauthState = state;
  const params = new URLSearchParams({ client_id: process.env.DISCORD_CLIENT_ID, redirect_uri: process.env.DISCORD_REDIRECT_URI, response_type: "code", scope: "identify", state });
  res.redirect(`https://discord.com/oauth2/authorize?${params}`);
});
app.get("/auth/discord/callback", async (req, res) => {
  try {
    if (!req.query.code || !req.query.state || req.query.state !== req.session.oauthState) return res.status(400).send("تعذر التحقق من تسجيل الدخول.");
    delete req.session.oauthState;
    const tokenResponse = await fetch("https://discord.com/api/v10/oauth2/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: process.env.DISCORD_CLIENT_ID, client_secret: process.env.DISCORD_CLIENT_SECRET, grant_type: "authorization_code", code: req.query.code, redirect_uri: process.env.DISCORD_REDIRECT_URI })
    });
    const token = await tokenResponse.json();
    if (!token.access_token) return res.status(401).send("فشل تسجيل الدخول عبر Discord. تحقق من Client ID وSecret وRedirect URI.");
    const userResponse = await fetch("https://discord.com/api/v10/users/@me", { headers: { Authorization: `Bearer ${token.access_token}` } });
    const user = await userResponse.json();
    const roles = await getMemberRoles(user.id);
    req.session.user = { id: user.id, username: user.username, avatar: user.avatar };
    req.session.roles = roles;
    res.redirect("/?admin=1#admin");
  } catch (error) { console.error("[DISCORD AUTH]", error); res.status(500).send("حدث خطأ أثناء تسجيل الدخول."); }
});
app.post("/auth/logout", (req, res) => req.session.destroy(() => res.json({ ok: true })));

app.post("/api/products", requireManager, upload.single("image"), (req, res) => {
  const name = String(req.body.name || "").trim();
  const price = Number(req.body.price);
  const category = CATEGORIES.includes(req.body.category) ? req.body.category : "";
  if (!name || name.length > 100 || !Number.isFinite(price) || price < 0 || !category || !req.file) {
    if (req.file) fs.unlinkSync(req.file.path);
    return res.status(400).json({ error: "أكمل الاسم والسعر والنوع وارفع صورة للمنتج." });
  }
  const product = { id: crypto.randomUUID(), name, price: Number(price.toFixed(2)), category, image: `/uploads/${req.file.filename}`, createdAt: new Date().toISOString() };
  const products = readProducts(); products.unshift(product); writeJson(PRODUCTS_FILE, products);
  res.json({ ok: true, product });
});
app.delete("/api/products/:id", requireManager, (req, res) => {
  const products = readProducts();
  const product = products.find(p => p.id === req.params.id);
  if (!product) return res.status(404).json({ error: "المنتج غير موجود." });
  writeJson(PRODUCTS_FILE, products.filter(p => p.id !== req.params.id));
  if (product.image && product.image.startsWith("/uploads/")) {
    const file = path.join(UPLOAD_DIR, path.basename(product.image));
    if (fs.existsSync(file)) fs.unlinkSync(file);
  }
  res.json({ ok: true });
});

// Orders are recorded as awaiting_payment. They are never marked paid by the public checkout.
app.post("/api/orders", (req, res) => {
  const customerName = String(req.body.customerName || "").trim();
  const contact = String(req.body.contact || "").trim();
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  if (customerName.length < 2 || customerName.length > 80 || contact.length < 3 || contact.length > 100 || !items.length || items.length > 30) {
    return res.status(400).json({ error: "أدخل اسمك ووسيلة التواصل واختر منتجات للسلة." });
  }
  const products = readProducts();
  const orderItems = [];
  for (const item of items) {
    const product = products.find(p => p.id === String(item.id));
    if (!product) return res.status(400).json({ error: "أحد المنتجات لم يعد متاحاً. حدّث الصفحة وحاول مجدداً." });
    orderItems.push({ productId: product.id, name: product.name, category: product.category, price: product.price, image: product.image });
  }
  const total = Number(orderItems.reduce((sum, item) => sum + item.price, 0).toFixed(2));
  const order = { id: crypto.randomUUID(), customerName, contact, items: orderItems, total, status: "بانتظار الدفع", paymentStatus: "غير مدفوع", paymentMethod: "تأكيد طريقة الدفع مع الإدارة", createdAt: new Date().toISOString() };
  const orders = readOrders(); orders.unshift(order); writeJson(ORDERS_FILE, orders);
  res.status(201).json({ ok: true, order: { id: order.id, total: order.total, status: order.status }, instructions: process.env.PAYMENT_INSTRUCTIONS || "تم استلام طلبك. ستتواصل معك الإدارة لتأكيد التوفر وإرسال طريقة الدفع." });
});
app.get("/api/orders", requireManager, (_, res) => res.json(readOrders()));
app.patch("/api/orders/:id", requireManager, (req, res) => {
  const allowed = ["بانتظار الدفع", "قيد المراجعة", "مدفوع", "مكتمل", "ملغي"];
  const orders = readOrders();
  const order = orders.find(o => o.id === req.params.id);
  if (!order) return res.status(404).json({ error: "الطلب غير موجود." });
  if (!allowed.includes(req.body.status)) return res.status(400).json({ error: "حالة الطلب غير صحيحة." });
  order.status = req.body.status;
  order.paymentStatus = req.body.status === "مدفوع" || req.body.status === "مكتمل" ? "تم التأكيد يدوياً من الإدارة" : req.body.status === "ملغي" ? "ملغي" : "غير مدفوع";
  order.updatedAt = new Date().toISOString();
  writeJson(ORDERS_FILE, orders);
  res.json({ ok: true, order });
});

app.get("*", (_, res) => res.sendFile(path.join(ROOT, "public", "index.html")));
app.use((err, req, res, next) => { console.error(err); res.status(400).json({ error: err.message || "حدث خطأ." }); });
app.listen(PORT, "0.0.0.0", () => console.log(`SUPER STORE ONLINE on port ${PORT}`));
