let products = [], filter = "الكل", cart = [], canManage = false;
const $ = s => document.querySelector(s);
async function api(url, opts = {}) { const r = await fetch(url, opts); let d = {}; try { d = await r.json(); } catch {} if (!r.ok) throw new Error(d.error || "حدث خطأ"); return d; }
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
async function load() {
  try {
    products = await api("/api/products");
    const me = await api("/api/me"); canManage = me.canManage;
    window.canManage = canManage;
    if (canManage) { $("#admin").classList.remove("hidden"); }
    if (me.loggedIn) { $("#loginBtn").textContent = me.user.username; $("#loginBtn").onclick = logout; }
    render();
  } catch (e) { $("#productGrid").innerHTML = '<p class="muted">تعذر تحميل المنتجات حالياً.</p>'; }
}
function render() {
  const q = $("#search").value.trim().toLowerCase();
  const list = products.filter(p => (filter === "الكل" || p.category === filter) && p.name.toLowerCase().includes(q));
  $("#productGrid").innerHTML = list.length ? list.map(p => `<article class="product"><img src="${esc(p.image)}" alt="${esc(p.name)}"><div class="product-info"><span class="meta">${esc(p.category)} · SUPER STORE</span><h3>${esc(p.name)}</h3><div class="price">${Number(p.price).toFixed(2)} ر.س</div><div class="product-actions"><button class="view" onclick="details('${p.id}')">استعراض المنتج</button><button class="add" onclick="addCart('${p.id}')">أضف للسلة</button></div>${canManage ? `<button class="outline delete-product" onclick="removeProduct('${p.id}')">حذف المنتج</button>` : ""}</div></article>`).join("") : '<p class="muted">لا توجد منتجات في هذا القسم حالياً.</p>';
}
function details(id) { const p = products.find(x => x.id === id); if (!p) return; $("#modalBody").innerHTML = `<img src="${esc(p.image)}" class="detail-image"><p class="eyebrow">${esc(p.category)}</p><h2>${esc(p.name)}</h2><h3>${Number(p.price).toFixed(2)} ر.س</h3><p class="muted">أضف المنتج إلى السلة لإرسال طلبك إلى إدارة SUPER STORE.</p><button class="primary full" onclick="addCart('${p.id}');closeModal()">أضف للسلة</button>`; openModal(); }
function addCart(id) { const p = products.find(x => x.id === id); if (!p) return; cart.push(p); $("#cartCount").textContent = cart.length; }
function openModal() { $("#modal").classList.remove("hidden"); }
function closeModal() { $("#modal").classList.add("hidden"); }
function showCart() {
  const total = cart.reduce((s, p) => s + Number(p.price), 0);
  $("#modalBody").innerHTML = `<h2>سلة SUPER</h2>${cart.length ? cart.map((p, i) => `<div class="cart-row"><span>${esc(p.name)} — ${Number(p.price).toFixed(2)} ر.س</span><button class="remove-cart" onclick="removeCart(${i})">حذف</button></div>`).join("") : "<p class='muted'>السلة فارغة.</p>"}<hr><h3>الإجمالي: ${total.toFixed(2)} ر.س</h3>${cart.length ? `<form id="checkoutForm" class="checkout-form"><label>اسمك<input name="customerName" minlength="2" maxlength="80" required placeholder="الاسم"></label><label>رقم التواصل أو Discord<input name="contact" minlength="3" maxlength="100" required placeholder="وسيلة التواصل"></label><p class="muted">طريقة الدفع: ستتواصل معك الإدارة لتأكيد الطلب وإرسال التفاصيل. لا تدخل بيانات بطاقتك هنا.</p><button class="primary full" type="submit">إرسال الطلب</button><p id="checkoutMessage" class="muted"></p></form>` : ""}`;
  if (cart.length) $("#checkoutForm").onsubmit = submitOrder;
  openModal();
}
function removeCart(i) { cart.splice(i, 1); $("#cartCount").textContent = cart.length; showCart(); }
async function submitOrder(e) {
  e.preventDefault(); const msg = $("#checkoutMessage"); msg.textContent = "جارٍ إرسال الطلب...";
  const fd = new FormData(e.target);
  try {
    const result = await api("/api/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ customerName: fd.get("customerName"), contact: fd.get("contact"), items: cart.map(p => ({ id: p.id })) }) });
    cart = []; $("#cartCount").textContent = "0";
    $("#modalBody").innerHTML = `<h2>تم استلام طلبك</h2><p>رقم الطلب: <b>${esc(result.order.id)}</b></p><h3>الإجمالي: ${Number(result.order.total).toFixed(2)} ر.س</h3><p class="muted">الحالة: بانتظار الدفع — ${esc(result.instructions)}</p><button class="primary full" onclick="closeModal()">إغلاق</button>`;
  } catch (err) { msg.textContent = err.message; }
}
async function logout() { await api("/auth/logout", { method: "POST" }); location.reload(); }
async function removeProduct(id) { if (!confirm("تأكيد حذف المنتج؟")) return; try { await api("/api/products/" + id, { method: "DELETE" }); await load(); } catch (e) { alert(e.message); } }
async function loadOrders() {
  if (!canManage) return;
  const list = $("#ordersList"); list.innerHTML = '<p class="muted">جارٍ تحميل الطلبات...</p>';
  try {
    const orders = await api("/api/orders"); $("#ordersCount").textContent = orders.length;
    list.innerHTML = orders.length ? orders.map(o => `<article class="order-card"><div class="order-top"><b>طلب #${esc(o.id.slice(0, 8))}</b><span>${new Date(o.createdAt).toLocaleString("ar-SA")}</span></div><p><b>العميل:</b> ${esc(o.customerName)} · <b>التواصل:</b> ${esc(o.contact)}</p><p>${o.items.map(i => `${esc(i.name)} (${esc(i.category)})`).join("، ")}</p><p><b>الإجمالي:</b> ${Number(o.total).toFixed(2)} ر.س · <b>الدفع:</b> ${esc(o.paymentStatus)}</p><div class="order-actions"><select id="status-${o.id}"><option ${o.status === "بانتظار الدفع" ? "selected" : ""}>بانتظار الدفع</option><option ${o.status === "قيد المراجعة" ? "selected" : ""}>قيد المراجعة</option><option ${o.status === "مدفوع" ? "selected" : ""}>مدفوع</option><option ${o.status === "مكتمل" ? "selected" : ""}>مكتمل</option><option ${o.status === "ملغي" ? "selected" : ""}>ملغي</option></select><button class="primary" onclick="updateOrder('${o.id}')">حفظ الحالة</button></div></article>`).join("") : '<p class="muted">لا توجد طلبات حتى الآن.</p>';
  } catch (e) { list.innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
}
async function updateOrder(id) { const status = $("#status-" + id).value; try { await api("/api/orders/" + id, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) }); await loadOrders(); } catch (e) { alert(e.message); } }
$("#loginBtn").onclick = () => location.href = "/auth/discord";
$("#cartBtn").onclick = showCart; $("#closeModal").onclick = closeModal; $("#modal").onclick = e => { if (e.target === $("#modal")) closeModal(); };
$("#search").addEventListener("input", render);
document.querySelectorAll(".filter").forEach(b => b.onclick = () => { filter = b.dataset.filter; document.querySelectorAll(".filter").forEach(x => x.classList.toggle("active", x === b)); render(); });
document.querySelectorAll("[data-nav-filter]").forEach(a => a.onclick = () => { filter = a.dataset.navFilter; document.querySelectorAll(".filter").forEach(x => x.classList.toggle("active", x.dataset.filter === filter)); render(); });
$("#productForm").onsubmit = async e => { e.preventDefault(); const msg = $("#formMessage"); msg.textContent = "جارٍ الحفظ..."; try { await api("/api/products", { method: "POST", body: new FormData(e.target) }); e.target.reset(); msg.textContent = "تم حفظ المنتج."; await load(); } catch (err) { msg.textContent = err.message; } };
document.querySelectorAll(".admin-tab").forEach(b => b.onclick = () => { document.querySelectorAll(".admin-tab").forEach(x => x.classList.toggle("active", x === b)); const orders = b.dataset.adminTab === "orders"; $("#productsAdmin").classList.toggle("hidden", orders); $("#ordersAdmin").classList.toggle("hidden", !orders); if (orders) loadOrders(); });
$("#refreshOrders").onclick = loadOrders;
(async () => { await load(); if (canManage) loadOrders(); })();
