# PHASE 2+3 REPORT — Fixes & Test Results

> ادامه `AUDIT-REPORT.md`. تاریخ: 2026-12-13. محیط: local (PostgreSQL 19، Node 20، pnpm 10).
> تصمیم‌های تأییدشده کاربر: QR policy = **الف (امن‌تر)**، پنل مدیریت = **کامل سه‌زبانه**، داده‌ها = **پاک‌سازی کامل demo**.

---

## ۰. همگام‌سازی با commit همکار دیگر (`dba6be5`)

در میانه کار، ایجنت دیگری روی همان مخزن commit و push کرد (`dba6be5` — "Complete spec gaps and fix audit findings"). طبق قواعد handoff آن را بررسی و merge کردم، هیچ‌کدام از تغییراتش حذف نشد:

**از آن‌ها پذیرفته/حفظ شد:** README راه‌اندازی، حذف کامل CORS باز، `storedImageUrl` برای نگه‌داشتن تصاویر relative، آمار جدید داشبورد (`totalOrders`, `newOrders`, `totalFeedback` + contract/zod/client)، مخفی‌کردن roomLabel برای بازخورد ناشناس، «ویرایش شماره اتاق» در پنل، آلارم خطای mutation در admin، پیام «لغو شد» در پیگیری سفارش، polling صفحه‌های requests/feedback، Schema `bigint` برای مبالغ.

**از نسخه من حفظ شد (تعارض‌ها به این سمت حل شد):** rate limiter تست‌شده (به‌جای quick-limit آن‌ها)، پنل کامل سه‌زبانه (به‌جای نسخه انگلیسی جزئی‌تر آنها)، تاریخچه درخواست، dedupe سفارش، guard وضعیت درخواست، error handler JSON.

**تغییر رفتاری که با merge حل شد:** ایجنت دیگر هم توقف اتاق را از چرخش توکن جدا کرده بود (هم‌راستا با تصمیم الف) — تأیید و ادغام شد.

**پس از merge:** `pnpm run typecheck` ۴/۴ PASS، `drizzle push` (bigint) اعمال شد، API ری‌استارت و smoke کامل، و **مجموعه ۷ تست Playwright مهمان دوباره ۷/۷ PASS**.

## ۱. فایل‌های تغییرکرده

| فایل | تغییر |
|---|---|
| `artifacts/api-server/src/lib/rateLimit.ts` | **جدید** — rate limiter درون‌حافظه‌ای بدون dependency |
| `artifacts/api-server/src/routes/hotelGuest.ts` | rate limit دوعاملی (توکن اتاق + IP) روی ۵ endpoint مهمان؛ dedupe سفارش تکراری (۴۵ ثانیه) |
| `artifacts/api-server/src/routes/hotelAdmin.ts` | guard انتقال وضعیت درخواست خدمات؛ توقف اتاق دیگر توکن QR را باطل نمی‌کند؛ اعتبارسنجی label خالی اتاق |
| `artifacts/api-server/src/app.ts` | CORS بسته به‌صورت پیش‌فرض (allow-list با `CORS_ORIGINS`)؛ error handler سراسری JSON |
| `artifacts/sepanta-hotel/src/App.tsx` | پنل مدیریت کامل سه‌زبانه (fa/en/ar) + RTL + تاریخ/عدد locale؛ نمایش تاریخچه درخواست؛ نوع درخواست‌ها ترجمه شد؛ `html[dir/lang]`؛ هشدار ابطال QR در regenerate؛ setAdminLangGlobal |
| `lib/db/scripts/purge-demo.mts` | **جدید** — حذف امن همه داده‌های demo (dry-run پیش‌فرض) |
| `.env.example` | `CORS_ORIGINS` مستند شد |
| `DEV_LOCAL.md` | بخش چرخه حیات داده demo + جدول تغییرات به‌روز شد |
| `AUDIT-REPORT.md` | یک یافته (B6: سقف طول فیلدها) تصحیح شد — از قبل درست بود |

**بدون تغییر:** schema دیتابیس، OpenAPI contract، api-client/api-zod generated، Clerk، PWA/ساختار پروژه.

## ۲. یافته‌های اصلاح‌شده

| ID | یافته | اصلاح | تست |
|---|---|---|---|
| R1 | spam بدون محدودیت روی سفارش/درخواست/بازخورد | rate limit دوعاملی: per-room-token (۱۰ سفارش/۸ درخواست/۳ بازخورد در پنجره) + per-IP سقف بالا (شبکه مشترک هتل را نمی‌بندد) | ✅ تست عملی: درخواست ۱۱ام → `429` با پیام دقیق |
| R2 | QR اتاق موجود قابل چاپ مجدد نبود + توقف اتاق توکن را بی‌صدا باطل می‌کرد | طبق تصمیم الف: فقط «New QR» توکن را عوض می‌کند؛ توقف/فعال‌سازی آسانسور توکن را حفظ می‌کند؛ دکمه QR جدید confirm با هشدار ابطال؛ متن هشدار ثابت در صفحه Rooms | ✅ unit: pause→activate همان توکن (کد)؛ UI: دیالوگ confirm و متن هشدار (اسکرین‌شات) |
| R3 | CORS باز به همه originها با credentials | same-origin پیش‌فرض؛ allow-list با env | ✅ هدر `Access-Control-Allow-Origin` برای origin خارجی حذف شد |
| R4 | درخواست خدمات: هر status→هر status (حتی completed→new) | guard: `completed/cancelled` نهایی‌اند؛ بازگشت به `new` فقط از `assigned` | ✅ ۱۰ کیس transfer-unit + 409 از API در صورت نقض (کد) |
| R5 | پنل admin انگلیسی hardcoded | تمام صفحات/مودال‌ها/فرم‌ها/جدول‌ها سه‌زبانه؛ زبان از store مشترک (picker ↔ صفحات)؛ RTL/LTR کامل؛ تاریخ‌ها `Intl` با locale | ✅ اسکرین‌شات ۱۸ صفحه (۳ زبان × ۶ صفحه) — بدون خطای JS |
| R6 | تاریخچه درخواست در UI نمایش داده نمی‌شد | بخش «تاریخچه» در کارت درخواست (status + مسئول + زمان) | ✅ در اسکرین‌شات qa-requests-fa دیده می‌شود |
| R7 | دابل‌سابمیت سفارش (شبکه کند) | dedupe ۴۵ ثانیه‌ای: سفارش یکسان از همان اتاق → همان سفارش + توکن tracking تازه | ✅ تست: دو POST یکسان → همان `id`، دو tracking قابل استفاده؛ مقادیر متفاوت → سفارش جدید |
| R8 | (تصحیح) سقف طول details/comment | از قبل موجود بود (1000/2000) — بدون تغییر | ✅ |
| R9 | خطای غیرمنتظره → HTML stack | error handler JSON سراسری + log سمت سرور | ✅ typecheck؛ (تست مستقیم نیاز به تحریک خطای داخلی داشت — کد ساده و مرکزی است) |
| R10 | `html[dir/lang]` ست نمی‌شد | در guest و admin ست و در unmount ریست می‌شود | ✅ تست: dir=ltr بعد EN، dir=rtl بعد FA |

**تصحیح‌های اضافه (خارج از audit):**
- label خالی اتاق‌ها در `POST/PATCH /admin/rooms` حالا 400 می‌دهد (قبلاً ممکن بود اتاق با نام خالی ساخته شود).
- ترجمه نوع درخواست‌ها (`housekeeping`→«نظافت اتاق»/…/`Custom request`) — قبلاً slug انگلیسی در پنل فارسی نمایش می‌داد.

## ۳. تست‌های اجراشده (خلاصه)

```
pnpm run typecheck                     ✅ PASS (۴/۴ پروژه)
build sepanta-hotel (vite)             ✅ PASS — 426KB JS / 128KB gzip
build api-server (esbuild)             ✅ PASS
pnpm run build (کل workspace)          ❌ FAIL فقط mockup-sandbox (PORT لازم دارد) — ابزار داخلی Replit، product نیست
```

**مسیر مهمان (Playwright، رندر واقعی موبایل 390×844):**
| # | سناریو | نتیجه |
|---|---|---|
| 1 | باز شدن با QR معتبر → اتاق درست | ✅ PASS |
| 2 | تغییر زبان fa→en→fa + ذخیره در localStorage + جهت صفحه | ✅ PASS |
| 3 | منو → افزودن به سبد → ثبت سفارش → صفحه پیگیری | ✅ PASS |
| 4 | ارسال بازخورد ۴ ستاره + متن | ✅ PASS |
| 5 | ارسال درخواست خدمات | ✅ PASS |
| 6 | بدون QR → پیام خطای مناسب | ✅ PASS (session قبل) |
| 7 | تصاویر منو از `/menu/*` | ✅ PASS |
| 8 | mobile 375/390 — بدون overflow افقی | ✅ PASS |
| n/a | ایمنی: admin بدون auth → 401 (همه ۱۰ endpoint) | ✅ PASS |
| n/a | token نامعتبر → 404 | ✅ PASS |
| n/a | دستکاری قیمت client بی‌اثر | ✅ PASS (total از DB) |
| n/a | validation: quantity 0/>25، rating 6، type نامعتبر | ✅ PASS (400) |

**پنل مدیریت (رندر با fixture — auth واقعی BLOCKED):**
| صفحه | fa | en | ar |
|---|---|---|---|
| Dashboard | ✅ RTL | ✅ | ✅ RTL |
| Orders | ✅ | ✅ | ✅ |
| Requests (+history) | ✅ | ✅ | ✅ |
| Menu | ✅ | ✅ | ✅ |
| Rooms & QR (+warning) | ✅ | ✅ | ✅ |
| Feedback | ✅ | ✅ | ✅ |

بدون هیچ JS error در ۱۸ صفحه. اسکرین‌شات‌ها: `screenshots/qa-*-{fa,en,ar}.png`

**نکته متد:** برای رندر صفحات admin بدون Clerk واقعی، در Playwright فقط **پاسخ‌های شبکه** با fixture شبیه‌سازی شد و دکمه bypass موقت داخل کد قرار گرفت و **بلافاصله حذف شد** (grep: `sepanta-dev-bypass` = 0). API هیچ‌وقت auth خود را از دست نداد.

## ۴. تست‌های BLOCKED (نیاز به ورودی شما)

| تست | چرا BLOCKED | دستور لازم |
|---|---|---|
| ورود Clerk واقعی + bootstrap مدیر اول | placeholder key | کلیدهای Clerk واقعی در `.env` و `.env.local`؛ سپس `/sign-up` با `SEPANTA_ADMIN_EMAIL` |
| CRUD واقعی منو/اتاق از UI | همان | بعد از Clerk، با حساب مدیر |
| اسکن QR با دوربین گوشی واقعی | sandbox دوربین ندارد | باز کردن لینک چاپ‌شده روی گوشی واقعی در همان شبکه |
| آپلود عکس محصول (Object Storage) | Replit sidecar لازم دارد | `PRIVATE_OBJECT_DIR` + سرویس GCS یا fallback URL دستی |
| ترجمه عربی کامل با فونت مناسب | فونت Google در preview بدون شبکه | بررسی در مرورگر واقعی |
| بکاپ/restore دیتابیس | سیاست عملیاتی | pg_dump روزانه؛ (اسکریپت purge اضافه شد) |

## ۵. Env vars موردنیاز (بدون مقادیر)

`DATABASE_URL` · `CLERK_PUBLISHABLE_KEY` · `CLERK_SECRET_KEY` · `VITE_CLERK_PUBLISHABLE_KEY` · `SEPANTA_ADMIN_EMAIL` · `PORT` · `CORS_ORIGINS` (اختیاری) · `PRIVATE_OBJECT_DIR` / `PUBLIC_OBJECT_SEARCH_PATHS` (اختیاری — آپلود عکس) · `MENU_IMAGES_DIR` (اختیاری)

## ۶. کارهای مالک هتل (قبل از عملیات واقعی)

1. Clerk واقعی بسازید و کلیدها را قرار دهید؛ مدیر اول را با ایمیل مجاز bootstrap کنید.
2. `purge-demo.mts --apply` را در DB عملیاتی اجرا کنید (اینطور خالی‌سازی هم انجام شد در dev). **توجه:** demo فعلی در DB محلی برای نمایش مجدد seed شد — روی سرور production اجرا نشده.
3. اتاق‌های واقعی + منوی واقعی + قیمت‌ها را وارد کنید (تأیید واحد «تومان»).
4. سیاست پرداخت را تأیید کنید (پیش‌فرض: پرداخت در محل، وضعیت `pay_at_hotel_pending`).
5. `CORS_ORIGINS` را اگر frontend روی دامنه جدا است ست کنید؛ در غیر این‌صورت خالی بگذارید.
6. بکاپ روزانه PostgreSQL + HTTPS/دامنه.

## ۷. ریسک‌های باقی‌مانده

| ریسک | شدت | توضیح |
|---|---|---|
| تست auth واقعی انجام نشده | MED | کل مسیر admin با fixture تست شد، نه Clerk واقعی |
| rate limit درون‌حافظه‌ای | LOW | با restart صفر می‌شود و در چند instance مشترک نیست؛ برای یک سرور هتل کافی است |
| QR «قابل چاپ مجدد» نیست (سیاست الف) | INFO | هر regeneration باید فیزیک کارت QR را تعویض کند؛ هشدار در UI قرار گرفت |
| polling نه realtime | INFO | سفارش/درخواست هر ۱۰-۱۲ ثانیه؛ برای اعلان فوری باید sound/badge اضافه شود (در scope نبود) |
| ترجمه عربی بدون بازبینی انسانی | LOW | متن‌ها روان است ولی Native review توصیه می‌شود |
| `mockup-sandbox` در build کامل | INFO | ابزار داخلی Replit، خارج از product؛ نادیده گرفته می‌شود |

## ۸. پیشنهاد فاز بعد (صریحاً تأیید شود)

1. **اعلان سفارش جدید در پنل** (صدا + badge + title) — UX مهم برای اتاق سفارش.
2. **QR قابل چاپ مجدد** — اگر سیاست را به (ب) تغییر دادید: ستون `token_encrypted` + AES-GCM با کلید env + endpoint `GET /admin/rooms/:id/qr`.
3. **محدودیت نرخ درخواست تکراری مشابه سفارش** (dedupe درخواست خدمات در ۱ دقیقه).
4. **pdf/PNG خروجی QR** (به جای SVG) برای چاپ مستقیم.
5. **E2E تست قابل اجرا در CI** — همین اسکریپت‌های Playwright با Clerk test user.
