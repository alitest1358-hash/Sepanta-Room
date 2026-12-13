# Sepanta Smart Hotel

## اجرا در Replit
1. در Shell: `git pull`
2. در Secrets: `SEPANTA_ADMIN_EMAIL` (ایمیل مدیر)؛ کلیدهای Clerk، `DATABASE_URL` و در صورت نیاز App Storage (`PRIVATE_OBJECT_DIR`)
3. `pnpm install && pnpm --filter @workspace/db run push`
4. دادهٔ نمایشی (اختیاری): `pnpm --filter @workspace/api-server run seed-demo`
5. Run و برای انتشار، Publish

## آدرس‌ها
- مهمان: `/?roomToken=…` (فقط از طریق QR اتاق)
- مدیریت: `/admin`

## اولین مدیر
در `/sign-up` با همان ایمیل `SEPANTA_ADMIN_EMAIL` ثبت‌نام کنید، به `/admin` بروید و «Activate manager access» را بزنید.

## اتاق و منوی واقعی
- `/admin/rooms`: افزودن اتاق، سپس دانلود یا چاپ QR (QR فقط همان لحظه نمایش داده می‌شود)
- `/admin/menu`: افزودن دسته و محصول؛ موارد DEMO را حذف کنید

## حالت آزمایشی پنل بدون ورود (فقط روی کامپیوتر خودتان)
پیش‌فرض خاموش است. روی سرور `LOCAL_ADMIN_DEMO=1` و روی سایت `VITE_LOCAL_ADMIN_DEMO=1` بگذارید و Vite را با `--host localhost` اجرا کنید. هرگز در استقرار واقعی روشن نشود.
