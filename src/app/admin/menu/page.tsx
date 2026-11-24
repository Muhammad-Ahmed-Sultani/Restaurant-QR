import { getAdminContext } from "@/lib/admin-context";
import { PageHeader } from "@/components/admin/page-header";
import { MenuManager } from "./menu-manager";

export default async function AdminMenuPage() {
  const { supabase, restaurant } = await getAdminContext();

  const [categories, items] = await Promise.all([
    supabase
      .from("categories")
      .select("id, name, is_active")
      .order("sort_order")
      .order("created_at"),
    supabase
      .from("menu_items")
      .select("id, category_id, name, description, price, image_url, is_available")
      .order("sort_order")
      .order("created_at"),
  ]);
  if (categories.error || items.error) throw new Error("Could not load the menu.");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Menu"
        description="Organise your menu into categories, add items with photos, and mark dishes out of stock in one tap."
      />
      <MenuManager
        restaurantId={restaurant.id}
        currency={restaurant.currency_symbol}
        categories={categories.data}
        items={items.data}
      />
    </div>
  );
}
