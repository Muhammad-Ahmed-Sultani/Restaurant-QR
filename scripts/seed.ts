// Seeds the demo restaurant. Safe to run again: existing rows are kept,
// only missing ones are added.   npm run seed
import { randomBytes } from "node:crypto";
import { appendFile, readFile } from "node:fs/promises";
import { parseSettings } from "@/lib/settings";
import { generateQrToken } from "@/lib/tokens";
import { createScriptAdminClient, findUserByEmail, type ScriptClient } from "./lib/admin-client";
import { requireEnv } from "./lib/env";

const RESTAURANT = { name: "Demo Restaurant", slug: "demo", currency_symbol: "Rs" };
const TABLE_LABELS = ["T1", "T2", "T3", "T4", "T5", "T6"];

const MENU: { category: string; items: { name: string; description: string; price: number }[] }[] = [
  {
    category: "Starters",
    items: [
      { name: "Chicken Samosa", description: "Three crisp pastries filled with spiced chicken, served with mint chutney.", price: 350 },
      { name: "Vegetable Spring Rolls", description: "Four golden rolls with cabbage, carrot and glass noodles, sweet chilli dip.", price: 450 },
      { name: "Chicken Corn Soup", description: "Classic thick soup with shredded chicken, sweet corn and egg ribbons.", price: 550 },
      { name: "Dahi Puri", description: "Crunchy puri shells with chickpeas, yoghurt, tamarind and sev.", price: 400 },
    ],
  },
  {
    category: "Mains",
    items: [
      { name: "Chicken Karahi (Half)", description: "Wok-cooked chicken with tomato, ginger and green chilli. Serves two.", price: 1850 },
      { name: "Beef Nihari", description: "Slow-cooked beef shank in a rich spiced gravy, topped with ginger and lemon.", price: 1450 },
      { name: "Chicken Biryani", description: "Fragrant basmati rice layered with marinated chicken, served with raita.", price: 950 },
      { name: "Daal Makhani", description: "Black lentils simmered overnight with butter and cream.", price: 850 },
    ],
  },
  {
    category: "Drinks",
    items: [
      { name: "Mint Margarita", description: "Frozen blend of fresh mint, lime and soda.", price: 450 },
      { name: "Mango Lassi", description: "Chilled yoghurt shake with sweet mango pulp.", price: 400 },
      { name: "Doodh Patti Chai", description: "Strong milky tea brewed with cardamom.", price: 200 },
      { name: "Fresh Lime Soda", description: "Fresh lime with soda, sweet or salted.", price: 350 },
    ],
  },
];

const STAFF = [
  { email: "owner@demo.test", role: "owner", display_name: "Demo Owner" },
  { email: "counter@demo.test", role: "counter", display_name: "Demo Counter" },
] as const;

// Supabase results are { data, error: null } | { data: null, error }. Returns the
// success-branch data or throws.
type SuccessData<R> = (Extract<R, { error: null }> & { data: unknown })["data"];
function check<R extends { data: unknown; error: { message: string } | null }>(
  result: R,
  what: string,
): SuccessData<R> {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data as SuccessData<R>;
}

// Password for the demo staff accounts. Never printed.
async function getDemoPassword(): Promise<string> {
  const existing = process.env.DEMO_STAFF_PASSWORD;
  if (existing) return existing;

  const password = randomBytes(18).toString("base64url");
  const file = ".env.local";
  const content = await readFile(file, "utf8");
  const prefix = content.length > 0 && !content.endsWith("\n") ? "\n" : "";
  await appendFile(file, `${prefix}DEMO_STAFF_PASSWORD=${password}\n`);
  console.log("Generated DEMO_STAFF_PASSWORD and appended it to .env.local.");
  return password;
}

async function seedRestaurant(admin: ScriptClient) {
  const found = check(
    await admin.from("restaurants").select("id").eq("slug", RESTAURANT.slug).maybeSingle(),
    "Read restaurant",
  );
  if (found) return { id: found.id, created: false };

  const created = check(
    await admin
      .from("restaurants")
      .insert({ ...RESTAURANT, settings: parseSettings({}) })
      .select("id")
      .single(),
    "Create restaurant",
  );
  return { id: created.id, created: true };
}

async function seedTables(admin: ScriptClient, restaurantId: string) {
  const existing = check(
    await admin.from("tables").select("label").eq("restaurant_id", restaurantId),
    "Read tables",
  );
  const have = new Set(existing.map((t) => t.label));
  const missing = TABLE_LABELS.filter((label) => !have.has(label));
  if (missing.length > 0) {
    check(
      await admin.from("tables").insert(
        missing.map((label) => ({ restaurant_id: restaurantId, label, qr_token: generateQrToken() })),
      ),
      "Create tables",
    );
  }
  return missing.length;
}

async function seedMenu(admin: ScriptClient, restaurantId: string) {
  let categoriesAdded = 0;
  let itemsAdded = 0;

  for (const [categoryIndex, section] of MENU.entries()) {
    let category = check(
      await admin
        .from("categories")
        .select("id")
        .eq("restaurant_id", restaurantId)
        .eq("name", section.category)
        .maybeSingle(),
      "Read category",
    );
    if (!category) {
      category = check(
        await admin
          .from("categories")
          .insert({ restaurant_id: restaurantId, name: section.category, sort_order: categoryIndex })
          .select("id")
          .single(),
        "Create category",
      );
      categoriesAdded++;
    }

    const existing = check(
      await admin.from("menu_items").select("name").eq("restaurant_id", restaurantId),
      "Read menu items",
    );
    const have = new Set(existing.map((i) => i.name));
    const missing = section.items
      .map((item, sortOrder) => ({ ...item, sort_order: sortOrder }))
      .filter((item) => !have.has(item.name));
    if (missing.length > 0) {
      check(
        await admin.from("menu_items").insert(
          missing.map((item) => ({ ...item, restaurant_id: restaurantId, category_id: category.id })),
        ),
        "Create menu items",
      );
      itemsAdded += missing.length;
    }
  }
  return { categoriesAdded, itemsAdded };
}

async function seedStaff(admin: ScriptClient, restaurantId: string, password: string) {
  for (const member of STAFF) {
    let user = await findUserByEmail(admin, member.email);
    if (user) {
      // Keep the account's password in sync with .env.local.
      check(
        await admin.auth.admin.updateUserById(user.id, { password, email_confirm: true }),
        `Update ${member.email}`,
      );
    } else {
      user = check(
        await admin.auth.admin.createUser({ email: member.email, password, email_confirm: true }),
        `Create ${member.email}`,
      ).user;
    }

    check(
      await admin.from("staff").upsert(
        {
          user_id: user.id,
          restaurant_id: restaurantId,
          role: member.role,
          display_name: member.display_name,
        },
        { onConflict: "user_id" },
      ),
      `Staff row for ${member.email}`,
    );
  }
}

async function main() {
  const appUrl = requireEnv("NEXT_PUBLIC_APP_URL").replace(/\/+$/, "");
  const admin = createScriptAdminClient();
  const password = await getDemoPassword();

  const restaurant = await seedRestaurant(admin);
  const tablesAdded = await seedTables(admin, restaurant.id);
  const menu = await seedMenu(admin, restaurant.id);
  await seedStaff(admin, restaurant.id, password);

  console.log(
    `Restaurant "${RESTAURANT.name}" (${restaurant.created ? "created" : "already there"}). ` +
      `Added ${tablesAdded} tables, ${menu.categoriesAdded} categories, ${menu.itemsAdded} menu items.`,
  );
  console.log(`Staff logins: ${STAFF.map((s) => `${s.email} (${s.role})`).join(", ")}.`);
  console.log("Password: DEMO_STAFF_PASSWORD in .env.local.\n");

  const tables = check(
    await admin
      .from("tables")
      .select("label, qr_token")
      .eq("restaurant_id", restaurant.id)
      .order("label"),
    "Read tables",
  );
  console.log("Customer URLs:");
  for (const table of tables) console.log(`  ${table.label}  ${appUrl}/t/${table.qr_token}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
