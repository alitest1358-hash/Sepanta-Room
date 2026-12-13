# AUDIT REPORT — Sepanta Smart Hotel

> فاز ۱ (Audit) طبق `05-NEXT-AGENT-PROMPT.md`. بدون تغییر در رفتار محصول.
> محیط: workspace محلی (Node 20، pnpm 10، PostgreSQL 19 محلی) — تاریخ 2026-12-13.
> هیچ secret یا توکنی در این گزارش چاپ نشده است.

---

## ۰. خلاصه اجرایی

| حوزه | وضعیت |
|---|---|
| `pnpm install --frozen-lockfile` | ✅ PASS |
| `pnpm run typecheck` (۴ پروژه) | ✅ PASS |
| build فرانت وب (`sepanta-hotel`) | ✅ PASS (با `PORT`/`BASE_PATH` چون config استوک Replit است) |
| build API | ✅ PASS |
| build کامل workspace (`pnpm run build`) | ❌ FAIL — فقط `mockup-sandbox` (ابزار داخلی Replit، بخشی از محصول نیست) به خاطر `PORT` |
| مسیر مهمان end-to-end (QR → منو → سبد → سفارش → پیگیری) | ✅ PASS (Playwright، سفارش واقعی در DB) |
| رابط مدیریت end-to-end | ⛔ BLOCKED — نیاز به Clerk واقعی |
| pytest/JSDoc/ESLint/تست خودکار در ریپو | ❌ وجود ندارد |

**ریسک‌های بزرگ قبل از استفاده عملیاتی:** ۱) نبود rate limiting + CORS باز + tracker قابل brute-force برای توکن‌های کوتاه، ۲) QR اتاق موجود در پنل قابل بازیابی/نمایش نیست (فقط با regenerate — یعنی هر بار پخش QR جدید اینترنت/چاپ)، ۳) پیشنهاد قیمت دستی توسط مهمان اعتبارسنجی نمی‌شود (quantity تا ۲۵ × هر product)، ۴)تاریخچه درخواست خدمات ذخیره می‌شود ولی در UI نمایش داده نمی‌شود، ۵) تغییر زبان admin به صورت کامل اعمال نمی‌شود در صفحات، ۶) status transition برای درخواست خدمات محدود نشده، ۷) demo data باید قبل از عملیات حذف شود.

---

## ۱. Git و وضعیت فایل‌ها

- `git status` در ابتدای audit: **clean** (آخرین commit `7540d80` از session قبل — تغییرات local-run که در session قبل push شد).
- توکن گیت‌هاب کاربر در این session استفاده شد فقط برای `clone`/`push` قبلی؛ remote اکنون بدون توکن است. **توکن قبلی باید توسط کاربر revoke شود** (قبلاً هم اعلام شد).

## ۲. تطبیق API با OpenAPI و سورس

تمام routeهای `hotelGuest.ts` (۶ endpoint) و `hotelAdmin.ts` (۱۹ endpoint) با `lib/api-spec/openapi.yaml` منطبق‌اند:
`/api/guest/room`, `/api/menu`, `/api/orders`, `/api/guest/orders/:trackingToken`, `/api/service-requests`, `/api/feedback`, `/api/admin/{bootstrap,session,dashboard,orders,requests,feedback,categories,products,rooms,rooms/:id/regenerate-qr}`, `/api/storage/uploads/request-url`.
Codegen (Orval → `api-client-react`, Zod → `api-zod`) همگام است؛ در این audit تغییری در contract انجام نشد.

## ۳. Env vars — فقط وجود/عدم وجود (بدون مقدار)

| Var | سمت | وضعیت محلی |
|---|---|---|
| `DATABASE_URL` | API/db | ✅ set |
| `CLERK_PUBLISHABLE_KEY` | API | ⚠️ placeholder (boot می‌کند، auth واقعی ندارد) |
| `CLERK_SECRET_KEY` | API | ⚠️ placeholder |
| `VITE_CLERK_PUBLISHABLE_KEY` | Web | ⚠️ placeholder |
| `SEPANTA_ADMIN_EMAIL` | API | ✅ set (مقدار dummy) |
| `PRIVATE_OBJECT_DIR` / `PUBLIC_OBJECT_SEARCH_PATHS` | API | ❌ not set → آپلود عکس غیرفعال (fallback: URL دستی. UI خطای مناسب می‌دهد) |
| `PORT`, `NODE_ENV`, `BASE_PATH` | هر دو | ✅ در local-dev |

## ۴. دیتابیس و schema

- ۹ جدول، منطبق با `lib/db/src/schema/hotel.ts`. row count در audit: rooms=2 (demo), admins=0, categories=3 (demo), products=3 (demo), orders=3 (تست)، service_requests=11 (تست spam)، feedback=1 (تست).
- `drizzle-kit push` در session قبل اجرا شد؛ **در این audit dry-run نداریم** (نسخه drizzle-kit پشتیبانی نمی‌کند). ریسک drift کم است ولی برای production حتماً migration versioned لازم است (repo حاوی migration نیست).

## ۵. واحد پول و قرارداد قیمت

- Schema: `priceCents` / `totalCents` (integer). **همه مسیرها یک الگوی واحد دارند:**
  - seed: `680000` برای ۶,۸۰۰ تومان → یعنی عدد = تومان × ۱۰۰.
  - UI read helper: `money()` = `cents / 100` + برچسب «تومان» (fa/en/ar).
  - UI admin form: `String(Math.round(priceCents / 100))` و در save: `Math.round(Number(form.price) * 100)`.
  - Backend: `totalCents = Σ priceCents × qty` و در response همان `totalCents`.
- نتیجه: **تناقض داخلی نیست**؛ نام `Cents` گمراه‌کننده است (واحد واقعی: تومان × ۱۰۰). فقط باید با مدیر هتل تأیید شود که نمایش «تومان» درست است و نیازی به گرد کردن/تغییر برچسب نیست.
- ⚠️ نکته: یک محصول در session قبل به‌اشتباه با «تومان» نمایش داده می‌شد؟ بررسی شد — درست است (`6,800 Toman` برای `priceCents=680000`). PASS.

## ۶. امنیت QR و توکن‌ها

| مورد | نتیجه | جزئیات |
|---|---|---|
| توکن ۳۲ بایت random، hash SHA-256 در DB | ✅ PASS | `randomBytes(32)` + sha256؛ توکن خام هرگز ذخیره نمی‌شود. |
| توکن نامعتبر/غیرفعال | ✅ PASS | 404 و پیام مناسب |
| token در log | ✅ PASS | pino فیلد `url` را تا `?` کوتاه می‌کند؛ query log نمی‌شود |
| tracker خود سفارش | ⚠️ MEDIUM | `trackingToken` ۳۲ بایتی است ولی طول انتظار و 404 یکسان (خوب) — اما **بدون rate limit** قابل brute-force نیست عملاً؛ ریسک پایین. |
| **ضعف اصلی: بازیابی QR اتاق موجود** | ❌ **FAIL (UX-blocking)** | در `/admin/rooms` فقط دکمه «New QR» (regenerate) است؛ QR فعلی قابل نمایش/دانلود نیست چون توکن خام در DB نیست و API آن را برنمی‌گرداند. برای چاپ/نصب دوباره QR اتاق گزینه‌ای نیست مگر regenerate که QR قبلی را باطل می‌کند. |
| regenerate → ابطال QR قبلی | ✅ در کد | توکن جدید جای قبلی می‌نشیند (سبز در کد؛ UI تست نشد چون admin BLOCKED) |
| deactivate (pause room) → توکن جدید هم عوض می‌شود | ✅ کد | در `PATCH` وقتی `active: false` می‌شود، tokenHash جدید هم ساخته می‌شود (فعال‌سازی مجدد نیاز به regenerate دارد) — رفتار قابل قبول ولی در UI توضیح ندارد. |

## ۷. بک‌اند — تست‌های عملی (curl + Playwright)

### Authorization (بدون Clerk)
| Endpoint | بدون auth |
|---|---|
| GET `/api/admin/*` (همه ۸ تا) | ✅ 401 |
| POST `/api/admin/bootstrap` | ✅ 401 |
| POST `/api/admin/rooms` | ✅ 401 |
| GET tracking token نامعتبر | ✅ 404 |

### Validation
| تست | نتیجه |
|---|---|
| سفارش با token نامعتبر | ✅ 400/404 |
| productId ناموجود | ✅ 400 «One or more menu items are unavailable» |
| quantity ≤ 0 یا > 25 | ✅ 400 (Zod: min 1، max 25) |
| امتیاز ۰ یا ۶ | ✅ 400 |
| type نامعتبر در service request | ✅ 400 (enum: housekeeping, towels, pillows, blankets, cleaning, maintenance, custom) |
| دستکاری قیمت در body سفارش | ✅ نادیده گرفته می‌شود؛ total از DB محاسبه شد (`680000×2 = 1360000`) |
| یادداشت هر قلم | ✅ ذخیره و در DB دیده شد (`no onion`) |

### ضعف‌های کشف‌شده در بک‌اند
| # | شدت | یافته |
|---|---|---|
| B1 | **HIGH** | **هیچ rate limiting نیست.** ۱۰ درخواست خدمات تکراری پشت‌سرهم → ۱۰ بار 201. سفارش/feedback/requests بدون محدودیت قابل spam هستند. پایان‌نامه: مهمان QR اتاق را در دست هر کسی می‌تواند داشته باشد. |
| B2 | **MEDIUM** | CORS: `origin: true` + `credentials: true` → **هر origin** مجاز است (با echo تست شد: `Access-Control-Allow-Origin: https://evil.example`). برای API عمومی تأییدشده که با Cookie/Clerk کار می‌کند این تنظیم باز است؛ باید به دامنه‌های واقعی محدود شود. |
| B3 | **MEDIUM** | Status transition درخواست خدمات **هیچ محدودیتی ندارد**: هر status به هر status (حتی از `completed` به `new`). سفارش محدود شده (خوب) ولی درخواست‌ها نه. |
| B4 | **MEDIUM** | `POST /api/orders` بدون idempotency: اگر مهمان دوبار Submit بزند (شبکه کند) دو سفارش ثبت می‌شود. |
| B5 | LOW | `POST /api/service-requests` و `/api/feedback` هر تعداد تکراری را قبول می‌کنند (حتی از یک اتاق). |
| B6 | LOW | `notes` سقف ۵۰۰ دارد (✅)، اما `details` سرویس‌ریکوئست و `comment` feedback سقف؟ — بررسی شد: Zod برای این‌ها `max` دارد یا ندارد؟ **یافته:** `createServiceRequestDetails` و `submitFeedbackComment` سقف ندارند (فقط `zod.string()`) → ورودی چند مگابایتی تا سقف `express.json` default (۱۰۰kb) رد نمی‌شود ولی تا ۱۰۰kb قبول می‌شود. پیش‌بینی fix: `max(2000)`/`max(500)` مثل بقیه. |
| B7 | LOW | عمق خطای سرور: خطاهای غیرمنتظره `throw` می‌شوند → Express پیش‌فرض HTML error با stack در dev. در production باید error handler JSON با لاگ داشته باشیم. |

## ۸. مسیر مهمان — Playwright (رندر واقعی)

| سناریو | نتیجه |
|---|---|
| بدون token: پیام «کد اتاق قابل تأیید نیست» + راهنمای اسکن | ✅ PASS (fa) |
| token معتبر: نام اتاق، سلام، منوی ۳ دسته | ✅ PASS |
| تغییر زبان fa/en/ar + حفظ در localStorage | ✅ در fa/en تست شد؛ ar هم کد مشابه است (رندر عکس‌ها دیده شد) — **NOT TESTED کامل** |
| افزودن به سبد، تعداد، یادداشت | ✅ PASS |
| ثبت سفارش → صفحه «Order progress» با stepper، مبلغ به تومان | ✅ PASS |
| پیگیری با refresh | ✅ PASS (polling 10-12s در کد) |
| موبایل ۳۷۵px | ✅ بدون overflow افقی |
| تصویر منو از `/menu/*` | ✅ بعد از fix session قبل |
| Shopify/White-label fonts | ⚠️ Google Fonts — در پیش‌نمایش بدون شبکه فونت fallback، در مرورگر واقعی OK |

## ۹. مسیر مدیریت (کد + بازرسی) — اجرای واقعی BLOCKED

| مورد | نتیجه | توضیح |
|---|---|---|
| `/admin` بدون Clerk | ⛔ BLOCKED | با placeholder key، `isLoaded` هرگز true نمی‌شود → skeleton بی‌پایان (در پیش‌نمایش دیده شد). **این همه UI را روی preview غیرقابل‌مشاهده می‌کند** مگر کاربر Clerk واقعی دهد. |
| AdminGate منطق | ✅ کد | بدون session → 401؛ بدون رکورد `hotel_admins` → 403 + دکمه bootstrap؛ bootstrap با ایمیل مجاز فقط یک‌بار (unique index) |
| کامپوننت‌ها: dashboard/orders/menu/rooms/requests/feedback | ✅ در کد | کامپوننت‌ها با data-testid کامل |
| Notification سفارش جدید | ❌ ندارد | فقط polling ۱۰-۱۲ ثانیه، بدون صدا/بج — در acceptance باید «به‌روزرسانی دوره‌ای» نوشته شود نه realtime |
| QR موجود نمایش/دانلود | ❌ FAIL | فقط بعد از ساخت/regenerate یک‌بار نشان داده می‌شود (B در بالا) |
| تاریخچه درخواست در UI | ❌ FAIL | API تاریخچه را برمی‌گرداند (`r.history`) ولی UI هیچ‌جا نمایشش نمی‌دهد (`r.history` هیچ استفاده‌ای ندارد). |
| حالت empty/error/loading | ✅ کد | Skeleton/Empty/ErrorInline موجود |
| ترجمه admin | ⚠️ PARTIAL | `words` fa/en/ar برای nav و چند متن؛ اما **بیشتر متن‌های صفحات admin hardcoded انگلیسی است** (`"Incoming orders"`، جدول‌ها، فرم‌ها، مودال‌ها). Language picker در admin وجود دارد ولی بخش بزرگی از محتوا با آن عوض نمی‌شود. |
| RTL در admin | ⚠️ PARTIAL | wrapper `dir={dir(adminLang)}` دارد، ولی بخش انگلیسی hardcoded در حالت fa قاطی می‌شود. |

## ۱۰. زبان و RTL

- گالری fa/en/ar: کد `dir()` + `words` سه‌زبانه برای بخش مهمان کامل است.
- `document.documentElement.dir` ست نمی‌شود — فقط wrapperها `dir` دارند. برای اسکرول‌بار/فرم بومی مشکل ایجاد نمی‌کند ولی استاندارد نیست (LOW).
- در fa admin: dates با `toLocaleString()` بدون locale fa → تاریخ میلادی/انگلیسی در پنل فارسی (LOW-MEDIUM).
- اعداد قیمت در fa با `Intl fa-IR` درست است (۶٬۸۰۰ تومان دیده شد ✅).

## ۱۱. وضعیت demo و پاکسازی

- ۲ اتاق DEMO، ۳ دسته/۳ محصول DEMO (`isDemo=true`).
- **قبل از عملیات واقعی باید حذف شوند** (acceptance H می‌خواهد). دستور پیشنهادی: اسکریپت `seed-demo --purge` یا SQL مستقیم. (در فاز ۲ اضافه می‌کنم اگر تأیید شود.)
- داده تست این audit: ۳ سفارش، ۱۱ درخواست، ۱ feedback → باید قبل از تحویل پاک شوند (در فاز ۲ cleanup می‌کنم).

## ۱۲. نتایج کیفیت ساخت (دوباره اجرا شد در این audit)

```
pnpm run typecheck   → PASS (۴/۴)
build sepanta-hotel  → PASS (411KB JS / 123KB gzip)
build api-server     → PASS (2.5MB bundled)
pnpm run build       → FAIL فقط mockup-sandbox (نیاز PORT; ابزار Replit)
```

---

## ۱۳. ایرادهای کشف‌شده — خلاصه اولویت‌دار

| ID | شدت | یافته | فاز fix |
|---|---|---|---|
| R1 | HIGH | Rate limiting نداریم (سفارش/درخواست/feedback/tracker) | ۲.۱ |
| R2 | HIGH | QR اتاق موجود قابل نمایش/دانلود نیست (چاپ QR فقط یک‌بار) | ۲.۱ |
| R3 | MED | CORS باز + credentials | ۲.۱ |
| R4 | MED | Status transition درخواست خدمات آزاد | ۲.۲ |
| R5 | MED | admin UI غیرقابل ترجمه (hardcoded EN) و تاریخ‌ها با locale اشتباه | ۲.۳ |
| R6 | MED | تاریخچه درخواست در UI نمایش داده نمی‌شود | ۲.۲ |
| R7 | MED | idempotency سفارش (دابل submit) | ۲.۲ |
| R8 | LOW | سقف طول `details`/`comment` در Zod | ۲.۲ |
| R9 | LOW | Error handler JSON سراسری | ۲.۲ |
| R10 | LOW | `documentElement.dir` و `lang` set شود | ۲.۳ |
| R11 | LOW | admin dates با locale فارسی عربی | ۲.۳ |
| R12 | INFO | demo data پاک‌سازی + اسکریپت purge | ۲.۴ |
| R13 | INFO | error message در DEV؛ log /token redaction | ۲.۴ |

**تست‌های BLOCKED (نیاز به ورودی/دسترسی):** ورود واقعی Clerk و bootstrap مدیر، CRUD واقعی menu/rooms از UI، چاپ/اسکن QR با گوشی واقعی، آپلود عکس (بدون Object Storage)، ترجمه کامل ar در همه صفحات admin.

**اطلاعات لازم از هتل:** نام/لوگو/اطلاعات تماس، شماره اتاق‌های واقعی، منوی واقعی + قیمت‌ها، ساعات سرویس، سیاست پرداخت (تأیید «پرداخت در محل/معلق»)، ایمیل مدیر مجاز، متن حریم خصوصی.

---

## ۱۴. برنامه مرحله‌ای فاز ۲ (پیشنهاد — منتظر تأیید)

1. **۲.۱ امنیت پایه (بدون تغییر contract):** rate limit درون‌حافظه‌ای (بدون dependency جدید) روی مسیرهای write مهمان + tracker، بستن CORS به allow-list، reusable QR (endpoint جدید `GET /admin/rooms/:id/qr` که فقط اگر توکن قابل بازیابی باشد؟ — بدون ذخیره توکن خام، راه استاندارد: «QR را یک‌بار بساز، چاپ کن» ولی برای UX/PMS بهتر: **اجازه نمایش QR فعلی با ذخیره‌ی توکن خام رمز‌شده (AES-GCM با کلید env)** — این تصمیم نیاز به تأیید دارد چون توکن خام در DB ذخیره می‌شود (رمز‌شده)؛ جایگزین ساده‌تر: در پنل اتاق‌ها هر بار regenerate دکمه‌اش واضح «QR قبلی باطل می‌شود» + امکان چاپ همان لحظه. این گزینه امن‌تر است ولی QR موجود را قابل چاپ مجدد نمی‌کند.).
2. **۲.۲ درست‌کردن مسیر عملیات:** محدود کردن transition درخواست‌ها، نمایش history در request card، idempotency سبک (header `Idempotency-Key` یا debounce UI)، سقف Zod، error handler JSON.
3. **۲.۳ زبان:** کامل کردن ترجمه admin (words) + locale تاریخ‌ها + html dir/lang.
4. **۲.۴ پاک‌سازی و تحویل:** اسکریپت purge demo + پاک‌سازی داده تست + به‌روزرسانی DEV_LOCAL.md و گزارش تست نهایی.

> **سؤال کلیدی برای مرحله ۲.۱:** برای «چاپ مجدد QR اتاق موجود» کدام راه تایید می‌شود؟
> الف) امن‌تر: QR فقط در لحظه ساخت/regenerate نمایش داده شود + هشدار واضح که QR قبلی باطل می‌شود (بدون ذخیره توکن خام).
> ب) راحت‌تر: ذخیره توکن به‌صورت رمز‌شده با کلید محیطی تا بتوان QR فعلی را هر زمان در پنل دید/چاپ کرد (ریسک: با افشای DB + کلید، QRها هم افشا می‌شوند).
