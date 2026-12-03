# SUPER STORE

## التشغيل المحلي
1. ثبّت Node.js 20 أو أحدث.
2. افتح الطرفية داخل مجلد المشروع ونفّذ `npm install`.
3. انسخ `.env.example` إلى `.env` واملأ بيانات تطبيق Discord.
4. في Discord Developer Portal > OAuth2 > Redirects أضف الرابط المطابق تماماً لقيمة `DISCORD_REDIRECT_URI`، افتراضياً:
   `http://localhost:3000/auth/discord/callback`
5. شغّل `npm start` وافتح `http://localhost:3000`.

## الصلاحيات
إدارة المنتجات والطلبات محصورة بحساب Discord الذي يحمل إحدى الرتب المحددة داخل `server.js` في `MANAGER_ROLE_IDS`.

## الطلبات والدفع
يستطيع الزوار إرسال طلبات من السلة. تحفظ الطلبات في `data/orders.json` بحالة «بانتظار الدفع». تستطيع الإدارة تحديث حالة الطلب يدوياً. هذا المشروع لا يتصل حالياً ببوابة دفع ولا يجمع بيانات بطاقات؛ لا تعتبر الطلب مدفوعاً حتى يتم التحقق من التحصيل خارج الموقع. يمكن تخصيص رسالة تعليمات الدفع عبر `PAYMENT_INSTRUCTIONS` في `.env`.

## النشر
استخدم HTTPS، واضبط `NODE_ENV=production` و`SESSION_SECRET` عشوائياً بطول 32 حرفاً على الأقل، وتأكد أن مجلدي `data` و`uploads` على تخزين دائم. يجب أن يطابق `DISCORD_REDIRECT_URI` عنوان الموقع العام حرفياً عند النشر، مع تحديث Redirects في Discord Developer Portal.
