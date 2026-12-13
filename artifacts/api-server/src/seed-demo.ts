import { randomBytes, createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import {
  db,
  hotelRoomsTable,
  menuCategoriesTable,
  menuProductsTable,
  pool,
  type LocalizedText,
} from "@workspace/db";
import { logger } from "./lib/logger";

const categories = [
  {
    name: {
      fa: "دمو · صبحانه ایرانی",
      en: "DEMO · Persian breakfast",
      ar: "تجريبي · إفطار إيراني",
    },
    sortOrder: 1,
    isDemo: true,
  },
  {
    name: {
      fa: "دمو · غذاهای اصیل",
      en: "DEMO · Persian classics",
      ar: "تجريبي · أطباق إيرانية",
    },
    sortOrder: 2,
    isDemo: true,
  },
  {
    name: {
      fa: "دمو · دسر و چای",
      en: "DEMO · Sweets & tea",
      ar: "تجريبي · حلويات وشاي",
    },
    sortOrder: 3,
    isDemo: true,
  },
];

function hashSecret(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

async function seedDemo() {
  const existingCategories = await db
    .select()
    .from(menuCategoriesTable)
    .where(eq(menuCategoriesTable.isDemo, true));
  const categoryRows =
    existingCategories.length > 0
      ? existingCategories
      : await db.insert(menuCategoriesTable).values(categories).returning();

  const categoryByEnglishName = new Map(
    categoryRows.map((category) => [category.name.en, category.id]),
  );
  const existingProducts = await db
    .select({ id: menuProductsTable.id })
    .from(menuProductsTable)
    .where(eq(menuProductsTable.isDemo, true))
    .limit(1);
  if (existingProducts.length === 0) {
    const items: Array<{
      categoryId: string;
      name: LocalizedText;
      description: LocalizedText;
      priceCents: number;
      available: boolean;
      imageUrl: string;
      isDemo: boolean;
    }> = [
      {
        categoryId: categoryByEnglishName.get("DEMO · Persian breakfast")!,
        name: {
          fa: "دمو · صبحانه سپنتا",
          en: "DEMO · Sepanta breakfast",
          ar: "تجريبي · إفطار سپنتا",
        },
        description: {
          fa: "نان تازه، پنیر، گردو، سبزی و چای؛ نمونه نمایشی منو.",
          en: "Fresh barbari bread, feta, walnuts, herbs and tea. Sample menu item.",
          ar: "خبز طازج وجبن وجوز وأعشاب وشاي. عنصر تجريبي للقائمة.",
        },
        priceCents: 680000,
        available: true,
        imageUrl: "/menu/sepanta-breakfast.jpg",
        isDemo: true,
      },
      {
        categoryId: categoryByEnglishName.get("DEMO · Persian classics")!,
        name: {
          fa: "دمو · کباب زعفرانی",
          en: "DEMO · Saffron chicken kebab",
          ar: "تجريبي · كباب دجاج بالزعفران",
        },
        description: {
          fa: "جوجه زعفرانی با برنج ایرانی و گوجه کبابی؛ نمونه نمایشی.",
          en: "Saffron chicken with Persian rice and grilled tomato. Sample menu item.",
          ar: "دجاج بالزعفران مع أرز إيراني وطماطم مشوية. عنصر تجريبي.",
        },
        priceCents: 1250000,
        available: true,
        imageUrl: "/menu/sepanta-kebab.jpg",
        isDemo: true,
      },
      {
        categoryId: categoryByEnglishName.get("DEMO · Sweets & tea")!,
        name: {
          fa: "دمو · بستنی پسته و گلاب",
          en: "DEMO · Pistachio rose ice cream",
          ar: "تجريبي · آيس كريم الفستق والورد",
        },
        description: {
          fa: "بستنی پسته با گلاب، زعفران و خلال پسته؛ نمونه نمایشی.",
          en: "Pistachio ice cream with rosewater and saffron. Sample menu item.",
          ar: "آيس كريم بالفستق وماء الورد والزعفران. عنصر تجريبي.",
        },
        priceCents: 390000,
        available: true,
        imageUrl: "/menu/sepanta-dessert.jpg",
        isDemo: true,
      },
    ];
    await db.insert(menuProductsTable).values(items);
  }

  const demoRooms = [
    { label: "DEMO · Room 101" },
    { label: "DEMO · Room 102" },
  ];
  for (const room of demoRooms) {
    const [existing] = await db
      .select({ id: hotelRoomsTable.id })
      .from(hotelRoomsTable)
      .where(eq(hotelRoomsTable.label, room.label))
      .limit(1);
    if (!existing) {
      const token = randomBytes(32).toString("base64url");
      await db.insert(hotelRoomsTable).values({
        ...room,
        tokenHash: hashSecret(token),
        isDemo: true,
      });
    }
  }
  logger.info("Sepanta demo rooms and menu data are ready");
}

try {
  await seedDemo();
} finally {
  await pool.end();
}
