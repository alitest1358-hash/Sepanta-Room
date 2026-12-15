import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentType } from "react";
import { MutationCache, QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { ClerkProvider, SignIn, SignUp, useClerk, useUser } from "@clerk/react";
import { publishableKeyFromHost } from "@clerk/react/internal";
import { shadcn } from "@clerk/themes";
import { Route, Switch, Link, Router as WouterRouter, useLocation } from "wouter";
import * as API from "@workspace/api-client-react";
import type { MenuProduct, MenuCategory, HotelRoom } from "@workspace/api-client-react";
import { Activity, QrCode, Home as HomeIcon, ArrowDownLeft, ArrowLeft, ArrowRight, BedDouble, Check, Clock3, Coffee, ConciergeBell, DoorOpen, Globe2, Hotel, LogOut, Menu as MenuIcon, MessageSquareText, Minus, PackageCheck, Plus, RefreshCw, Search, Send, Settings, ShieldCheck, ShoppingBag, Sparkles, Star, TicketCheck, Utensils, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { motion } from "framer-motion";

// Calm page entrance for the Emerald design: a short, quiet rise.
const pageMotion = {
  initial: { opacity: 0, y: 18 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.38, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] },
};

// Toast bus: admin mutations report errors politely instead of window.alert().
type ToastMsg = { id: number; text: string; tone: "error" | "success" };
const toastBus = {
  listeners: new Set<(t: ToastMsg) => void>(),
  push(text: string, tone: "error" | "success" = "error") {
    const msg = { id: Date.now() + Math.random(), text, tone };
    this.listeners.forEach(l => l(msg));
  },
  subscribe(l: (t: ToastMsg) => void) { this.listeners.add(l); return () => { this.listeners.delete(l); }; },
};
// In-app confirmation dialog — replaces window.confirm / window.prompt / alert
// so the console never breaks its own visual flow with browser chrome.
type ConfirmReq = { title: string; body: string; confirmLabel?: string; tone?: "danger" | "default" };
const confirmBus = {
  listeners: new Set<(r: ConfirmReq & { resolve: (v: boolean) => void }) => void>(),
  request(req: ConfirmReq): Promise<boolean> {
    return new Promise(resolve => { this.listeners.forEach(l => l({ ...req, resolve })) });
  },
};
const queryClient = new QueryClient({
  mutationCache: new MutationCache({
    onError: (e) => {
      const clean = errText(e).replace(/^HTTP\s+\d{3}[^:]*:\s*/i, "");
      if (window.location.pathname.includes("/admin")) toastBus.push(clean, "error");
    },
  }),
  defaultOptions: { queries: { retry: 1, staleTime: 20_000 } },
});
const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
const clerkPubKey = publishableKeyFromHost(window.location.hostname, import.meta.env.VITE_CLERK_PUBLISHABLE_KEY);
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;
const stripBase = (path: string) => basePath && path.startsWith(basePath) ? path.slice(basePath.length) || "/" : path;

type Lang = "fa" | "en" | "ar";
const words: Record<Lang, Record<string, string>> = {
  en: { home:"Your stay, made effortless", welcome:"Welcome to Sepanta", intro:"Thoughtful service, right from your room.", menu:"Room dining", services:"Guest services", feedback:"Your feedback", order:"Order now", track:"Track an order", add:"Add", basket:"Your order", send:"Send request", submit:"Send feedback", room:"Room", roomService:"At your service", loading:"Getting things ready…", tryAgain:"Try again", unavailable:"This QR code could not be verified.", empty:"Nothing here just yet.", admin:"Hotel team", dashboard:"Overview", orders:"Orders", menuAdmin:"Menu", rooms:"Rooms & QR", requests:"Requests", feedbackAdmin:"Guest feedback", signIn:"Team sign in", bootstrap:"Activate manager access", signOut:"Sign out", newOrder:"New order", active:"Active", status:"Status", search:"Search", save:"Save changes", cancel:"Cancel", addProduct:"Add product", addCategory:"Add category", addRoom:"Add room", print:"Print QR", download:"Download QR", upload:"Upload photo", manualImage:"Or add image URL", total:"Total", requestType:"What can we help with?", details:"Anything we should know?", rating:"How was your stay?", anonymous:"Send anonymously", sendRating:"Submit rating", trackOrder:"Order progress", noItems:"Your basket is empty", selectCategory:"Choose a section", availability:"Available", unavailableItem:"Unavailable", roomLabel:"Room number", edit:"Edit", delete:"Delete", activeRoom:"In service", inactiveRoom:"Paused", assigned:"Assigned to", mark:"Update status", category:"Category", price:"Price in toman", imageFailure:"Image storage is unavailable. You can still use a manual image URL.", uploadSuccess:"Photo uploaded", noSession:"This account does not have hotel access yet.", secure:"Protected staff portal", today:"Today", average:"Average guest rating", pending:"Needs attention", recent:"Recent activity", orderHistory:"Live order status" },
  fa: { home:"اقامت شما، ساده‌تر از همیشه", welcome:"به سپنتا خوش آمدید", intro:"خدماتی با سلیقه، از اتاق شما.", menu:"سفارش غذا", services:"خدمات مهمان", feedback:"نظر شما", order:"ثبت سفارش", track:"پیگیری سفارش", add:"افزودن", basket:"سفارش شما", send:"ثبت درخواست", submit:"ارسال بازخورد", room:"اتاق", roomService:"همیشه در خدمت شما", loading:"در حال آماده‌سازی…", tryAgain:"تلاش دوباره", unavailable:"این کد اتاق قابل تأیید نیست.", empty:"هنوز چیزی اینجا نیست.", admin:"تیم هتل", dashboard:"نمای کلی", orders:"سفارش‌ها", menuAdmin:"منو", rooms:"اتاق‌ها و QR", requests:"درخواست‌ها", feedbackAdmin:"بازخورد مهمانان", signIn:"ورود کارکنان", bootstrap:"فعال‌سازی دسترسی مدیر", signOut:"خروج", newOrder:"سفارش جدید", active:"فعال", status:"وضعیت", search:"جستجو", save:"ذخیره تغییرات", cancel:"انصراف", addProduct:"افزودن محصول", addCategory:"افزودن دسته", addRoom:"افزودن اتاق", print:"چاپ QR", download:"دریافت QR", upload:"بارگذاری تصویر", manualImage:"یا افزودن نشانی تصویر", total:"مجموع", requestType:"چه کمکی از دست ما برمی‌آید؟", details:"توضیح تکمیلی", rating:"اقامتتان چطور بود؟", anonymous:"ارسال ناشناس", sendRating:"ثبت امتیاز", trackOrder:"روند سفارش", noItems:"سبد شما خالی است", selectCategory:"یک بخش را انتخاب کنید", availability:"موجود", unavailableItem:"ناموجود", roomLabel:"شماره اتاق", edit:"ویرایش", delete:"حذف", activeRoom:"فعال", inactiveRoom:"متوقف", assigned:"مسئول رسیدگی", mark:"تغییر وضعیت", category:"دسته‌بندی", price:"قیمت به تومان", imageFailure:"ذخیره‌سازی تصویر در دسترس نیست. می‌توانید نشانی تصویر را دستی وارد کنید.", uploadSuccess:"تصویر بارگذاری شد", noSession:"این حساب هنوز به پنل هتل دسترسی ندارد.", secure:"پنل امن کارکنان", today:"امروز", average:"میانگین امتیاز مهمانان", pending:"نیازمند رسیدگی", recent:"فعالیت اخیر", orderHistory:"وضعیت زنده سفارش" },
  ar: { home:"إقامتك، بكل سهولة", welcome:"أهلاً بك في سبنتا", intro:"خدمة راقية تبدأ من غرفتك.", menu:"تناول الطعام في الغرفة", services:"خدمات النزلاء", feedback:"رأيك يهمنا", order:"اطلب الآن", track:"تتبّع الطلب", add:"أضف", basket:"طلبك", send:"إرسال الطلب", submit:"إرسال التقييم", room:"الغرفة", roomService:"في خدمتك", loading:"نجهّز لك كل شيء…", tryAgain:"حاول مجدداً", unavailable:"تعذّر التحقق من رمز الغرفة.", empty:"لا يوجد شيء هنا بعد.", admin:"فريق الفندق", dashboard:"نظرة عامة", orders:"الطلبات", menuAdmin:"القائمة", rooms:"الغرف ورموز QR", requests:"الطلبات الخدمية", feedbackAdmin:"آراء الضيوف", signIn:"دخول الموظفين", bootstrap:"تفعيل صلاحية المدير", signOut:"تسجيل الخروج", newOrder:"طلب جديد", active:"نشط", status:"الحالة", search:"بحث", save:"حفظ التغييرات", cancel:"إلغاء", addProduct:"إضافة منتج", addCategory:"إضافة فئة", addRoom:"إضافة غرفة", print:"طباعة الرمز", download:"تنزيل الرمز", upload:"رفع صورة", manualImage:"أو أضف رابط صورة", total:"الإجمالي", requestType:"كيف يمكننا مساعدتك؟", details:"تفاصيل إضافية", rating:"كيف كانت إقامتك؟", anonymous:"إرسال دون اسم", sendRating:"إرسال التقييم", trackOrder:"حالة الطلب", noItems:"سلتك فارغة", selectCategory:"اختر قسماً", availability:"متوفر", unavailableItem:"غير متوفر", roomLabel:"رقم الغرفة", edit:"تعديل", delete:"حذف", activeRoom:"مفعّلة", inactiveRoom:"متوقفة", assigned:"مسند إلى", mark:"تحديث الحالة", category:"الفئة", price:"السعر بالتومان", imageFailure:"خدمة تخزين الصور غير متاحة. يمكنك إدخال رابط صورة يدوي.", uploadSuccess:"تم رفع الصورة", noSession:"هذا الحساب لا يملك صلاحية دخول الفندق بعد.", secure:"بوابة موظفين محمية", today:"اليوم", average:"متوسط تقييم الضيوف", pending:"بحاجة إلى متابعة", recent:"النشاط الأخير", orderHistory:"حالة الطلب مباشرة" },
};
const dir = (lang: Lang) => lang === "en" ? "ltr" : "rtl";
const tr = (x: { fa: string; en: string; ar: string } | undefined, lang: Lang) => x?.[lang] || "";
const money = (cents: number, lang: Lang) => {
  const toman = Math.round((cents || 0) / 100);
  return `${new Intl.NumberFormat(lang === "fa" ? "fa-IR" : lang === "ar" ? "ar" : "en").format(toman)} ${lang === "en" ? "Toman" : "تومان"}`;
};
const hotelImg = (name: string) => `${import.meta.env.BASE_URL}hotel/${name}.jpg`;
const storageSrc = (value?: string | null) => {
  if (!value) return "";
  try {
    const url = new URL(value, window.location.origin);
    if (url.pathname.startsWith("/objects/")) return `/api/storage${url.pathname}${url.search}`;
  } catch {}
  return value;
};
const localDigits = (v: string, lang: Lang) => lang === "en" ? v : v.replace(/[0-9]/g, d => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
const errText = (e: unknown) => (e as { message?: string })?.message || "Something went wrong. Please try again.";

function Button({ children, onClick, kind = "primary", disabled = false, testId, type = "button", className = "" }: { children: React.ReactNode; onClick?: () => void; kind?: "primary" | "gold" | "soft" | "quiet" | "danger"; disabled?: boolean; testId: string; type?: "button" | "submit"; className?: string }) {
  return <button type={type} data-testid={testId} disabled={disabled} onClick={onClick} className={`sp-btn sp-btn-${kind} ${className}`}>{children}</button>;
}
function Input({ label, value, onChange, placeholder, type = "text", testId, required = false, dirValue }: { label: string; value: string | number; onChange: (v: string) => void; placeholder?: string; type?: string; testId: string; required?: boolean; dirValue?: string }) {
  return <label className="field"><span>{label}</span><input data-testid={testId} type={type} value={value} required={required} placeholder={placeholder} dir={dirValue} onChange={e => onChange(e.target.value)} /></label>;
}
function LanguagePicker({ lang, setLang, variant = "guest" }: { lang: Lang; setLang: (l: Lang) => void; variant?: "guest" | "admin" }) {
  return <div className={variant === "admin" ? "ad-lang" : "sp-lang"} data-testid="language-picker"><Globe2 size={14} />{(["fa", "en", "ar"] as Lang[]).map(l => <button key={l} onClick={() => setLang(l)} aria-pressed={lang === l} data-testid={`language-${l}`}>{l.toUpperCase()}</button>)}</div>;
}
function Brand() {
  return <div className="brand" style={{ display: "flex", alignItems: "center", gap: 11 }}><span className="sp-brand-mark"><Hotel size={17} /></span><span>Sepanta</span></div>;
}
function Empty({ message }: { message: string }) {
  return <div className="ad-empty"><div className="ad-empty-mark"><Coffee size={21} /></div><p>{message}</p></div>;
}
function ErrorInline({ message, retry }: { message: string; retry: () => void }) {
  return <div className="error-inline"><span>{message}</span><button onClick={retry} data-testid="button-retry"><RefreshCw size={14} />Retry</button></div>;
}

// Sepanta restaurant works with meal periods, not room delivery:
// the guest pre-orders a meal during the window before it and the
// restaurant serves it at the table — nothing is brought to the room.
type MealKey = "breakfast" | "lunch" | "dinner";
const MEALS: { key: MealKey; fa: string; ar: string; en: string; serveH: number; deadlineH: number; breakfastOnly?: boolean }[] = [
  { key: "breakfast", fa: "صبحانه", ar: "الفطور", en: "Breakfast", serveH: 7.5, deadlineH: 22, breakfastOnly: true },
  { key: "lunch", fa: "ناهار", ar: "الغداء", en: "Lunch", serveH: 12.5, deadlineH: 10 },
  { key: "dinner", fa: "شام", ar: "العشاء", en: "Dinner", serveH: 20, deadlineH: 18 },
];
const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
// Next occurrence of each meal + the moment pre-orders close for it.
function computeMeals(now = new Date()) {
  return MEALS.map(m => {
    const serve = new Date(now);
    serve.setHours(Math.floor(m.serveH), Math.round((m.serveH % 1) * 60), 0, 0);
    if (serve <= now) serve.setDate(serve.getDate() + 1);
    const deadline = new Date(serve);
    if (m.breakfastOnly) deadline.setDate(deadline.getDate() - 1); // breakfast closes 22:00 the night before
    deadline.setHours(Math.floor(m.deadlineH), Math.round((m.deadlineH % 1) * 60), 0, 0);
    return { ...m, serve, deadline, open: now < deadline, tomorrow: serve.toDateString() !== now.toDateString() };
  });
}

// ── GUEST ────────────────────────────────────────────────────────────────────
function Guest() {
  // First visit: follow the browser language. After that: the guest's choice.
  const [lang, setLang] = useState<Lang>(() => {
    const saved = localStorage.getItem("sepanta-language") as Lang | null;
    if (saved === "fa" || saved === "en" || saved === "ar") return saved;
    const nav = ((navigator.languages && navigator.languages[0]) || navigator.language || "").toLowerCase();
    return nav.startsWith("fa") ? "fa" : nav.startsWith("ar") ? "ar" : "en";
  });
  const setLocale = (l: Lang) => { setLang(l); localStorage.setItem("sepanta-language", l); };
  useEffect(() => { document.documentElement.lang = lang; document.documentElement.dir = dir(lang); }, [lang]);
  const t = words[lang], token = new URLSearchParams(window.location.search).get("roomToken") || "";
  const params = { token };
  const room = API.useGetGuestRoom(params, { query: { enabled: token.length >= 40, queryKey: API.getGetGuestRoomQueryKey(params) } });
  const menu = API.useGetMenu();
  const place = API.usePlaceOrder(), service = API.useCreateServiceRequest(), feedback = API.useSubmitFeedback();
  // Returning guest (same tab session): land where they left off.
  const [section, setSection] = useState<GuestSection>(() => { try { const s = sessionStorage.getItem("sepanta-section"); if (s === "home" || s === "menu" || s === "room" || s === "services" || s === "feedback" || s === "track") return s; } catch {} return "home" });
  const go = (s: GuestSection) => { setSection(s); try { sessionStorage.setItem("sepanta-section", s); } catch {} window.scrollTo({ top: 0, behavior: "smooth" }); };
  const [category, setCategory] = useState("");
  const [carts, setCarts] = useState<Record<string, Record<string, number>>>({});
  const [mealKey, setMealKey] = useState<MealKey>(() => (computeMeals().find(m => m.open)?.key || "dinner"));
  const [submitted, setSubmitted] = useState<{ token: string; id: string; meal?: MealKey; serve?: string; tomorrow?: boolean } | null>(() => { try { const v = JSON.parse(sessionStorage.getItem("sepanta-active-order") || "null"); return v && typeof v.token === "string" && v.token.length >= 40 && typeof v.id === "string" ? v : null } catch { return null } });
  const [itemNotes, setItemNotes] = useState<Record<string, string>>({});
  const [serviceType, setServiceType] = useState("housekeeping"), [details, setDetails] = useState("");
  const [ratings, setRatings] = useState([5, 5, 5, 5]), [comment, setComment] = useState(""), [anonymous, setAnonymous] = useState(false);
  const [notice, setNotice] = useState("");
  const [sheetProduct, setSheetProduct] = useState<string | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const cats = menu.data?.categories || [], products = menu.data?.products || [];
  const meals = useMemo(() => computeMeals(), []);
  const meal = meals.find(m => m.key === mealKey) || meals[meals.length - 1];
  const cart = carts[mealKey] || {};
  // Breakfast has its own menu; lunch & dinner share the main menu.
  const breakfastCatId = cats.find(c => /breakfast|صبحانه|فطور/i.test(`${c.name.en} ${c.name.fa} ${c.name.ar}`))?.id || "";
  const mealCats = meal.breakfastOnly ? cats.filter(c => c.id === breakfastCatId) : cats.filter(c => c.id !== breakfastCatId);
  const mealProducts = products.filter(p => mealCats.some(c => c.id === p.categoryId));
  const selectedCategory = category || mealCats[0]?.id || "";
  const cartProducts = products.filter(p => cart[p.id] > 0);
  const total = cartProducts.reduce((s, p) => s + p.priceCents * cart[p.id], 0);
  const cartCount = cartProducts.reduce((n, p) => n + cart[p.id], 0);
  const updateCart = (id: string, n: number) => setCarts(c => { const cur = { ...(c[mealKey] || {}) }; const v = Math.max(0, Math.min(25, n)); if (v === 0) delete cur[id]; else cur[id] = v; return { ...c, [mealKey]: cur } });
  const serviceTypes: [string, string, string, string][] = [
    ["housekeeping", "Housekeeping", "خانه‌داری", "التدبير المنزلي"],
    ["towels", "Fresh towels", "حوله تمیز", "مناشف نظيفة"],
    ["pillows", "Extra pillows", "بالش اضافه", "وسائد إضافية"],
    ["blankets", "Extra blanket", "پتوی اضافه", "بطانية إضافية"],
    ["cleaning", "Room cleaning", "نظافت اتاق", "تنظيف الغرفة"],
    ["maintenance", "Maintenance", "تعمیرات", "الصيانة"],
    ["custom", "Something else", "سایر موارد", "طلب آخر"],
  ];
  const submitOrder = () => { if (!token || !cartProducts.length) return; place.mutate({ data: { roomToken: token, items: cartProducts.map(p => ({ productId: p.id, quantity: cart[p.id], notes: itemNotes[p.id]?.trim() || null })) } }, { onSuccess: o => { const active = { token: o.trackingToken, id: o.id, meal: mealKey, serve: hhmm(meal.serve), tomorrow: meal.tomorrow }; setSubmitted(active); sessionStorage.setItem("sepanta-active-order", JSON.stringify(active)); setCarts(c => ({ ...c, [mealKey]: {} })); setItemNotes({}); setCartOpen(false); go("track"); setNotice("") }, onError: e => setNotice(errText(e)) }) };
  const submitService = () => { service.mutate({ data: { roomToken: token, type: serviceType as "housekeeping", details: details || undefined } }, { onSuccess: () => { setDetails(""); setNotice(lang === "fa" ? "درخواست شما ثبت شد" : lang === "ar" ? "تم تسجيل طلبك" : "Your request has been sent.") }, onError: e => setNotice(errText(e)) }) };
  const submitRating = () => feedback.mutate({ data: { roomToken: token, hotelRating: ratings[0], restaurantRating: ratings[1], cleanlinessRating: ratings[2], staffRating: ratings[3], comment: comment || null, anonymous } }, { onSuccess: () => { setNotice(lang === "fa" ? "ممنون از همراهی شما" : lang === "ar" ? "شكراً لمشاركتنا رأيك" : "Thank you for sharing your thoughts."); setComment("") }, onError: e => setNotice(errText(e)) });
  const track = API.useGetGuestOrder(submitted?.token || "", { query: { enabled: !!submitted?.token, queryKey: API.getGetGuestOrderQueryKey(submitted?.token || ""), refetchInterval: 8000 } });
  const keyName = (p: MenuProduct) => tr(p.name, lang).replace(/^DEMO\s*[·•]\s*/i, "");
  const roomNo = localDigits(room.data?.label?.replace(/^DEMO · /, "").replace(/^Room\s*/i, "") || "", lang);
  const L = (fa: string, ar: string, en: string) => lang === "fa" ? fa : lang === "ar" ? ar : en;
  const orderFlow = ["new", "accepted", "preparing", "ready", "delivered"] as const;
  const stepNames: Record<string, string> = { new: L("ثبت شد", "تم الاستلام", "Received"), accepted: L("تایید رستوران", "تأكيد المطعم", "Confirmed"), preparing: L("در حال آماده‌سازی", "قيد التحضير", "Preparing"), ready: L("آماده در رستوران", "جاهز في المطعم", "Ready at the restaurant"), delivered: L("سرو شد", "تم التقديم", "Served") };
  const guestStatusLine = (status?: string) => status === "cancelled" ? L("این پیش‌سفارش لغو شد.", "تم إلغاء هذا الحجز.", "This pre-order was cancelled.")
    : status === "delivered" ? L("نوش جان!", "بالهناء والشفاء!", "Enjoy your meal!")
    : status === "ready" ? L("سفارش شما در رستوران آماده است.", "طلبك جاهز في المطعم.", "Ready for you at the restaurant.")
    : status === "preparing" ? L("آشپزخانه در حال آماده‌سازی است.", "يجري تحضير طلبك.", "The kitchen is preparing it.")
    : L("پیش‌سفارش شما ثبت شد.", "تم استلام حجزك.", "We have your pre-order.");
  const mealName = (key?: MealKey) => key === "breakfast" ? L("صبحانه", "الفطور", "Breakfast") : key === "lunch" ? L("ناهار", "الغداء", "Lunch") : key === "dinner" ? L("شام", "العشاء", "Dinner") : "";
  const mealServeLine = (s?: { meal?: MealKey; serve?: string; tomorrow?: boolean }) => {
    if (!s?.meal) return "";
    const day = s.tomorrow ? L("فردا", "غداً", "tomorrow") : L("امروز", "اليوم", "today");
    const serve = localDigits(s.serve || "", lang);
    return lang === "fa" ? `وعده ${mealName(s.meal)} ${day} · سرو ساعت ${serve} در رستوران`
      : lang === "ar" ? `وجبة ${mealName(s.meal)} ${day} · التقديم الساعة ${serve} في المطعم`
      : `${s.tomorrow ? "Tomorrow's" : "Today's"} ${mealName(s.meal)} · Served at ${serve} in the restaurant`;
  };
  // Time-aware greeting: the app says good morning when it actually is morning.
  const hour = new Date().getHours();
  const greeting = hour < 12
    ? L("صبح بخیر، خوش آمدید", "صباح الخير، أهلاً بك", "Good morning, welcome home")
    : hour < 18
      ? L("عصر بخیر، خوش آمدید", "مساء الخير، أهلاً بك", "Good afternoon, welcome home")
      : L("شب بخیر، خوش آمدید", "مساء الخير، أهلاً بك", "Good evening, welcome home");

  if (token.length < 40) return <div className="sp-app" dir={dir(lang)}><header className="sp-topbar"><Brand /><LanguagePicker lang={lang} setLang={setLocale} /></header><div className="sp-err"><div className="sp-err-mark"><QrCode size={24} /></div><p className="eyebrow">SEPANTA HOTEL</p><h1 className="sp-display">{t.welcome}</h1><p>{t.unavailable}</p><small>{L("برای شروع، کد QR اتاق را اسکن کنید.", "امسح رمز QR الموجود في غرفتك للبدء.", "Scan the room QR code to get started.")}</small></div></div>;
  if (room.isLoading || menu.isLoading) return <div className="sp-app" dir={dir(lang)}><header className="sp-topbar"><Brand /><LanguagePicker lang={lang} setLang={setLocale} /></header><div className="sp-main"><div className="sp-skel"><div className="skeleton sk-hero" /><div className="skeleton sk-line" /><div className="skeleton sk-line short" /><div className="sk-grid"><div className="skeleton" /><div className="skeleton" /></div></div></div></div>;
  if (room.isError || menu.isError) return <div className="sp-app" dir={dir(lang)}><header className="sp-topbar"><Brand /><LanguagePicker lang={lang} setLang={setLocale} /></header><div className="sp-err"><p>{errText(room.error || menu.error)}</p><Button testId="button-retry-guest" onClick={() => { room.refetch(); menu.refetch() }}>{t.tryAgain}</Button></div></div>;

  const sp = sheetProduct ? products.find(p => p.id === sheetProduct) : null;
  const tabs: [GuestSection, React.ReactNode, string, number][] = [
    ["home", <HomeIcon size={19} key="i" />, L("خانه", "الرئيسية", "Home"), 0],
    ["menu", <Utensils size={19} key="i" />, L("رستوران", "المطعم", "Dining"), cartCount],
    ["services", <ConciergeBell size={19} key="i" />, L("خدمات", "الخدمات", "Service"), 0],
    ["feedback", <Star size={19} key="i" />, L("نظر شما", "تقييمك", "Rate"), 0],
    ["track", <PackageCheck size={19} key="i" />, L("پیگیری", "التتبع", "Track"), 0],
  ];

  return <div className="sp-app" dir={dir(lang)} data-testid="guest-experience">
    <header className="sp-topbar">
      <div className="sp-brand">
        <span className="sp-brand-mark"><Hotel size={18} /></span>
        <div>
          <div className="sp-brand-name">Sepanta</div>
          <span className="sp-brand-room">{L("اتاق", "غرفة", "ROOM")} {roomNo}</span>
        </div>
      </div>
      <LanguagePicker lang={lang} setLang={setLocale} />
    </header>

    <main className="sp-main">
      {notice && <div className={`sp-notice ${/error|خطا|تعذر|429|too many/i.test(notice) ? "is-error" : ""}`} role="status" data-testid="status-guest-notice"><span>{notice}</span><button onClick={() => setNotice("")} aria-label="Dismiss"><X size={15} /></button></div>}

      {/* HOME */}
      {section === "home" && <motion.section className="sp-page" key="home" {...pageMotion}>
        <div className="sp-hello">
          <p className="eyebrow">SEPANTA HOTEL</p>
          <h1 className="sp-display">{greeting}</h1>
          <p>{L("خدماتی با سلیقه، از اتاق شما.", "خدمة راقية تبدأ من غرفتك.", "Thoughtful service, right from your room.")}</p>
        </div>
        {submitted && <button className="sp-active" onClick={() => go("track")} data-testid="home-active-order">
          <span className="sp-active-l"><b><PackageCheck size={16} />{L("پیش‌سفارش فعال", "حجز نشط", "Active pre-order")} · #{submitted.id.slice(-6).toUpperCase()}</b><small>{track.data ? guestStatusLine(track.data.status) : submitted.meal ? mealServeLine(submitted) : t.track}</small></span>
          <span className="sp-active-r">{L("مشاهده", "عرض", "View")}<ArrowLeft size={15} className="flip-x" /></span>
        </button>}
        <button className="sp-banner" onClick={() => go("menu")} data-testid="home-food">
          <img src={hotelImg("facade")} alt={L("نمای هتل سپنتا", "واجهة فندق سبنتا", "Sepanta Hotel")} fetchPriority="high" width={721} height={1120} />
          <span className="sp-banner-caption">
            <span><b>{L("رستوران", "المطعم", "Restaurant")}</b><small>{L("پیش‌سفارش صبحانه، ناهار و شام · سرو در رستوران", "الحجز المسبق للوجبات · التقديم في المطعم", "Pre-order your meals · Served at the restaurant")}</small></span>
            <span className="sp-banner-go"><ArrowLeft size={17} className="flip-x" /></span>
          </span>
        </button>
        <div className="sp-tiles">
          <button className="sp-tile" onClick={() => go("room")} data-testid="home-room"><BedDouble size={20} /><b>{L("اتاق شما", "غرفتك", "Your room")}</b><small>{L("امکانات و اطلاعات اتاق", "تفاصيل الغرفة", "Details & amenities")}</small></button>
          <button className="sp-tile" onClick={() => go("services")} data-testid="home-services"><ConciergeBell size={20} /><b>{L("خدمات اتاق", "خدمات الغرفة", "Room service")}</b><small>{L("حوله، بالش، نظافت و…", "مناشف، وسائد، تنظيف…", "Towels, pillows, cleaning…")}</small></button>
          <button className="sp-tile" onClick={() => go("feedback")} data-testid="home-feedback"><Star size={20} /><b>{L("نظر شما", "تقييمك", "Feedback")}</b><small>{L("اقامتتان را امتیاز دهید", "قيّم إقامتك", "Rate your stay")}</small></button>
          <button className={`sp-tile ${submitted ? "" : "is-disabled"}`} onClick={() => submitted && go("track")} data-testid="home-track" disabled={!submitted} style={submitted ? undefined : { opacity: .45, cursor: "default" }}><PackageCheck size={20} /><b>{L("پیگیری پیش‌سفارش", "تتبع الحجز", "Track pre-order")}</b><small>{submitted ? L("پیش‌سفارش شما در جریان است", "حجزك قيد التنفيذ", "Your pre-order is in progress") : L("هنوز پیش‌سفارشی ثبت نشده", "لا يوجد حجز بعد", "No pre-order yet")}</small></button>
        </div>
        <div className="sp-strip">
          <div><b>07:30 · 12:30 · 20:00</b><small>{L("ساعت سرو وعده‌ها", "أوقات تقديم الوجبات", "Meal serving times")}</small></div>
          <div><b>{L("۲۴ ساعته", "٢٤ ساعة", "24 / 7")}</b><small>{L("پذیرش", "الاستقبال", "Reception")}</small></div>
        </div>
      </motion.section>}

      {/* MENU */}
      {section === "menu" && <motion.section className="sp-page" key="menu" {...pageMotion}>
        <div className="sp-phead"><h1 className="sp-display">{L("رستوران", "المطعم", "Restaurant")}</h1>{cartCount > 0 && <button className="sp-back" onClick={() => setCartOpen(true)} data-testid="button-open-cart" aria-label={t.basket} style={{ marginInlineStart: "auto", width: 42, position: "relative" }}><ShoppingBag size={18} /><b style={{ position: "absolute", top: -6, insetInlineEnd: -6, background: "var(--brass)", color: "var(--pine-950)", borderRadius: 999, fontSize: 10.5, fontWeight: 800, minWidth: 19, height: 19, display: "grid", placeItems: "center" }}>{localDigits(String(cartCount), lang)}</b></button>}</div>
        <p className="sp-lead">{L("پیش‌سفارش وعده‌ها · سرو در رستوران هتل", "الحجز المسبق للوجبات · التقديم في مطعم الفندق", "Pre-order your meals · Served at the hotel restaurant")}</p>
        <div className="sp-meals">
          {meals.map(m => <button key={m.key} className={`sp-meal ${m.key === mealKey ? "is-picked" : ""} ${m.open ? "" : "is-closed"}`} disabled={!m.open} onClick={() => { setMealKey(m.key); setCategory("") }} data-testid={`meal-${m.key}`}>
            <span className="sp-meal-top"><b>{lang === "fa" ? m.fa : lang === "ar" ? m.ar : m.en}</b><small>{m.tomorrow ? L("فردا", "غداً", "Tomorrow") : L("امروز", "اليوم", "Today")} · {localDigits(hhmm(m.serve), lang)}</small></span>
            <span className="sp-meal-state">{m.open ? `${L("مهلت ثبت", "آخر موعد", "Order by")} ${localDigits(hhmm(m.deadline), lang)}` : L("مهلت ثبت تمام شده", "انتهت مدة الحجز", "Ordering closed")}</span>
          </button>)}
        </div>
        <div className="sp-cats">
          {mealCats.map(c => <button className={selectedCategory === c.id ? "active" : ""} key={c.id} onClick={() => setCategory(c.id)} data-testid={`category-${c.id}`}>{(lang === "fa" ? c.name.fa : lang === "ar" ? c.name.ar : c.name.en).replace(/^DEMO\s*[·•]\s*/i, "")}</button>)}
        </div>
        {mealCats.length === 0 || !mealProducts.some(p => p.categoryId === selectedCategory) ? <Empty message={t.empty} /> :
          <div className="sp-rows">
            {mealProducts.filter(p => p.categoryId === selectedCategory).map(p => <button className={`sp-row ${p.available ? "" : "is-off"}`} key={p.id} onClick={() => p.available && setSheetProduct(p.id)} data-testid={`card-product-${p.id}`}>
              <span className="sp-row-thumb">{p.imageUrl ? <img src={storageSrc(p.imageUrl)} alt={keyName(p)} loading="lazy" /> : <span className={`food-art`}><span className="food-plate" /></span>}</span>
              <span className="sp-row-info">
                <b>{keyName(p)}</b>
                <small>{tr(p.description, lang)}</small>
                <span className="sp-row-price">{money(p.priceCents, lang)}</span>
              </span>
              <span className="sp-row-side">
                {p.available
                  ? cart[p.id]
                    ? <span className="sp-qty on-ivory" onClick={e => e.stopPropagation()}><button onClick={() => updateCart(p.id, cart[p.id] - 1)} aria-label="Decrease" data-testid={`button-decrease-${p.id}`}><Minus size={15} /></button><b>{localDigits(String(cart[p.id]), lang)}</b><button onClick={() => updateCart(p.id, cart[p.id] + 1)} aria-label="Increase" data-testid={`button-increase-${p.id}`}><Plus size={15} /></button></span>
                    : <span className="sp-add" aria-hidden="true"><Plus size={17} /></span>
                  : <span className="sp-soldout">{L("ناموجود", "غير متوفر", "SOLD OUT")}</span>}
              </span>
            </button>)}
          </div>}
      </motion.section>}

      {/* SERVICES */}
      {section === "services" && <motion.section className="sp-page" key="services" {...pageMotion}>
        <div className="sp-phead"><h1 className="sp-display">{L("خدمات اتاق", "خدمات الغرفة", "Room service")}</h1></div>
        <p className="sp-lead">{L("انتخاب کنید؛ تیم ما در اسرع وقت می‌رسد.", "اختر ما تحتاجه وسيصل فريقنا قريباً.", "Select what you need. We'll bring it to your room.")}</p>
        <div className="sp-opts">
          {serviceTypes.map(([value, en, fa, ar]) => <button key={value} className={`sp-opt ${serviceType === value ? "is-picked" : ""}`} onClick={() => setServiceType(value)} data-testid={`service-${value}`}>
            <Sparkles size={18} />
            <b>{lang === "fa" ? fa : lang === "ar" ? ar : en}</b>
            {serviceType === value && <span className="tick"><Check size={12} /></span>}
          </button>)}
        </div>
        <label className="sp-note-lab"><span>{L("یادداشت برای تیم (اختیاری)", "ملاحظة للفريق (اختياري)", "Note for staff (optional)")}</span><textarea rows={3} value={details} onChange={e => setDetails(e.target.value)} placeholder={L("در صورت نیاز توضیح دهید…", "أضف تفاصيل إن لزم…", "Anything that helps…")} data-testid="input-service-details" /></label>
        <Button kind="gold" className="sp-send" testId="button-send-service" disabled={service.isPending} onClick={submitService}>{service.isPending ? t.loading : L("ثبت درخواست", "إرسال الطلب", "Send request")}<Send size={16} /></Button>
        {notice && <p className="sp-status-ok" role="status">{notice}</p>}
      </motion.section>}

      {/* FEEDBACK */}
      {section === "feedback" && <motion.section className="sp-page" key="feedback" {...pageMotion}>
        <div className="sp-phead"><h1 className="sp-display">{L("اقامتتان چطور بود؟", "كيف كانت إقامتك؟", "How was your stay?")}</h1></div>
        <div className="sp-fb">
          {[L("غذا", "الطعام", "Food"), L("نظافت", "النظافة", "Cleanliness"), L("کارکنان", "الموظفون", "Staff"), L("سرعت", "السرعة", "Speed")].map((label, i) =>
            <div className="sp-fb-row" key={label}>
              <span>{label}</span>
              <div className="sp-stars">{[1, 2, 3, 4, 5].map(n => <button key={n} className={n <= ratings[i] ? "on" : ""} onClick={() => setRatings(r => r.map((x, j) => j === i ? n : x))} aria-label={`${label}: ${n}`} data-testid={`rating-${i}-${n}`}><Star size={21} fill={n <= ratings[i] ? "currentColor" : "none"} /></button>)}</div>
            </div>)}
        </div>
        <label className="sp-note-lab"><span>{L("چیزی برای گفتن دارید؟", "هل من ملاحظات؟", "Tell us a little more")}</span><textarea rows={4} value={comment} onChange={e => setComment(e.target.value)} data-testid="input-feedback-comment" /></label>
        <label className="sp-anon"><input type="checkbox" checked={anonymous} onChange={e => setAnonymous(e.target.checked)} data-testid="input-feedback-anonymous" /><span>{L("ارسال ناشناس", "إرسال مجهول", "Send anonymously")}</span></label>
        <Button kind="gold" className="sp-send" testId="button-submit-feedback" disabled={feedback.isPending} onClick={submitRating}>{feedback.isPending ? t.loading : L("ارسال بازخورد", "إرسال التقييم", "Send feedback")}<ArrowLeft size={16} className="flip-x" /></Button>
      </motion.section>}

      {/* TRACK */}
      {section === "track" && <motion.section className="sp-page" key="track" {...pageMotion}>
        {!submitted ? <Empty message={L("هنوز پیش‌سفارشی ثبت نکرده‌اید. از رستوران شروع کنید.", "لم تحجز وجبة بعد. ابدأ من المطعم.", "No pre-order yet. Start from the restaurant.")} /> :
          track.isLoading ? <div className="skeleton sk-line" /> :
            track.isError ? <ErrorInline message={errText(track.error)} retry={() => track.refetch()} /> : <>
              <div className="sp-phead"><h1 className="sp-display">{guestStatusLine(track.data?.status)}</h1></div>
              <p className="sp-trk-id">#{submitted.id.slice(-6).toUpperCase()}</p>
              {submitted.meal ? <p className="sp-eta"><Utensils size={14} />{mealServeLine(submitted)}</p>
                : track.data && !["delivered", "cancelled"].includes(track.data.status) && <p className="sp-eta"><Clock3 size={14} />{L("تخمین آشپزخانه · حدود ۱۸ دقیقه", "تقدير المطبخ · نحو ١٨ دقيقة", "Estimated by the kitchen · about 18 min")}</p>}
              <ol className="sp-steps">
                {orderFlow.map((s2, i) => {
                  const current = track.data?.status === "cancelled" ? -1 : orderFlow.indexOf((track.data?.status || "new") as (typeof orderFlow)[number]);
                  const state = i < current ? "done" : i === current ? "now" : "next";
                  return <li className={`sp-step is-${state}`} key={s2}><span className="sp-step-dot">{i < current ? <Check size={12} /> : null}</span><div><b>{stepNames[s2]}</b>{state === "now" && <small>{L("در جریان", "جارٍ", "In progress")}</small>}</div></li>;
                })}
              </ol>
              {track.data?.status === "cancelled" && <p className="sp-trk-cancel-note">{L("برای اطلاعات بیشتر با پذیرش تماس بگیرید.", "اتصل بالاستقبال لمزيد من المعلومات.", "Contact reception for details.")}</p>}
              <div className="sp-trk-total"><span>{t.total}</span><b>{money(track.data?.totalCents || 0, lang)}</b></div>
              <Button kind="quiet" className="sp-trk-again" testId="button-order-again" onClick={() => go("menu")}>{L("پیش‌سفارش دیگر", "حجز آخر", "Pre-order something else")}</Button>
            </>}
      </motion.section>}

      {/* ROOM */}
      {section === "room" && <motion.section className="sp-page" key="room" {...pageMotion}>
        <div className="sp-phead">
          <button className="sp-back" onClick={() => go("home")} aria-label={L("بازگشت", "رجوع", "Back")}><ArrowLeft size={17} className="flip-x" /></button>
          <h1 className="sp-display">{L("اتاق شما", "غرفتك", "Your room")}</h1>
        </div>
        <div className="sp-room-hero"><img src={hotelImg("room-bed")} alt={L("تخت اتاق", "سرير الغرفة", "Room bed")} loading="lazy" width={1158} height={549} /></div>
        <div className="sp-room-pair">
          <figure><img src={hotelImg("room-vanity")} alt={L("میز آرایش", "طاولة الزينة", "Vanity")} loading="lazy" width={573} height={630} /></figure>
          <figure><img src={hotelImg("room-chair")} alt={L("صندلی اتاق", "كرسي الغرفة", "Armchair")} loading="lazy" width={564} height={630} /></figure>
        </div>
        <dl className="sp-facts">
          <div><dt>{L("اتاق", "الغرفة", "Room")}</dt><dd>{roomNo}</dd></div>
          <div><dt>{L("وعده‌های رستوران", "وجبات المطعم", "Restaurant meals")}</dt><dd>{L("صبحانه · ناهار · شام", "الفطور · الغداء · العشاء", "Breakfast · Lunch · Dinner")}</dd></div>
          <div><dt>{L("پذیرش", "الاستقبال", "Reception")}</dt><dd>{L("۲۴ ساعته", "٢٤ ساعة", "24 / 7")}</dd></div>
        </dl>
      </motion.section>}

      <footer className="sp-foot"><b>Sepanta</b><small>{L("میزبان شما", "مضيفكم", "YOUR HOST")}</small></footer>
    </main>

    {/* product sheet */}
    {sp && <div className="sp-scrim" onClick={() => setSheetProduct(null)}>
      <div className="sp-sheet" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
        <div className="sp-sheet-photo">
          {sp.imageUrl ? <img src={storageSrc(sp.imageUrl)} alt={keyName(sp)} /> : <div className="food-art"><div className="food-plate" /></div>}
          <button className="sp-sheet-close" onClick={() => setSheetProduct(null)} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="sp-sheet-body">
          <span className="sp-tag">{selectedCatName(cats, sp.categoryId, lang)}</span>
          <h2 className="sp-display">{keyName(sp)}</h2>
          <p>{tr(sp.description, lang)}</p>
          <label className="sp-note"><span>{L("توضیحات سفارش", "ملاحظات الطلب", "Special instructions")}</span><input value={itemNotes[sp.id] || ""} onChange={e => setItemNotes(n => ({ ...n, [sp.id]: e.target.value.slice(0, 500) }))} placeholder={L("مثلاً بدون پیاز", "مثلاً بدون بصل", "No onions, please")} data-testid={`input-item-note-${sp.id}`} maxLength={500} /></label>
          <div className="sp-sheet-foot">
            <span className="sp-qty on-ivory"><button onClick={() => updateCart(sp.id, (cart[sp.id] || 0) - 1)} aria-label="Decrease"><Minus size={15} /></button><b>{localDigits(String(cart[sp.id] || 0), lang)}</b><button onClick={() => updateCart(sp.id, (cart[sp.id] || 0) + 1)} aria-label="Increase"><Plus size={15} /></button></span>
            <button className="sp-sheet-add" onClick={() => { updateCart(sp.id, (cart[sp.id] || 0) + 1); setSheetProduct(null) }} data-testid={`button-add-${sp.id}`}>{t.add} · {money(sp.priceCents, lang)}</button>
          </div>
        </div>
      </div>
    </div>}

    {/* cart dock */}
    {cartCount > 0 && !cartOpen && <button className="sp-dock" onClick={() => setCartOpen(true)} data-testid="button-open-cart-dock">
      <span>{L("مشاهده پیش‌سفارش", "عرض الحجز", "View pre-order")} · {localDigits(String(cartCount), lang)}</span>
      <b>{money(total, lang)}</b>
    </button>}

    {/* cart sheet */}
    {cartOpen && <div className="sp-scrim" onClick={() => setCartOpen(false)}>
      <div className="sp-sheet" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
        <div className="sp-cart-head"><h2 className="sp-display">{L("پیش‌سفارش", "الحجز المسبق", "Pre-order")} · {mealName(mealKey)}</h2><small>{meal.tomorrow ? L("فردا", "غداً", "Tomorrow") : L("امروز", "اليوم", "Today")} · {localDigits(hhmm(meal.serve), lang)}</small></div>
        <ul className="sp-cart-lines">
          {cartProducts.map(p => <li key={p.id}>
            <span className="nm">{localDigits(String(cart[p.id]), lang)} × {keyName(p)}</span>
            <span className="pr">{money(p.priceCents * cart[p.id], lang)}</span>
            <span className="st"><button onClick={() => updateCart(p.id, cart[p.id] - 1)} aria-label="Decrease"><Minus size={13} /></button><button onClick={() => updateCart(p.id, cart[p.id] + 1)} aria-label="Increase"><Plus size={13} /></button></span>
          </li>)}
        </ul>
        <div className="sp-cart-total"><span>{t.total}</span><b>{money(total, lang)}</b></div>
        <p className="sp-cart-hint">{L("سفارش شما در رستوران هتل سرو می‌شود؛ چیزی به اتاق ارسال نمی‌شود.", "يُقدَّم طلبك في مطعم الفندق؛ لا يوجد توصيل للغرفة.", "Served at the hotel restaurant — nothing is delivered to the room.")}<br />{L("مبلغ به حساب اتاق شما اضافه می‌شود.", "يُضاف المبلغ إلى حساب غرفتك.", "Charged to your room.")}</p>
        <Button className="sp-cart-cta" testId="button-submit-order" disabled={place.isPending} onClick={submitOrder}>{place.isPending ? t.loading : L("ثبت پیش‌سفارش", "تأكيد الحجز", "Confirm pre-order")}</Button>
      </div>
    </div>}

    {/* bottom tab bar */}
    <nav className="sp-tabs" aria-label={L("ناوبری", "التنقل", "Navigation")}>
      {tabs.map(([key, icon, label, badge]) => {
        const disabled = key === "track" && !submitted;
        return <button key={key} className={`sp-tab ${section === key ? "active" : ""}`} onClick={() => go(key)} disabled={disabled} data-testid={`tab-${key}`}>
          <span className="sp-tab-ico">{icon}{badge > 0 && <b className="sp-tab-badge">{localDigits(String(badge), lang)}</b>}</span>
          <span>{label}</span>
        </button>;
      })}
    </nav>
  </div>;
}

type GuestSection = "home" | "menu" | "room" | "services" | "feedback" | "track";

function selectedCatName(cats: { id: string; name: { fa: string; en: string; ar: string } }[], id: string, lang: Lang) {
  const c = cats.find(x => x.id === id);
  return c ? tr(c.name, lang).replace(/^DEMO\s*[·•]\s*/i, "") : "";
}

// ── Admin i18n ──────────────────────────────────────────────────────────────
// The admin portal ships fully tri-lingual. Components read strings from this
// context instead of hardcoding English, and dates/numbers follow the locale.
type AdminWordKey =
  | "workspace" | "operationsLive" | "needHand" | "teamReady" | "staffFallback" | "staffAccount" | "shiftLive" | "openNavigation"
  | "hotelOperations" | "hospitalityDetail" | "pageIntroSub"
  | "overviewSub" | "ordersSub" | "menuSub" | "roomsSub" | "requestsSub" | "feedbackSub"
  | "youAreIn" | "oneLastStep" | "teamSignIn" | "signInBody" | "noSession" | "checkingAccess" | "signInContinue" | "guestAlwaysOpen" | "protectedPortal" | "staffOnly"
  | "dashboardTitle" | "ordersTitle" | "menuTitle" | "roomsTitle" | "requestsTitle" | "feedbackTitle"
  | "activeOrders" | "pendingRequests" | "activeRooms" | "guestRating" | "incomingOrders" | "noOrdersArrived" | "attentionToday" | "goToRequests" | "recentOrders" | "viewAll"
  | "searchOrder" | "allStatuses" | "refresh" | "pricesToman" | "updateOrderStatus" | "noOrdersMatch" | "room" | "total" | "payment" | "orderNumber"
  | "deleteCategoryConfirm" | "editCategory" | "addCategory" | "persianName" | "englishName" | "arabicName" | "saving" | "save" | "cancel"
  | "menuEyebrowLine" | "addProduct" | "editProduct" | "available" | "unavailable" | "pause" | "makeAvailable" | "noDescription" | "menuEmpty" | "deleteProductConfirm" | "edit" | "delete"
  | "category" | "priceToman" | "persianDesc" | "englishDesc" | "arabicDesc" | "imageLabel" | "uploadPhoto" | "uploading" | "orImageUrl" | "productPreview" | "createProduct" | "chooseImageError" | "imageTooBig" | "uploadFailed" | "addMenuCategory"
  | "roomsCount" | "manageRoomsHint" | "newQr" | "pauseRoom" | "activateRoom" | "qrRevokeHint" | "roomQrTitle" | "scanHint" | "download" | "print" | "addGuestRoom" | "roomLabel" | "roomLabelPlaceholder" | "createRoomQr" | "creating" | "guestRoom"
  | "searchRequest" | "requestStatus" | "assignedTo" | "staffMember" | "noRequests" | "history" | "requestHistoryEmpty"
  | "averageStay" | "restaurant" | "cleanliness" | "staffLabel" | "guestNotes" | "allRatings" | "starsSuffix" | "anonymousGuest" | "noComment" | "stay" | "dining" | "noFeedback"
  | "invalidRoomToken" | "statusNew" | "statusAccepted";

const adminWords: Record<AdminWordKey, Record<Lang, string>> = {
  workspace: { fa: "فضای کاری", en: "Workspace", ar: "مساحة العمل" },
  operationsLive: { fa: "عملیات آنلاین", en: "Operations live", ar: "العمليات مباشرة" },
  needHand: { fa: "نیاز به همراهی دارید؟", en: "Need a hand?", ar: "هل تحتاج إلى مساعدة؟" },
  teamReady: { fa: "تیم شما برای یک شیفت بهتر آماده است.", en: "Your team is ready for a smoother shift.", ar: "فريقك مستعد لمناوبة أكثر سلاسة." },
  staffFallback: { fa: "کارمند سپنتا", en: "Sepanta staff", ar: "موظف سبنتا" },
  staffAccount: { fa: "حساب کارکنان", en: "Staff account", ar: "حساب الموظف" },
  shiftLive: { fa: "شیفت فعال", en: "Shift live", ar: "المناوبة نشطة" },
  openNavigation: { fa: "باز کردن منو", en: "Open navigation", ar: "فتح القائمة" },
  hotelOperations: { fa: "عملیات هتل", en: "Hotel operations", ar: "عمليات الفندق" },
  hospitalityDetail: { fa: "مهمان‌نوازی، در هر جزئیات.", en: "Hospitality, every detail.", ar: "الضيافة في كل تفصيل." },
  pageIntroSub: { fa: "به‌روزرسانی‌های مهم و کارهای نیازمند رسیدگی را ببینید.", en: "", ar: "تابع آخر المستجدات والمهام التي تحتاج إلى عناية." },
  overviewSub: { fa: "نمایی شفاف از آنچه امروز به توجه نیاز دارد.", en: "A clear view of what needs attention, right now.", ar: "رؤية واضحة لما يحتاج إلى اهتمام الآن." },
  ordersSub: { fa: "هر سفارش، از اولین لمس تا در اتاق.", en: "Every order, from the first tap to the room door.", ar: "كل طلب، من أول لمسة حتى باب الغرفة." },
  menuSub: { fa: "جزئیات کوچکی که غذای اتاق را به‌یادماندنی می‌کند.", en: "The little details that make room dining memorable.", ar: "التفاصيل الصغيرة التي تجعل الطعام في الغرفة لا يُنسى." },
  roomsSub: { fa: "هر اتاق را به خدماتی دلسوزانه وصل نگه دارید.", en: "Keep every room connected to thoughtful service.", ar: "أبقِ كل غرفة متصلة بخدمة مدروسة." },
  requestsSub: { fa: "درخواست‌های کوچک شایسته پاسخ سریع و گرم هستند.", en: "Small requests deserve a warm, timely response.", ar: "الطلبات الصغيرة تستحق استجابة دافئة وسريعة." },
  feedbackSub: { fa: "آنچه مهمان به یاد می‌آورد، از جزئیات ساخته می‌شود.", en: "What guests remember is shaped by the details.", ar: "ما يتذكره الضيوف تصنعه التفاصيل." },
  youAreIn: { fa: "شما اینجا هستید", en: "You are in", ar: "أنت في" },
  oneLastStep: { fa: "یک قدم آخر", en: "One last step", ar: "خطوة أخيرة" },
  teamSignIn: { fa: "ورود تیم هتل", en: "Hotel team sign in", ar: "دخول فريق الفندق" },
  signInBody: { fa: "با حساب مجاز هتل وارد شوید تا عملیات مهمان را مدیریت کنید.", en: "Sign in with your authorized hotel account to manage guest operations.", ar: "سجّل الدخول بحساب الفندق المصرح به لإدارة عمليات الضيوف." },
  noSession: { fa: "این حساب هنوز به پنل هتل دسترسی ندارد.", en: "This account does not have hotel access yet.", ar: "هذا الحساب لا يملك صلاحية دخول الفندق بعد." },
  checkingAccess: { fa: "در حال بررسی دسترسی…", en: "Checking access…", ar: "جارٍ التحقق من الوصول…" },
  signInContinue: { fa: "برای ادامه وارد شوید.", en: "Sign in to continue.", ar: "سجّل الدخول للمتابعة." },
  guestAlwaysOpen: { fa: "خدمات مهمان همیشه و بدون حساب در دسترس است.", en: "Guest services are always available without an account.", ar: "خدمات الضيوف متاحة دائماً دون حساب." },
  protectedPortal: { fa: "پورتال محافظت‌شده", en: "Protected portal", ar: "بوابة محمية" },
  staffOnly: { fa: "مخصوص کارکنان", en: "Staff only", ar: "للموظفين فقط" },
  dashboardTitle: { fa: "نمای کلی", en: "Overview", ar: "نظرة عامة" },
  ordersTitle: { fa: "سفارش‌ها", en: "Orders", ar: "الطلبات" },
  menuTitle: { fa: "منو", en: "Menu", ar: "القائمة" },
  roomsTitle: { fa: "اتاق‌ها و QR", en: "Rooms & QR", ar: "الغرف ورموز QR" },
  requestsTitle: { fa: "درخواست‌ها", en: "Guest requests", ar: "طلبات الضيوف" },
  feedbackTitle: { fa: "بازخورد مهمانان", en: "Guest feedback", ar: "آراء الضيوف" },
  activeOrders: { fa: "سفارش‌های فعال", en: "Active orders", ar: "الطلبات النشطة" },
  pendingRequests: { fa: "درخواست‌های در انتظار", en: "Pending requests", ar: "الطلبات المعلقة" },
  activeRooms: { fa: "اتاق‌های فعال", en: "Active rooms", ar: "الغرف النشطة" },
  guestRating: { fa: "امتیاز مهمانان", en: "Guest rating", ar: "تقييم الضيوف" },
  incomingOrders: { fa: "سفارش‌های ورودی", en: "Incoming orders", ar: "الطلبات الواردة" },
  noOrdersArrived: { fa: "هنوز سفارشی نرسیده است.", en: "No orders have arrived yet.", ar: "لم يصل أي طلب بعد." },
  attentionToday: { fa: "کارهای امروز", en: "Today's attention list", ar: "قائمة مهام اليوم" },
  goToRequests: { fa: "رفتن به درخواست‌ها", en: "Go to requests", ar: "الانتقال إلى الطلبات" },
  recentOrders: { fa: "سفارش‌های اخیر", en: "Recent orders", ar: "الطلبات الأخيرة" },
  viewAll: { fa: "مشاهده همه", en: "View all", ar: "عرض الكل" },
  searchOrder: { fa: "جست‌وجوی اتاق یا سفارش…", en: "Search room or order…", ar: "ابحث عن غرفة أو طلب…" },
  allStatuses: { fa: "همه وضعیت‌ها", en: "All statuses", ar: "جميع الحالات" },
  refresh: { fa: "به‌روزرسانی", en: "Refresh", ar: "تحديث" },
  pricesToman: { fa: "قیمت‌ها به تومان", en: "Prices shown in Toman", ar: "الأسعار بالتومان" },
  updateOrderStatus: { fa: "تغییر وضعیت سفارش", en: "Update order status", ar: "تحديث حالة الطلب" },
  noOrdersMatch: { fa: "سفارشی با این فیلتر پیدا نشد.", en: "No orders match this view.", ar: "لا توجد طلبات مطابقة." },
  room: { fa: "اتاق", en: "Room", ar: "غرفة" },
  total: { fa: "مجموع", en: "Total", ar: "الإجمالي" },
  payment: { fa: "پرداخت", en: "Payment", ar: "الدفع" },
  orderNumber: { fa: "سفارش", en: "Order", ar: "طلب" },
  deleteCategoryConfirm: { fa: "این دسته حذف شود؟", en: "Delete this category?", ar: "هل تريد حذف هذه الفئة؟" },
  editCategory: { fa: "ویرایش دسته", en: "Edit category", ar: "تعديل الفئة" },
  addCategory: { fa: "افزودن دسته منو", en: "Add a menu category", ar: "إضافة فئة إلى القائمة" },
  persianName: { fa: "نام فارسی", en: "Persian name", ar: "الاسم الفارسي" },
  englishName: { fa: "نام انگلیسی", en: "English name", ar: "الاسم الإنجليزي" },
  arabicName: { fa: "نام عربی", en: "Arabic name", ar: "الاسم العربي" },
  saving: { fa: "در حال ذخیره…", en: "Saving…", ar: "جارٍ الحفظ…" },
  save: { fa: "ذخیره", en: "Save", ar: "حفظ" },
  cancel: { fa: "انصراف", en: "Cancel", ar: "إلغاء" },
  menuEyebrowLine: { fa: "آشپزخانه سپنتا", en: "Sepanta kitchen", ar: "مطبخ سبنتا" },
  addProduct: { fa: "افزودن آیتم منو", en: "Add a menu item", ar: "إضافة عنصر للقائمة" },
  editProduct: { fa: "ویرایش آیتم منو", en: "Edit menu item", ar: "تعديل عنصر القائمة" },
  available: { fa: "موجود", en: "Available", ar: "متوفر" },
  unavailable: { fa: "ناموجود", en: "Unavailable", ar: "غير متوفر" },
  pause: { fa: "توقف موقت", en: "Pause", ar: "إيقاف مؤقت" },
  makeAvailable: { fa: "فعال‌سازی", en: "Make available", ar: "إتاحة" },
  noDescription: { fa: "توضیحی ثبت نشده است.", en: "No description added.", ar: "لم تُضف أي تفاصيل." },
  menuEmpty: { fa: "منوی شما آماده اولین غذاست.", en: "Your menu is ready for its first dish.", ar: "قائمتك جاهزة لطبقها الأول." },
  deleteProductConfirm: { fa: "حذف شود؟", en: "Delete", ar: "هل تريد الحذف؟" },
  edit: { fa: "ویرایش", en: "Edit", ar: "تعديل" },
  delete: { fa: "حذف", en: "Delete", ar: "حذف" },
  category: { fa: "دسته‌بندی", en: "Category", ar: "الفئة" },
  priceToman: { fa: "قیمت به تومان", en: "Price in toman", ar: "السعر بالتومان" },
  persianDesc: { fa: "توضیح فارسی", en: "Persian description", ar: "الوصف بالفارسية" },
  englishDesc: { fa: "توضیح انگلیسی", en: "English description", ar: "الوصف بالإنجليزية" },
  arabicDesc: { fa: "توضیح عربی", en: "Arabic description", ar: "الوصف بالعربية" },
  imageLabel: { fa: "یا نشانی تصویر", en: "Or add image URL", ar: "أو أضف رابط صورة" },
  uploadPhoto: { fa: "بارگذاری عکس", en: "Upload photo", ar: "رفع صورة" },
  uploading: { fa: "در حال بارگذاری…", en: "Uploading…", ar: "جارٍ الرفع…" },
  orImageUrl: { fa: "یا نشانی تصویر را وارد کنید", en: "Or paste an image URL", ar: "أو الصق رابط صورة" },
  productPreview: { fa: "پیش‌نمایش محصول", en: "Product preview", ar: "معاينة المنتج" },
  createProduct: { fa: "افزودن محصول", en: "Add product", ar: "إضافة منتج" },
  chooseImageError: { fa: "یک تصویر JPEG، PNG یا WebP انتخاب کنید.", en: "Choose a JPEG, PNG or WebP image.", ar: "اختر صورة JPEG أو PNG أو WebP." },
  imageTooBig: { fa: "تصویری کوچک‌تر از ۱۰ مگابایت انتخاب کنید.", en: "Choose an image smaller than 10 MB.", ar: "اختر صورة أصغر من 10 ميغابايت." },
  uploadFailed: { fa: "بارگذاری ناموفق بود. نشانی تصویر را دستی وارد کنید.", en: "Upload failed. Add a manual image URL instead.", ar: "فشل الرفع. أضف رابط صورة يدوياً." },
  addMenuCategory: { fa: "افزودن دسته", en: "Add category", ar: "إضافة فئة" },
  roomsCount: { fa: "اتاق", en: "rooms", ar: "غرفة" },
  manageRoomsHint: { fa: "مدیریت دسترسی اتاق‌ها و QR مهمان", en: "Manage room access and guest QR codes", ar: "إدارة وصول الغرف ورموز QR للضيوف" },
  newQr: { fa: "QR جدید", en: "New QR", ar: "رمز QR جديد" },
  pauseRoom: { fa: "توقف اتاق", en: "Pause room", ar: "إيقاف الغرفة" },
  activateRoom: { fa: "فعال‌سازی", en: "Activate", ar: "تفعيل" },
  qrRevokeHint: { fa: "با ساخت QR جدید، کد قبلی این اتاق باطل می‌شود و باید QR چاپ‌شده تعویض شود.", en: "Generating a new QR revokes this room's current code — the printed card must be replaced.", ar: "إنشاء رمز QR جديد يُبطل رمز الغرفة الحالي — يجب استبدال البطاقة المطبوعة." },
  roomQrTitle: { fa: "کد QR اتاق", en: "QR code", ar: "رمز QR" },
  scanHint: { fa: "یک اسکن، تجربه کامل خدمات مهمان را باز می‌کند.", en: "One scan opens the complete guest service experience.", ar: "مسح واحد يفتح تجربة خدمات الضيوف الكاملة." },
  download: { fa: "دانلود", en: "Download", ar: "تنزيل" },
  print: { fa: "چاپ", en: "Print", ar: "طباعة" },
  addGuestRoom: { fa: "افزودن اتاق مهمان", en: "Add a guest room", ar: "إضافة غرفة ضيوف" },
  roomLabel: { fa: "شماره اتاق", en: "Room number", ar: "رقم الغرفة" },
  roomLabelPlaceholder: { fa: "مثلاً ۲۰۴", en: "e.g. 204", ar: "مثلاً 204" },
  createRoomQr: { fa: "ساخت اتاق و QR", en: "Create room & QR", ar: "إنشاء الغرفة ورمز QR" },
  creating: { fa: "در حال ساخت…", en: "Creating…", ar: "جارٍ الإنشاء…" },
  guestRoom: { fa: "اتاق مهمان", en: "Guest room", ar: "غرفة ضيوف" },
  searchRequest: { fa: "جست‌وجوی اتاق یا درخواست…", en: "Search room or request…", ar: "ابحث عن غرفة أو طلب…" },
  requestStatus: { fa: "وضعیت درخواست", en: "Request status", ar: "حالة الطلب" },
  assignedTo: { fa: "مسئول رسیدگی", en: "Assigned to", ar: "مسند إلى" },
  staffMember: { fa: "نام کارمند", en: "Staff member", ar: "اسم الموظف" },
  noRequests: { fa: "درخواستی برای رسیدگی وجود ندارد.", en: "No guest requests to take care of.", ar: "لا توجد طلبات للعناية بها." },
  history: { fa: "تاریخچه", en: "History", ar: "السجل" },
  requestHistoryEmpty: { fa: "هنوز تغییری ثبت نشده است.", en: "No status changes yet.", ar: "لا توجد تغييرات بعد." },
  averageStay: { fa: "میانگین امتیاز اقامت", en: "Average stay rating", ar: "متوسط تقييم الإقامة" },
  restaurant: { fa: "رستوران", en: "Restaurant", ar: "المطعم" },
  cleanliness: { fa: "نظافت", en: "Cleanliness", ar: "النظافة" },
  staffLabel: { fa: "کارکنان", en: "Staff", ar: "الموظفون" },
  guestNotes: { fa: "یادداشت مهمانان", en: "Guest notes", ar: "ملاحظات الضيوف" },
  allRatings: { fa: "همه امتیازها", en: "All ratings", ar: "جميع التقييمات" },
  starsSuffix: { fa: "ستاره", en: "stars", ar: "نجوم" },
  anonymousGuest: { fa: "مهمان ناشناس", en: "Anonymous guest", ar: "ضيف مجهول" },
  noComment: { fa: "نظر مکتوبی ثبت نشده است.", en: "No written comment was shared.", ar: "لم تتم مشاركة أي تعليق مكتوب." },
  stay: { fa: "اقامت", en: "Stay", ar: "الإقامة" },
  dining: { fa: "غذا", en: "Dining", ar: "الطعام" },
  noFeedback: { fa: "بازخورد مهمانان پس از اقامت اینجا نمایش داده می‌شود.", en: "Guest feedback will appear here after a stay.", ar: "ستظهر آراء الضيوف هنا بعد الإقامة." },
  invalidRoomToken: { fa: "این کد اتاق قابل تأیید نیست.", en: "This QR code could not be verified.", ar: "تعذّر التحقق من رمز الغرفة." },
  statusNew: { fa: "جدید", en: "New", ar: "جديد" },
  statusAccepted: { fa: "پذیرفته‌شده", en: "Accepted", ar: "مقبول" },
};

type AdminI18n = {
  lang: Lang;
  t: (key: AdminWordKey) => string;
  fmtDate: (value: string | number | Date) => string;
  fmtDateTime: (value: string | number | Date) => string;
};

// Language lives in a tiny module-level store (persisted in localStorage) so
// page components, the shell and any nested widget all stay in sync — the
// picker in the shell, the tables in the pages, the modals, everything.
const adminLangListeners = new Set<() => void>();
let currentAdminLang: Lang = (typeof localStorage !== "undefined" && (localStorage.getItem("sepanta-language") as Lang)) || "fa";

export function getAdminLang(): Lang { return currentAdminLang; }
export function setAdminLangGlobal(lang: Lang): void {
  currentAdminLang = lang;
  try { localStorage.setItem("sepanta-language", lang); } catch {}
  adminLangListeners.forEach((listener) => listener());
}
function subscribeAdminLang(listener: () => void): () => void {
  adminLangListeners.add(listener);
  return () => adminLangListeners.delete(listener);
}
function useAdminLang(): Lang {
  return useSyncExternalStore(subscribeAdminLang, getAdminLang, getAdminLang);
}

function useAdminLocale(lang: Lang): AdminI18n {
  return useMemo(() => {
    const t = (key: AdminWordKey) => adminWords[key][lang];
    const localeTag = lang === "fa" ? "fa-IR" : lang === "ar" ? "ar" : "en-GB";
    return {
      lang,
      t,
      fmtDate: (value) =>
        new Intl.DateTimeFormat(localeTag, { dateStyle: "medium" }).format(new Date(value)),
      fmtDateTime: (value) =>
        new Intl.DateTimeFormat(localeTag, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)),
    };
  }, [lang]);
}

function useAdminI18n(): AdminI18n {
  return useAdminLocale(useAdminLang());
}

const navItems = [["/admin", "dashboard", Activity], ["/admin/orders", "orders", ShoppingBag], ["/admin/menu", "menuAdmin", Utensils], ["/admin/rooms", "rooms", BedDouble], ["/admin/requests", "requests", ConciergeBell], ["/admin/feedback", "feedbackAdmin", MessageSquareText]] as const;

function AdminGate({ children }: { children: React.ReactNode }) {
  const iLang = useAdminLang();
  const i18n = useAdminLocale(iLang);
  const session = API.useGetAdminSession(); const { isSignedIn, isLoaded } = useUser(); const bootstrap = API.useBootstrapAdmin(); const qc = useQueryClient();
  // Don't hang on a dead Clerk: if the session check already answered (ok or error), render.
  const clerkPending = !isLoaded && !(import.meta.env.DEV && import.meta.env.VITE_LOCAL_ADMIN_DEMO === "1") && !session.isError && !session.data;
  if (session.isLoading || clerkPending) return <div className="ad-loading"><div className="skeleton sk-line" /><div className="skeleton sk-hero" /></div>;
  if (session.data) return <>{children}</>;
  return <div className="ad-auth" dir={dir(iLang)}>
    <div className="ad-auth-brand">
      <Brand />
      <span className="ad-auth-secure"><ShieldCheck size={14} /> {i18n.t("protectedPortal")}</span>
    </div>
    <div className="ad-auth-card">
      <div className="ad-auth-ic"><ShieldCheck size={22} /></div>
      <p className="eyebrow">SEPANTA · {i18n.t("staffOnly").toUpperCase()}</p>
      <h1>{isSignedIn ? i18n.t("oneLastStep") : i18n.t("teamSignIn")}</h1>
      <p>{isSignedIn ? i18n.t("noSession") : i18n.t("signInBody")}</p>
      {isSignedIn
        ? <Button testId="button-bootstrap-admin" disabled={bootstrap.isPending} onClick={() => bootstrap.mutate(undefined, { onSuccess: () => qc.invalidateQueries({ queryKey: API.getGetAdminSessionQueryKey() }) })}>{bootstrap.isPending ? i18n.t("checkingAccess") : words[iLang].bootstrap}<ArrowRight size={16} className="flip-x" /></Button>
        : <Link className="sp-btn sp-btn-primary" style={{ width: "100%", marginTop: 18, justifyContent: "center" }} href="/sign-in">{words[iLang].signIn}<ArrowRight size={16} className="flip-x" /></Link>}
      {(session.isError || bootstrap.isError) && <p className="error-message" data-testid="status-admin-auth">{isSignedIn ? errText(bootstrap.error) : i18n.t("signInContinue")}</p>}
    </div>
    <p className="ad-auth-foot">{i18n.t("guestAlwaysOpen")}</p>
  </div>;
}

function AdminShell({ children, titleKey }: { children: React.ReactNode; titleKey: "dashboard" | "orders" | "menuAdmin" | "rooms" | "requests" | "feedbackAdmin" }) {
  const [location] = useLocation(), [mobile, setMobile] = useState(false), { user } = useUser();
  const adminLang = useAdminLang();
  const i18n = useAdminLocale(adminLang);
  const sendLang = (l: Lang) => setAdminLangGlobal(l);
  useEffect(() => {
    document.documentElement.lang = adminLang;
    document.documentElement.dir = dir(adminLang);
    return () => { document.documentElement.lang = "en"; document.documentElement.dir = "ltr" };
  }, [adminLang]);
  const titleMap: { [k in "dashboard" | "orders" | "menuAdmin" | "rooms" | "requests" | "feedbackAdmin"]: AdminWordKey } = { dashboard: "dashboardTitle", orders: "ordersTitle", menuAdmin: "menuTitle", rooms: "roomsTitle", requests: "requestsTitle", feedbackAdmin: "feedbackTitle" };
  const subMap: { [k in "dashboard" | "orders" | "menuAdmin" | "rooms" | "requests" | "feedbackAdmin"]: AdminWordKey } = { dashboard: "overviewSub", orders: "ordersSub", menuAdmin: "menuSub", rooms: "roomsSub", requests: "requestsSub", feedbackAdmin: "feedbackSub" };
  const localeTitle = i18n.t(titleMap[titleKey]);
  const localeSub = i18n.t(subMap[titleKey]);
  return <div className="ad-shell" dir={dir(adminLang)}>
    <aside className={`ad-side ${mobile ? "open" : ""}`}>
      <div className="ad-brand">
        <span className="sp-brand-mark"><Hotel size={17} /></span>
        <div><b>Sepanta</b><small>HOTEL CONSOLE</small></div>
      </div>
      <div className="ad-live"><span className="dot-live" /> {i18n.t("operationsLive")}</div>
      <nav className="ad-nav">
        <div className="ad-nav-label">{i18n.t("workspace")}</div>
        {navItems.map(([path, key, Icon]) => <Link href={path} key={path} onClick={() => setMobile(false)} className={location === path ? "active" : ""} data-testid={`nav-${key}`}><Icon size={17} /><span>{words[adminLang][key]}</span>{key === "orders" && <span className="dot-live" style={{ marginInlineStart: "auto" }} />}</Link>)}
      </nav>
      <div className="ad-staff">
        <span className="ad-avatar">{user?.firstName?.[0] || "S"}</span>
        <div><b>{user?.fullName || i18n.t("staffFallback")}</b><small>{user?.primaryEmailAddress?.emailAddress || i18n.t("staffAccount")}</small></div>
        <LogoutControl />
      </div>
    </aside>
    <div className="ad-content">
      <header className="ad-topbar">
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button className="ad-burger" onClick={() => setMobile(!mobile)} aria-label={i18n.t("openNavigation")} data-testid="button-mobile-navigation"><MenuIcon size={19} /></button>
          <div className="ad-crumb">Sepanta <ArrowRight size={11} className="flip-x" /> <span>{localeTitle}</span></div>
        </div>
        <div className="ad-topbar-actions">
          <LanguagePicker lang={adminLang} setLang={sendLang} variant="admin" />
          <span className="ad-live" style={{ margin: 0 }}><span className="dot-live" /> {i18n.t("shiftLive")}</span>
        </div>
      </header>
      <ToastHost />
      <ConfirmHost />
      <main className="ad-main">
        <motion.div key={location} className="ad-page-in" {...pageMotion}>
          <div className="ad-phead">
            <div>
              <p className="eyebrow">{i18n.t("hotelOperations").toUpperCase()}</p>
              <h1 className="sp-display">{localeTitle}</h1>
              <p>{localeSub}</p>
            </div>
            <div className="ad-phead-date"><span>SEPANTA HOTEL</span><small>{i18n.t("hospitalityDetail")}</small></div>
          </div>
          {children}
        </motion.div>
      </main>
    </div>
  </div>;
}

function LogoutControl() { const { signOut } = useClerk(); const { t } = useAdminI18n(); return <button className="ad-logout" onClick={() => signOut({ redirectUrl: basePath || "/" })} title={words.en.signOut} data-testid="button-sign-out"><LogOut size={16} /></button>; }

function Dashboard() {
  const { t, fmtDateTime, lang } = useAdminI18n();
  const q = API.useGetAdminDashboard({ query: { refetchInterval: 12000 } });
  const metrics = [
    { label: t("activeOrders"), value: q.data?.activeOrders, icon: <Utensils size={17} />, href: "/admin/orders" },
    { label: t("pendingRequests"), value: q.data?.pendingRequests, icon: <ConciergeBell size={17} />, href: "/admin/requests" },
    { label: t("activeRooms"), value: q.data?.activeRooms, icon: <BedDouble size={17} />, href: "/admin/rooms" },
    { label: t("guestRating"), value: q.data?.averageRating?.toFixed(1), icon: <Star size={17} />, href: "/admin/feedback" },
  ];
  return <AdminShell titleKey="dashboard">{q.isLoading
    ? <div className="ad-stats">{metrics.map((m, i) => <div className="skeleton metric-skeleton" key={i} />)}</div>
    : q.isError ? <ErrorInline message={errText(q.error)} retry={() => q.refetch()} /> : <>
      <div className="ad-stats">
        {metrics.map((m, i) => <Link className="ad-stat" key={m.label} href={m.href} data-testid={`metric-${i}`}><span className="ad-stat-icon">{m.icon}</span><small>{m.label}</small><b>{m.value ?? "—"}</b></Link>)}
      </div>
      <div className="ad-dash-grid">
        <div className="ad-card">
          <div className="ad-card-head"><h2>{t("incomingOrders")}</h2><Link href="/admin/orders" className="text-link">{t("viewAll")}<ArrowLeft size={14} className="flip-x" /></Link></div>
          <div className="ad-list">
            {q.data?.recentOrders?.map(o => <article className="ad-row" key={o.id} data-testid={`recent-order-${o.id}`}>
              <span className="ad-ic"><Utensils size={16} /></span>
              <div className="ad-row-main"><b>{t("room")} {o.roomLabel}</b><small>{fmtDateTime(o.createdAt)}</small></div>
              <div className="ad-row-money"><b>{money(o.totalCents, lang)}</b></div>
              <AdminStatusTag status={o.status} />
            </article>)}
            {!q.data?.recentOrders?.length && <Empty message={t("noOrdersArrived")} />}
          </div>
        </div>
        <div className="ad-dash-side">
          <div className="ad-note-card">
            <span className="ad-note-ic"><ConciergeBell size={21} /></span>
            <h2>{t("attentionToday")}</h2>
            <p>{t("teamReady")}</p>
            <Link href="/admin/requests" className="ad-note-link">{t("goToRequests")}<ArrowRight size={15} className="flip-x" /></Link>
            <div className="ad-note-stat"><b>{q.data?.pendingRequests ?? 0}</b><span>{t("pendingRequests")}</span></div>
          </div>
        </div>
      </div>
    </>}</AdminShell>;
}

function OrdersPage() {
  const { t, fmtDateTime, lang } = useAdminI18n();
  const [filter, setFilter] = useState(""), [search, setSearch] = useState("");
  // Fetch once, filter locally — so the status chips can show live counts.
  const params = useMemo(() => ({ search: search || undefined }), [search]);
  const q = API.useGetAdminOrders(params, { query: { queryKey: API.getGetAdminOrdersQueryKey(params), refetchInterval: 10000 } });
  const update = API.useUpdateAdminOrder(), qc = useQueryClient();
  const change = (id: string, status: string) => update.mutate({ id, data: { status: status as "accepted" } }, { onSuccess: () => { qc.invalidateQueries({ queryKey: API.getGetAdminOrdersQueryKey(params) }); qc.invalidateQueries({ queryKey: API.getGetAdminDashboardQueryKey() }); toastBus.push(lang === "fa" ? "وضعیت سفارش به‌روزرسانی شد" : lang === "ar" ? "تم تحديث حالة الطلب" : "Order status updated", "success") } });
  const statuses = ["", "new", "accepted", "preparing", "ready", "delivered", "cancelled"];
  const all = q.data || [];
  const counts = useMemo(() => { const c: Record<string, number> = {}; all.forEach(o => { c[o.status] = (c[o.status] || 0) + 1 }); return c }, [all]);
  const list = filter ? all.filter(o => o.status === filter) : all;
  return <AdminShell titleKey="orders">
    <div className="ad-toolbar">
      <div className="ad-search"><Search size={16} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder={t("searchOrder")} data-testid="input-orders-search" /></div>
      <Button kind="soft" testId="button-refresh-orders" onClick={() => q.refetch()}><RefreshCw size={15} />{t("refresh")}</Button>
    </div>
    <div className="ad-chips">
      {statuses.map(s => <button key={s} className={filter === s ? "active" : ""} onClick={() => setFilter(s)} data-testid={`chip-orders-${s || "all"}`}>{s ? displayStatus(s, lang) : t("allStatuses")}<span>{s ? counts[s] || 0 : all.length}</span></button>)}
    </div>
    {q.isLoading ? <SkeletonCards /> : q.isError ? <ErrorInline message={errText(q.error)} retry={() => q.refetch()} /> :
      <div className="ad-card">
        <div className="ad-card-head"><h2>{t("incomingOrders")}<span className="count">{list.length}</span></h2><span>{t("pricesToman")}</span></div>
        {list.length ? <div className="ad-list">{list.map(o => <article className="ad-row" key={o.id} data-testid={`row-order-${o.id}`}>
          <span className="ad-ic"><Utensils size={16} /></span>
          <div className="ad-row-main"><b>{t("room")} {o.roomLabel}</b><small>#{o.id.slice(-7).toUpperCase()} · {fmtDateTime(o.createdAt)}</small></div>
          <div className="ad-row-items">{o.items.map((i, j) => <span key={j}>{i.quantity} × {tr(i.name, lang)}{i.notes && <small> · {i.notes}</small>}</span>)}</div>
          <div className="ad-row-money"><b>{money(o.totalCents, lang)}</b><small>{t("payment")}: {paymentLabel(o.paymentStatus, lang)}</small></div>
          <AdminStatusTag status={o.status} />
          <div className="ad-row-actions">
            {primaryNext(o.status) && <button className="ad-next" onClick={() => change(o.id, primaryNext(o.status)!)} data-testid={`button-next-order-${o.id}`}>{displayStatus(primaryNext(o.status)!, lang)}<ArrowLeft size={14} className="flip-x" /></button>}
            {(nextStatus[o.status]?.length ?? 0) > 1 && <select aria-label={t("updateOrderStatus")} value="" onChange={e => e.target.value && change(o.id, e.target.value)} data-testid={`select-order-status-${o.id}`}><option value="" disabled>•••</option>{nextStatus[o.status].map(x => <option key={x.to} value={x.to}>{displayStatus(x.to, lang)}</option>)}</select>}
          </div>
        </article>)}</div>
          : <Empty message={t("noOrdersMatch")} />}
      </div>}
  </AdminShell>;
}

function ToastHost() {
  const [items, setItems] = useState<ToastMsg[]>([]);
  useEffect(() => toastBus.subscribe(t => {
    setItems(cur => [...cur, t].slice(-3));
    window.setTimeout(() => setItems(cur => cur.filter(x => x.id !== t.id)), 6000);
  }), []);
  if (!items.length) return null;
  return <div className="ad-toasts" role="status" aria-live="polite">{items.map(t =>
    <div key={t.id} className={`ad-toast ${t.tone === "error" ? "err" : ""}`}>
      <span>{t.text}</span>
      <button onClick={() => setItems(cur => cur.filter(x => x.id !== t.id))} aria-label="Dismiss"><X size={15} /></button>
    </div>)}</div>;
}

function Modal({ title, close, children }: { title: string; close: () => void; children: React.ReactNode }) {
  const { t } = useAdminI18n();
  return <div className="ad-shade" onMouseDown={e => { if (e.target === e.currentTarget) close() }}><section className="ad-modal" role="dialog" aria-modal="true">
    <header className="ad-modal-head"><div><p className="eyebrow">SEPANTA MANAGEMENT</p><h2 className="sp-display">{title}</h2></div><button onClick={close} aria-label={t("cancel")}><X size={17} /></button></header>
    {children}
  </section></div>;
}

function ConfirmHost() {
  const { t, lang } = useAdminI18n();
  const [req, setReq] = useState<(ConfirmReq & { resolve: (v: boolean) => void }) | null>(null);
  useEffect(() => {
    const l = (r: ConfirmReq & { resolve: (v: boolean) => void }) => setReq(r);
    confirmBus.listeners.add(l);
    return () => { confirmBus.listeners.delete(l) };
  }, []);
  const close = (v: boolean) => { req?.resolve(v); setReq(null) };
  if (!req) return null;
  return <div className="ad-shade" onMouseDown={e => { if (e.target === e.currentTarget) close(false) }}><section className="ad-modal ad-confirm" role="dialog" aria-modal="true">
    <header className="ad-modal-head"><div><p className="eyebrow">SEPANTA MANAGEMENT</p><h2 className="sp-display">{req.title}</h2></div><button onClick={() => close(false)} aria-label={t("cancel")}><X size={17} /></button></header>
    <p className="ad-confirm-body">{req.body}</p>
    <div className="ad-modal-actions">
      <Button kind="soft" testId="button-confirm-cancel" onClick={() => close(false)}>{t("cancel")}</Button>
      <Button kind={req.tone === "danger" ? "danger" : "primary"} testId="button-confirm-yes" onClick={() => close(true)}>{req.confirmLabel || (lang === "fa" ? "تایید" : lang === "ar" ? "تأكيد" : "Confirm")}</Button>
    </div>
  </section></div>;
}

const requestTypeLabels: Record<string, Record<Lang, string>> = {
  housekeeping: { fa: "نظافت اتاق", en: "Housekeeping", ar: "تنظيف الغرفة" },
  towels: { fa: "حوله تمیز", en: "Fresh towels", ar: "مناشف نظيفة" },
  pillows: { fa: "بالش اضافه", en: "Extra pillows", ar: "وسائد إضافية" },
  blankets: { fa: "پتو", en: "Blanket", ar: "بطانية" },
  cleaning: { fa: "نظافت عمومی", en: "Cleaning", ar: "تنظيف" },
  maintenance: { fa: "تعمیرات", en: "Maintenance", ar: "صيانة" },
  custom: { fa: "درخواست سفارشی", en: "Custom request", ar: "طلب مخصص" },
};
function displayRequestType(type: string, lang: Lang) { return requestTypeLabels[type]?.[lang] || type.replaceAll("_", " ") }
// Mirrors the server guard in hotelAdmin.ts — the UI must never offer an illegal move.
const nextStatus: Record<string, { to: string }[]> = {
  new: [{ to: "accepted" }, { to: "cancelled" }],
  accepted: [{ to: "preparing" }, { to: "cancelled" }],
  preparing: [{ to: "ready" }, { to: "cancelled" }],
  ready: [{ to: "delivered" }, { to: "cancelled" }],
  delivered: [],
  cancelled: [],
};
const primaryNext = (status: string) => nextStatus[status]?.[0]?.to ?? null;
function paymentLabel(status: string, lang: Lang) { const labels: Record<string, Record<Lang, string>> = { pay_at_hotel_pending: { fa: "پرداخت در محل — در انتظار", en: "Pay at hotel — pending", ar: "الدفع في الفندق — معلّق" }, charged_to_room: { fa: "به حساب اتاق", en: "Charged to room", ar: "على حساب الغرفة" }, paid: { fa: "پرداخت‌شده", en: "Paid", ar: "مدفوع" }, refunded: { fa: "بازگشت داده‌شده", en: "Refunded", ar: "مسترد" } }; return labels[status]?.[lang] || status.replaceAll("_", " ") }
function displayStatus(status: string, lang: Lang) { const labels: Record<string, Record<Lang, string>> = { new: { fa: "جدید", en: "New", ar: "جديد" }, accepted: { fa: "پذیرفته‌شده", en: "Accepted", ar: "مقبول" }, preparing: { fa: "در حال آماده‌سازی", en: "Preparing", ar: "قيد التحضير" }, ready: { fa: "آماده", en: "Ready", ar: "جاهز" }, delivered: { fa: "سرو شد", en: "Served", ar: "تم التقديم" }, cancelled: { fa: "لغوشده", en: "Cancelled", ar: "ملغي" }, assigned: { fa: "ارجاع‌شده", en: "Assigned", ar: "تم الإسناد" }, in_progress: { fa: "در حال رسیدگی", en: "In progress", ar: "قيد التنفيذ" }, completed: { fa: "تکمیل‌شده", en: "Completed", ar: "مكتمل" } }; return labels[status]?.[lang] || status.replaceAll("_", " ") }
function SkeletonCards() { return <div className="ad-stats">{[1, 2, 3, 4].map(n => <div className="skeleton metric-skeleton" key={n} />)}</div> }
function AdminStatusTag({ status }: { status: string }) { const { lang } = useAdminI18n(); return <span className={`ad-status s-${status}`}>{displayStatus(status, lang)}</span> }
function adminLangFromStorage(): Lang { return getAdminLang() }

function MenuPage() {
  const { t, lang } = useAdminI18n();
  const categories = API.useGetAdminCategories(), products = API.useGetAdminProducts();
  const createCat = API.useCreateAdminCategory(), updateCat = API.useUpdateAdminCategory(), deleteCat = API.useDeleteAdminCategory();
  const createProduct = API.useCreateAdminProduct(), updateProduct = API.useUpdateAdminProduct(), deleteProduct = API.useDeleteAdminProduct(), upload = API.useRequestUploadUrl();
  const qc = useQueryClient(); const [catModal, setCatModal] = useState(false), [editing, setEditing] = useState<MenuProduct | null>(null), [showProduct, setShowProduct] = useState(false), [selectedCat, setSelectedCat] = useState("");
  const [catFa, setCatFa] = useState(""), [catEn, setCatEn] = useState(""), [catAr, setCatAr] = useState(""), [catEditing, setCatEditing] = useState<MenuCategory | null>(null);
  const [form, setForm] = useState({ categoryId: "", fa: "", en: "", ar: "", descFa: "", descEn: "", descAr: "", price: "", imageUrl: "", available: true });
  const [uploading, setUploading] = useState(false), [uploadError, setUploadError] = useState("");
  const invalidate = () => { qc.invalidateQueries({ queryKey: API.getGetAdminCategoriesQueryKey() }); qc.invalidateQueries({ queryKey: API.getGetAdminProductsQueryKey() }); qc.invalidateQueries({ queryKey: API.getGetMenuQueryKey() }) };
  const saveCat = (e: React.FormEvent) => { e.preventDefault(); const data = { name: { fa: catFa, en: catEn, ar: catAr }, sortOrder: catEditing?.sortOrder ?? 0 }; const done = () => { invalidate(); setCatModal(false); setCatEditing(null); setCatFa(""); setCatEn(""); setCatAr("") }; if (catEditing) updateCat.mutate({ id: catEditing.id, data }, { onSuccess: done }); else createCat.mutate({ data }, { onSuccess: done }) };
  const openEditCat = (c: MenuCategory) => { setCatEditing(c); setCatFa(c.name.fa); setCatEn(c.name.en); setCatAr(c.name.ar); setCatModal(true) };
  const openProduct = () => { setEditing(null); const first = categories.data?.[0]?.id || ""; setForm({ categoryId: first, fa: "", en: "", ar: "", descFa: "", descEn: "", descAr: "", price: "", imageUrl: "", available: true }); setUploadError(""); setShowProduct(true) };
  const openEdit = (p: MenuProduct) => { setEditing(p); setUploadError(""); setForm({ categoryId: p.categoryId, fa: p.name.fa, en: p.name.en, ar: p.name.ar, descFa: p.description.fa, descEn: p.description.en, descAr: p.description.ar, price: String(Math.round(p.priceCents / 100)), imageUrl: p.imageUrl || "", available: p.available }); setShowProduct(true) };
  const saveProduct = (e: React.FormEvent) => { e.preventDefault(); const data = { categoryId: form.categoryId, name: { fa: form.fa, en: form.en, ar: form.ar }, description: { fa: form.descFa, en: form.descEn, ar: form.descAr }, priceCents: Math.max(0, Math.round(Number(form.price || 0) * 100)), available: form.available, imageUrl: form.imageUrl || null }; const success = () => { invalidate(); setShowProduct(false) }; if (editing) updateProduct.mutate({ id: editing.id, data }, { onSuccess: success }); else createProduct.mutate({ data }, { onSuccess: success }) };
  const uploadImage = (file: File) => { setUploadError(""); if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) { setUploadError(t("chooseImageError")); return } if (file.size > 10 * 1024 * 1024) { setUploadError(t("imageTooBig")); return } setUploading(true); upload.mutate({ data: { name: file.name, size: file.size, contentType: file.type as "image/jpeg" } }, { onSuccess: async (v) => { try { await fetch(v.uploadURL, { method: "PUT", headers: { "Content-Type": file.type }, body: file }); setForm(f => ({ ...f, imageUrl: v.objectPath })) } catch { setUploadError(t("uploadFailed")) } finally { setUploading(false) } }, onError: () => { setUploadError(t("uploadFailed")); setUploading(false) } }) };
  const items = products.data || []; const cats = categories.data || [];
  return <AdminShell titleKey="menuAdmin">
    <div className="ad-toolbar" style={{ justifyContent: "space-between" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}><p className="eyebrow">{t("menuEyebrowLine").toUpperCase()}</p></div>
      <div className="ad-row-actions" style={{ margin: 0 }}>
        <Button kind="soft" testId="button-add-category" onClick={() => { setCatEditing(null); setCatFa(""); setCatEn(""); setCatAr(""); setCatModal(true) }}><Plus size={15} />{t("addMenuCategory")}</Button>
        <Button testId="button-add-product" onClick={openProduct}><Plus size={15} />{t("addProduct")}</Button>
      </div>
    </div>
    <div className="ad-catbar category-strip">
      {cats.map(c => <button key={c.id} className={selectedCat === c.id ? "active" : ""} onClick={() => setSelectedCat(selectedCat === c.id ? "" : c.id)} data-testid={`filter-category-${c.id}`}>{tr(c.name, lang)}<span>{items.filter(p => p.categoryId === c.id).length}</span></button>)}
    </div>
    <div className="ad-catmanage category-manage">
      {cats.map(c => <span key={c.id} data-testid={`category-${c.id}`}>{tr(c.name, lang)}<button onClick={() => openEditCat(c)} data-testid={`button-edit-category-${c.id}`}>{t("edit")}</button><button className="del delete-action" onClick={() => confirmBus.request({ title: `${t("delete")} · ${tr(c.name, lang)}`, body: t("deleteCategoryConfirm"), confirmLabel: t("delete"), tone: "danger" }).then(ok => ok && deleteCat.mutate({ id: c.id }, { onSuccess: invalidate }))} data-testid={`button-delete-category-${c.id}`}>{t("delete")}</button></span>)}
    </div>
    {categories.isLoading || products.isLoading ? <SkeletonCards /> : categories.isError || products.isError ? <ErrorInline message={errText(categories.error || products.error)} retry={() => { categories.refetch(); products.refetch() }} /> :
      <div className="ad-prods admin-product-grid">
        {items.filter(p => !selectedCat || p.categoryId === selectedCat).map(p => <article className="ad-prod admin-product" key={p.id} data-testid={`admin-product-${p.id}`}>
          <div className="ad-prod-img admin-product-image">
            {p.imageUrl ? <img src={storageSrc(p.imageUrl)} alt={p.name.en} /> : <div className="food-art"><div className="food-plate" /></div>}
            <span className={`ad-status ${p.available ? "s-ready" : "s-cancelled"}`}>{p.available ? t("available") : t("unavailable")}</span>
          </div>
          <div className="ad-prod-body admin-product-info">
            <div className="names"><b>{tr(p.name, lang) || p.name.en}</b><small>{lang === "en" ? `${p.name.fa} · ${p.name.ar}` : lang === "ar" ? `${p.name.fa} · ${p.name.en}` : `${p.name.en} · ${p.name.ar}`}</small></div>
            <span className="price">{money(p.priceCents, lang)}</span>
            <p>{tr(p.description, lang) || p.description.en || t("noDescription")}</p>
            <div className="ad-prod-actions card-actions">
              <button onClick={() => openEdit(p)} data-testid={`button-edit-product-${p.id}`}><Settings size={13} />{t("edit")}</button>
              <button className="del delete-action" onClick={() => confirmBus.request({ title: `${t("delete")} · ${tr(p.name, lang)}`, body: t("deleteProductConfirm"), confirmLabel: t("delete"), tone: "danger" }).then(ok => ok && deleteProduct.mutate({ id: p.id }, { onSuccess: invalidate }))} data-testid={`button-delete-product-${p.id}`}><X size={13} />{t("delete")}</button>
              <button className="availability-action" onClick={() => updateProduct.mutate({ id: p.id, data: { categoryId: p.categoryId, name: p.name, description: p.description, priceCents: p.priceCents, available: !p.available, imageUrl: p.imageUrl } }, { onSuccess: invalidate })} data-testid={`button-toggle-product-${p.id}`}>{p.available ? t("pause") : t("makeAvailable")}</button>
            </div>
          </div>
        </article>)}
        {!items.length && <Empty message={t("menuEmpty")} />}
      </div>}
    {catModal && <Modal title={catEditing ? t("editCategory") : t("addCategory")} close={() => setCatModal(false)}><form className="frm form-stack" onSubmit={saveCat}><Input label={t("persianName")} value={catFa} onChange={setCatFa} testId="input-category-fa" required /><Input label={t("englishName")} value={catEn} onChange={setCatEn} testId="input-category-en" required /><Input label={t("arabicName")} value={catAr} onChange={setCatAr} testId="input-category-ar" required /><div className="ad-modal-actions modal-actions"><Button kind="soft" testId="button-cancel-category" onClick={() => setCatModal(false)}>{t("cancel")}</Button><Button testId="button-save-category" type="submit" disabled={createCat.isPending || updateCat.isPending}>{createCat.isPending || updateCat.isPending ? t("saving") : t("save")}</Button></div></form></Modal>}
    {showProduct && <Modal title={editing ? t("editProduct") : t("addProduct")} close={() => setShowProduct(false)}><form className="frm form-stack product-form" onSubmit={saveProduct}><label className="field"><span>{t("category")}</span><select value={form.categoryId} onChange={e => setForm({ ...form, categoryId: e.target.value })} required data-testid="select-product-category">{cats.map(c => <option key={c.id} value={c.id}>{tr(c.name, lang)}</option>)}</select></label><div className="frm-tri translation-fields"><Input label={t("persianName")} value={form.fa} onChange={v => setForm({ ...form, fa: v })} testId="input-product-fa" required /><Input label={t("englishName")} value={form.en} onChange={v => setForm({ ...form, en: v })} testId="input-product-en" required /><Input label={t("arabicName")} value={form.ar} onChange={v => setForm({ ...form, ar: v })} testId="input-product-ar" required /></div><div className="frm-tri translation-fields"><Input label={t("persianDesc")} value={form.descFa} onChange={v => setForm({ ...form, descFa: v })} testId="input-description-fa" /><Input label={t("englishDesc")} value={form.descEn} onChange={v => setForm({ ...form, descEn: v })} testId="input-description-en" /><Input label={t("arabicDesc")} value={form.descAr} onChange={v => setForm({ ...form, descAr: v })} testId="input-description-ar" /></div><div className="frm-row"><Input label={t("priceToman")} type="number" value={form.price} onChange={v => setForm({ ...form, price: v })} testId="input-product-price" required /><label className="check-field availability-check"><input type="checkbox" checked={form.available} onChange={e => setForm({ ...form, available: e.target.checked })} data-testid="input-product-available" />{t("available")}</label></div><div className="upload-box"><label className="upload-btn upload-button">{uploading ? t("uploading") : t("uploadPhoto")}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => { const f = e.target.files?.[0]; if (f) uploadImage(f) }} hidden /></label><Input label={t("imageLabel")} value={form.imageUrl} onChange={v => setForm({ ...form, imageUrl: v })} testId="input-product-image-url" />{uploadError && <p className="upload-error" role="alert" data-testid="status-upload-error">{uploadError}</p>}{form.imageUrl && <div className="upload-preview"><img src={storageSrc(form.imageUrl)} alt={t("productPreview")} /></div>}</div><div className="ad-modal-actions modal-actions"><Button kind="soft" testId="button-cancel-product" onClick={() => setShowProduct(false)}>{t("cancel")}</Button><Button testId="button-save-product" type="submit" disabled={createProduct.isPending || updateProduct.isPending}>{createProduct.isPending || updateProduct.isPending ? t("saving") : editing ? t("save") : t("createProduct")}</Button></div></form></Modal>}
  </AdminShell>;
}

function RoomsPage() {
  const { t, lang } = useAdminI18n();
  const q = API.useGetAdminRooms(), create = API.useCreateAdminRoom(), update = API.useUpdateAdminRoom(), qr = API.useRegenerateRoomQr(); const qc = useQueryClient();
  const [label, setLabel] = useState(""), [modal, setModal] = useState(false), [recentQr, setRecentQr] = useState<{ url: string; label: string } | null>(null);
  const [renameRoom, setRenameRoom] = useState<HotelRoom | null>(null), [renameLabel, setRenameLabel] = useState("");
  const reload = () => { qc.invalidateQueries({ queryKey: API.getGetAdminRoomsQueryKey() }); qc.invalidateQueries({ queryKey: API.getGetAdminDashboardQueryKey() }) };
  const add = () => create.mutate({ data: { label, active: true } }, { onSuccess: (v) => { reload(); setRecentQr({ url: v.qrUrl, label: v.room.label }); setLabel(""); setModal(false) } });
  const regenerate = (r: HotelRoom) => confirmBus.request({ title: `${t("newQr")} · ${r.label.replace(/^DEMO\s*[·•]\s*/i, "")}`, body: t("qrRevokeHint"), confirmLabel: t("newQr") }).then(ok => { if (ok) qr.mutate({ id: r.id }, { onSuccess: v => { reload(); setRecentQr({ url: v.qrUrl, label: v.room.label }) } }) });
  const downloadQr = () => { const svg = document.getElementById("room-qr-svg"); if (!svg || !recentQr) return; const blob = new Blob([svg.outerHTML], { type: "image/svg+xml;charset=utf-8" }); const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = `sepanta-room-${recentQr.label.replace(/[^a-z0-9-]/gi, "-")}.svg`; a.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000) };
  const printQr = () => { if (!recentQr) return; const svg = document.getElementById("room-qr-svg")?.outerHTML; if (!svg) return; const w = window.open("", "_blank", "width=600,height=700"); if (!w) return; const safeLabel = recentQr.label.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] || "")); w.document.write(`<html><head><title>Sepanta room QR</title></head><body style="font-family:sans-serif;text-align:center;padding:48px"><h1>SEPANTA HOTEL</h1><p>Scan for guest services · Room ${safeLabel}</p>${svg}</body></html>`); w.document.close(); w.focus(); w.print() };
  return <AdminShell titleKey="rooms">
    <div className="ad-toolbar" style={{ justifyContent: "space-between" }}>
      <b style={{ fontSize: 14 }}>{q.data?.length || 0} {t("roomsCount")} <span style={{ color: "var(--ink-mute)", fontWeight: 600 }}>· {t("manageRoomsHint")}</span></b>
      <Button testId="button-create-room" onClick={() => setModal(true)}><Plus size={15} />{words[lang].addRoom}</Button>
    </div>
    <p className="ad-toolbar-note">{t("qrRevokeHint")}</p>
    {q.isLoading ? <SkeletonCards /> : q.isError ? <ErrorInline message={errText(q.error)} retry={() => q.refetch()} /> :
      <div className="ad-rooms room-grid">
        {q.data?.map(r => <article className="ad-room room-card" key={r.id} data-testid={`card-room-${r.id}`}>
          <div className="ad-room-top"><span className="ad-room-ic"><BedDouble size={19} /></span><span className={`ad-status ${r.active ? "s-ready" : "s-cancelled"}`}>{r.active ? (lang === "fa" ? "فعال" : lang === "ar" ? "نشط" : "Active") : (lang === "fa" ? "غیرفعال" : lang === "ar" ? "متوقف" : "Paused")}</span></div>
          <div><p className="lbl">{t("guestRoom").toUpperCase()}</p><h2>{r.label.replace(/^DEMO\s*[·•]\s*/i, "")}</h2></div>
          <div className="ad-room-actions room-card-actions">
            <Button kind="quiet" testId={`button-rename-room-${r.id}`} onClick={() => { setRenameRoom(r); setRenameLabel(r.label.replace(/^DEMO\s*[·•]\s*/i, "")) }}><Settings size={14} />{t("edit")}</Button>
            <Button kind="soft" testId={`button-regenerate-qr-${r.id}`} disabled={qr.isPending} onClick={() => regenerate(r)}><RefreshCw size={14} />{t("newQr")}</Button>
            <Button kind="quiet" testId={`button-toggle-room-${r.id}`} onClick={() => update.mutate({ id: r.id, data: { label: r.label, active: !r.active } }, { onSuccess: reload })}>{r.active ? t("pauseRoom") : t("activateRoom")}</Button>
          </div>
        </article>)}
      </div>}
    {modal && <Modal title={t("addGuestRoom")} close={() => setModal(false)}><div className="frm form-stack"><Input label={words[lang].roomLabel} value={label} onChange={setLabel} placeholder={t("roomLabelPlaceholder")} testId="input-room-label" required /><div className="ad-modal-actions modal-actions"><Button kind="soft" testId="button-cancel-room" onClick={() => setModal(false)}>{t("cancel")}</Button><Button testId="button-save-room" disabled={create.isPending || !label.trim()} onClick={add}>{create.isPending ? t("creating") : t("createRoomQr")}</Button></div></div></Modal>}
    {renameRoom && <Modal title={`${t("edit")} · ${renameRoom.label.replace(/^DEMO\s*[·•]\s*/i, "")}`} close={() => setRenameRoom(null)}><div className="frm form-stack"><Input label={words[lang].roomLabel} value={renameLabel} onChange={setRenameLabel} placeholder={t("roomLabelPlaceholder")} testId="input-rename-room" required /><div className="ad-modal-actions modal-actions"><Button kind="soft" testId="button-cancel-rename" onClick={() => setRenameRoom(null)}>{t("cancel")}</Button><Button testId="button-save-rename" disabled={update.isPending || !renameLabel.trim()} onClick={() => update.mutate({ id: renameRoom.id, data: { label: renameLabel.trim(), active: renameRoom.active } }, { onSuccess: () => { reload(); setRenameRoom(null) } })}>{update.isPending ? t("saving") : t("save")}</Button></div></div></Modal>}
    {recentQr && <Modal title={`${t("room")} ${recentQr.label} · ${t("roomQrTitle")}`} close={() => setRecentQr(null)}><div className="ad-qr qr-modal"><QRCodeSVG id="room-qr-svg" value={recentQr.url} size={300} level="H" includeMargin /><p>{t("scanHint")}</p><div className="ad-modal-actions modal-actions" style={{ justifyContent: "center" }}><Button kind="soft" testId="button-close-qr" onClick={() => setRecentQr(null)}>{t("cancel")}</Button><Button kind="soft" testId="button-download-qr" onClick={downloadQr}><ArrowDownLeft size={15} />{t("download")}</Button><Button testId="button-print-qr" onClick={printQr}><TicketCheck size={14} />{t("print")}</Button></div></div></Modal>}
  </AdminShell>;
}

function RequestsPage() {
  const { t, fmtDateTime, lang } = useAdminI18n();
  const [filter, setFilter] = useState(""), [search, setSearch] = useState("");
  // Fetch once, filter locally — the chips stay populated with live counts.
  const params = useMemo(() => ({ search: search || undefined }), [search]);
  const q = API.useGetAdminRequests(params, { query: { queryKey: API.getGetAdminRequestsQueryKey(params), refetchInterval: 10000 } }), update = API.useUpdateAdminRequest(), qc = useQueryClient();
  const change = (id: string, status: string, assignedTo?: string) => update.mutate({ id, data: { status: status as "assigned", assignedTo: assignedTo || null } }, { onSuccess: () => { qc.invalidateQueries({ queryKey: API.getGetAdminRequestsQueryKey(params) }); qc.invalidateQueries({ queryKey: API.getGetAdminDashboardQueryKey() }); toastBus.push(lang === "fa" ? "درخواست به‌روزرسانی شد" : lang === "ar" ? "تم تحديث الطلب" : "Request updated", "success") }, onError: e => toastBus.push(errText(e), "error") });
  const statuses = ["", "new", "assigned", "in_progress", "completed", "cancelled"];
  const all = q.data || [];
  const counts = useMemo(() => { const c: Record<string, number> = {}; all.forEach(r => { c[r.status] = (c[r.status] || 0) + 1 }); return c }, [all]);
  const list = filter ? all.filter(r => r.status === filter) : all;
  return <AdminShell titleKey="requests">
    <div className="ad-toolbar">
      <div className="ad-search"><Search size={16} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder={t("searchRequest")} data-testid="input-requests-search" /></div>
      <Button kind="soft" testId="button-refresh-requests" onClick={() => q.refetch()}><RefreshCw size={15} />{t("refresh")}</Button>
    </div>
    <div className="ad-chips">
      {statuses.map(s => <button key={s} className={filter === s ? "active" : ""} onClick={() => setFilter(s)} data-testid={`chip-requests-${s || "all"}`}>{s ? displayStatus(s, lang) : t("allStatuses")}<span>{s ? counts[s] || 0 : all.length}</span></button>)}
    </div>
    {q.isLoading ? <SkeletonCards /> : q.isError ? <ErrorInline message={errText(q.error)} retry={() => q.refetch()} /> :
      <div className="ad-card request-list">
        <div className="ad-list">
          {list.map(r => <article className="ad-row request-card" key={r.id} data-testid={`card-request-${r.id}`}>
            <span className="ad-ic request-mark"><ConciergeBell size={17} /></span>
            <div className="ad-req-body request-info">
              <div className="ad-req-title request-title"><h3>{displayRequestType(r.type, lang)}</h3><AdminStatusTag status={r.status} /></div>
              <span className="ad-req-meta">{t("room")} {r.roomLabel} · {fmtDateTime(r.createdAt)}</span>
              {r.details && <blockquote className="ad-quote">{r.details}</blockquote>}
              <label className="ad-assign assigned-field"><span>{t("assignedTo")}</span><input key={r.id + r.assignedTo} defaultValue={r.assignedTo || ""} placeholder={t("staffMember")} data-testid={`input-assignee-${r.id}`} onBlur={e => { if (e.target.value !== (r.assignedTo || "")) change(r.id, r.status, e.target.value) }} /></label>
              {r.history.length > 0 && <div className="ad-history request-history" data-testid={`history-${r.id}`}><b>{t("history")}</b><ol>{r.history.map((h, i) => <li key={i}><AdminStatusTag status={h.status} /><span>{h.changedBy}</span><small>{fmtDateTime(h.createdAt)}</small></li>)}</ol></div>}
            </div>
            <div className="ad-row-actions" style={{ marginInlineStart: "auto" }}>
              <select value={r.status} onChange={e => change(r.id, e.target.value, r.assignedTo || undefined)} aria-label={t("requestStatus")} data-testid={`select-request-status-${r.id}`}>{["new", "assigned", "in_progress", "completed", "cancelled"].map(s => <option key={s} value={s}>{displayStatus(s, lang)}</option>)}</select>
            </div>
          </article>)}
          {!list.length && <Empty message={t("noRequests")} />}
        </div>
      </div>}
  </AdminShell>;
}

function FeedbackPage() {
  const { t, fmtDate } = useAdminI18n();
  const [rating, setRating] = useState(""); const params = useMemo(() => ({ rating: rating ? Number(rating) : undefined }), [rating]);
  const q = API.useGetAdminFeedback(params, { query: { queryKey: API.getGetAdminFeedbackQueryKey(params), refetchInterval: 20000 } });
  return <AdminShell titleKey="feedbackAdmin">
    <div className="ad-card" style={{ marginBottom: 16 }}>
      <div className="ad-fb-head feedback-overview">
        <div className="ad-fb-score feedback-score"><span className="star score-star"><Star size={20} fill="currentColor" /></span><div><b>{q.data?.averageHotel?.toFixed(1) || "—"}</b><small>{t("averageStay")}</small></div></div>
        <div className="ad-fb-bars">{[[t("restaurant"), q.data?.averageRestaurant], [t("cleanliness"), q.data?.averageCleanliness], [t("staffLabel"), q.data?.averageStaff]].map(([name, v]) => <div className="ad-fb-bar rating-summary" key={String(name)}><span>{name} <span className="v">{typeof v === "number" ? v.toFixed(1) : "—"}</span></span><div className="ad-fb-track rating-track"><i style={{ width: `${Number(v || 0) * 20}%` }} /></div></div>)}</div>
      </div>
    </div>
    <div className="ad-toolbar" style={{ justifyContent: "space-between" }}>
      <h2 className="sp-display" style={{ fontSize: 18, color: "var(--pine-900)" }}>{t("guestNotes")}</h2>
      <select value={rating} onChange={e => setRating(e.target.value)} data-testid="select-feedback-rating"><option value="">{t("allRatings")}</option>{[5, 4, 3, 2, 1].map(n => <option key={n} value={n}>{n} {t("starsSuffix")}</option>)}</select>
    </div>
    {q.isLoading ? <SkeletonCards /> : q.isError ? <ErrorInline message={errText(q.error)} retry={() => q.refetch()} /> :
      <div className="ad-card feedback-list">
        <div className="ad-list">
          {q.data?.items?.map(f => <article className="ad-fb-row2 feedback-card" key={f.id} data-testid={`card-feedback-${f.id}`}>
            <div className="ad-fb-top feedback-card-top">
              <div className="ad-fb-who feedback-room"><span className="av avatar-circle">{f.anonymous ? "G" : f.roomLabel.slice(-1)}</span><div><b>{f.anonymous ? t("anonymousGuest") : `${t("room")} ${f.roomLabel}`}</b><small>{fmtDate(f.createdAt)}</small></div></div>
              <span className="ad-fb-badge rating-badge"><Star size={13} fill="currentColor" />{f.hotelRating}.0</span>
            </div>
            {f.comment ? <blockquote className="ad-fb-quote">“{f.comment}”</blockquote> : <p className="muted-copy" style={{ color: "var(--ink-mute)", fontSize: 12.5 }}>{t("noComment")}</p>}
            <div className="ad-fb-scores feedback-ratings">{[[t("stay"), f.hotelRating], [t("dining"), f.restaurantRating], [t("cleanliness"), f.cleanlinessRating], [t("staffLabel"), f.staffRating]].map(([label, value]) => <span key={String(label)}>{label}<b>{value}</b></span>)}</div>
          </article>)}
          {!q.data?.items?.length && <Empty message={t("noFeedback")} />}
        </div>
      </div>}
  </AdminShell>;
}

function AdminRoute({ path, component: Component }: { path: string; component: ComponentType }) { return <Route path={path}><AdminGate><Component /></AdminGate></Route> }
function SignInPage() {
  return <div className="ad-auth" dir="ltr"><div className="ad-auth-brand"><Brand /><Link href="/admin" className="text-link"><ArrowLeft size={14} className="flip-x" /> Hotel operations</Link></div>
    <div className="ad-auth-clerk"><p className="eyebrow">SEPANTA · TEAM ACCESS</p><h1>Good to have you back.</h1><p>Sign in to keep every guest experience in good hands.</p><SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} /></div>
    <p className="ad-auth-foot">Sepanta Hotel · Thoughtful service, always.</p></div>;
}
function SignUpPage() {
  return <div className="ad-auth" dir="ltr"><div className="ad-auth-brand"><Brand /><Link href="/admin" className="text-link"><ArrowLeft size={14} className="flip-x" /> Hotel operations</Link></div>
    <div className="ad-auth-clerk"><p className="eyebrow">SEPANTA · TEAM ACCESS</p><h1>Join the team.</h1><p>Staff accounts are subject to hotel access approval.</p><SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in`} /></div>
    <p className="ad-auth-foot">Sepanta Hotel · Thoughtful service, always.</p></div>;
}
function NotFoundPage() { return <div className="sp-app"><div className="sp-err"><div className="sp-err-mark"><Hotel size={26} /></div><p className="eyebrow">SEPANTA HOTEL</p><h1 className="sp-display">Page not found</h1><p>This page seems to have checked out.</p><Link className="sp-btn sp-btn-gold" style={{ marginTop: 18 }} href="/">Back to guest services</Link></div></div> }
function AppRoutes() { return <Switch><Route path="/" component={Guest} /><Route path="/sign-in/*?" component={SignInPage} /><Route path="/sign-up/*?" component={SignUpPage} /><AdminRoute path="/admin/orders" component={OrdersPage} /><AdminRoute path="/admin/menu" component={MenuPage} /><AdminRoute path="/admin/rooms" component={RoomsPage} /><AdminRoute path="/admin/requests" component={RequestsPage} /><AdminRoute path="/admin/feedback" component={FeedbackPage} /><AdminRoute path="/admin" component={Dashboard} /><Route component={NotFoundPage} /></Switch> }
const clerkAppearance = { theme: shadcn, cssLayerName: "clerk", options: { logoPlacement: "inside" as const, logoLinkUrl: basePath || "/", logoImageUrl: `${window.location.origin}${basePath}/logo.svg` }, variables: { colorPrimary: "#174133", colorPrimaryForeground: "#f7f4ea", colorForeground: "#14291f", colorMutedForeground: "#68806f", colorDanger: "#b4553f", colorBackground: "#f7f4ea", colorInput: "#fbf9f2", colorInputForeground: "#14291f", colorNeutral: "#ece7d6", fontFamily: "Manrope, Vazirmatn, sans-serif", borderRadius: "1rem" }, elements: { rootBox: "w-full flex justify-center", cardBox: "rounded-2xl w-[440px] max-w-full overflow-hidden", card: "!shadow-none !border-0 !bg-transparent !rounded-none", footer: "!shadow-none !border-0 !bg-transparent !rounded-none", headerTitle: "text-[#14291f] font-bold", headerSubtitle: "text-[#68806f]", socialButtonsBlockButtonText: "text-[#14291f]", formFieldLabel: "text-[#14291f]", footerActionLink: "text-[#a8842f]", footerActionText: "text-[#68806f]", dividerText: "text-[#68806f]", identityPreviewEditButton: "text-[#a8842f]", formFieldSuccessText: "text-[#2e7d5b]", alertText: "text-[#14291f]", logoBox: "mb-4", logoImage: "rounded-lg", socialButtonsBlockButton: "rounded-xl border-[#e0dccc]", formButtonPrimary: "rounded-xl bg-[#174133] text-[#f7f4ea] hover:bg-[#11352a]", formFieldInput: "rounded-xl border-[#e0dccc] bg-[#fbf9f2] text-[#14291f]", footerAction: "text-[#68806f]", dividerLine: "bg-[#e0dccc]", alert: "rounded-xl", otpCodeFieldInput: "rounded-lg", main: "w-full" } };
function ClerkCacheInvalidator() { const { addListener } = useClerk(); const qc = useQueryClient(); const previous = useRef<string | null | undefined>(undefined); useEffect(() => { const remove = addListener(({ user }) => { const next = user?.id ?? null; if (previous.current !== undefined && previous.current !== next) qc.clear(); previous.current = next }); return remove }, [addListener, qc]); return null }
function RoutedApp() { const [, setLocation] = useLocation(); return <ClerkProvider publishableKey={clerkPubKey} proxyUrl={clerkProxyUrl} appearance={clerkAppearance} signInUrl={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} localization={{ signIn: { start: { title: "Welcome back", subtitle: "Sign in to your hotel account" } }, signUp: { start: { title: "Join the Sepanta team", subtitle: "Create your hotel team account" } } } } routerPush={to => setLocation(stripBase(to))} routerReplace={to => setLocation(stripBase(to), { replace: true })}><QueryClientProvider client={queryClient}><ClerkCacheInvalidator /><AppRoutes /></QueryClientProvider></ClerkProvider> }
export default function App() { if (!clerkPubKey) throw new Error("Missing VITE_CLERK_PUBLISHABLE_KEY in .env file"); return <QueryClientProvider client={queryClient}><WouterRouter base={basePath}><RoutedApp /></WouterRouter></QueryClientProvider> }
