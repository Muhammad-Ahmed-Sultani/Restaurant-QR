export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      categories: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          restaurant_id: string
          sort_order: number
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          restaurant_id: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          restaurant_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "categories_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_items: {
        Row: {
          category_id: string
          created_at: string
          description: string | null
          id: string
          image_url: string | null
          is_available: boolean
          name: string
          price: number
          restaurant_id: string
          sort_order: number
        }
        Insert: {
          category_id: string
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          is_available?: boolean
          name: string
          price: number
          restaurant_id: string
          sort_order?: number
        }
        Update: {
          category_id?: string
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          is_available?: boolean
          name?: string
          price?: number
          restaurant_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "menu_items_category_fkey"
            columns: ["category_id", "restaurant_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id", "restaurant_id"]
          },
          {
            foreignKeyName: "menu_items_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          body: string
          created_at: string
          id: string
          read_by_customer_at: string | null
          read_by_staff_at: string | null
          restaurant_id: string
          sender: string
          visit_id: string
        }
        Insert: {
          body: string
          created_at?: string
          id?: string
          read_by_customer_at?: string | null
          read_by_staff_at?: string | null
          restaurant_id: string
          sender: string
          visit_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          read_by_customer_at?: string | null
          read_by_staff_at?: string | null
          restaurant_id?: string
          sender?: string
          visit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_visit_fkey"
            columns: ["visit_id", "restaurant_id"]
            isOneToOne: false
            referencedRelation: "visits"
            referencedColumns: ["id", "restaurant_id"]
          },
        ]
      }
      order_items: {
        Row: {
          created_at: string
          id: string
          menu_item_id: string | null
          name_snapshot: string
          order_id: string
          price_snapshot: number
          quantity: number
          restaurant_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          menu_item_id?: string | null
          name_snapshot: string
          order_id: string
          price_snapshot: number
          quantity: number
          restaurant_id: string
        }
        Update: {
          created_at?: string
          id?: string
          menu_item_id?: string | null
          name_snapshot?: string
          order_id?: string
          price_snapshot?: number
          quantity?: number
          restaurant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_items_menu_item_fkey"
            columns: ["menu_item_id", "restaurant_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id", "restaurant_id"]
          },
          {
            foreignKeyName: "order_items_order_fkey"
            columns: ["order_id", "restaurant_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id", "restaurant_id"]
          },
          {
            foreignKeyName: "order_items_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          accepted_at: string | null
          cancelled_by: string | null
          created_at: string
          id: string
          is_sample: boolean
          note: string | null
          ready_at: string | null
          ref_no: number
          restaurant_id: string
          served_at: string | null
          status: string
          table_id: string
          total: number
          visit_id: string
        }
        Insert: {
          accepted_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          id?: string
          is_sample?: boolean
          note?: string | null
          ready_at?: string | null
          ref_no: number
          restaurant_id: string
          served_at?: string | null
          status?: string
          table_id: string
          total?: number
          visit_id: string
        }
        Update: {
          accepted_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          id?: string
          is_sample?: boolean
          note?: string | null
          ready_at?: string | null
          ref_no?: number
          restaurant_id?: string
          served_at?: string | null
          status?: string
          table_id?: string
          total?: number
          visit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_table_fkey"
            columns: ["table_id", "restaurant_id"]
            isOneToOne: false
            referencedRelation: "tables"
            referencedColumns: ["id", "restaurant_id"]
          },
          {
            foreignKeyName: "orders_visit_fkey"
            columns: ["visit_id", "restaurant_id"]
            isOneToOne: false
            referencedRelation: "visits"
            referencedColumns: ["id", "restaurant_id"]
          },
        ]
      }
      reference_counters: {
        Row: {
          created_at: string
          kind: string
          last_value: number
          restaurant_id: string
        }
        Insert: {
          created_at?: string
          kind: string
          last_value?: number
          restaurant_id: string
        }
        Update: {
          created_at?: string
          kind?: string
          last_value?: number
          restaurant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reference_counters_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurants: {
        Row: {
          created_at: string
          currency_symbol: string
          id: string
          logo_url: string | null
          name: string
          primary_color: string | null
          settings: Json
          slug: string
        }
        Insert: {
          created_at?: string
          currency_symbol: string
          id?: string
          logo_url?: string | null
          name: string
          primary_color?: string | null
          settings?: Json
          slug: string
        }
        Update: {
          created_at?: string
          currency_symbol?: string
          id?: string
          logo_url?: string | null
          name?: string
          primary_color?: string | null
          settings?: Json
          slug?: string
        }
        Relationships: []
      }
      service_requests: {
        Row: {
          created_at: string
          id: string
          restaurant_id: string
          seen_at: string | null
          status: string
          table_id: string
          type: string
          visit_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          restaurant_id: string
          seen_at?: string | null
          status?: string
          table_id: string
          type: string
          visit_id: string
        }
        Update: {
          created_at?: string
          id?: string
          restaurant_id?: string
          seen_at?: string | null
          status?: string
          table_id?: string
          type?: string
          visit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_requests_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_requests_table_fkey"
            columns: ["table_id", "restaurant_id"]
            isOneToOne: false
            referencedRelation: "tables"
            referencedColumns: ["id", "restaurant_id"]
          },
          {
            foreignKeyName: "service_requests_visit_fkey"
            columns: ["visit_id", "restaurant_id"]
            isOneToOne: false
            referencedRelation: "visits"
            referencedColumns: ["id", "restaurant_id"]
          },
        ]
      }
      staff: {
        Row: {
          created_at: string
          display_name: string
          restaurant_id: string
          role: string
          user_id: string
        }
        Insert: {
          created_at?: string
          display_name: string
          restaurant_id: string
          role: string
          user_id: string
        }
        Update: {
          created_at?: string
          display_name?: string
          restaurant_id?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      tables: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          label: string
          qr_token: string
          restaurant_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          label: string
          qr_token: string
          restaurant_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          label?: string
          qr_token?: string
          restaurant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tables_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      visits: {
        Row: {
          bill_printed_at: string | null
          bill_token: string | null
          closed_at: string | null
          created_at: string
          id: string
          is_sample: boolean
          opened_at: string
          ref_no: number
          restaurant_id: string
          status: string
          table_id: string
        }
        Insert: {
          bill_printed_at?: string | null
          bill_token?: string | null
          closed_at?: string | null
          created_at?: string
          id?: string
          is_sample?: boolean
          opened_at?: string
          ref_no: number
          restaurant_id: string
          status?: string
          table_id: string
        }
        Update: {
          bill_printed_at?: string | null
          bill_token?: string | null
          closed_at?: string | null
          created_at?: string
          id?: string
          is_sample?: boolean
          opened_at?: string
          ref_no?: number
          restaurant_id?: string
          status?: string
          table_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "visits_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "visits_table_fkey"
            columns: ["table_id", "restaurant_id"]
            isOneToOne: false
            referencedRelation: "tables"
            referencedColumns: ["id", "restaurant_id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      bill_snapshot: { Args: { p_visit_id: string }; Returns: Json }
      close_visit: {
        Args: { p_cancel_order_ids?: string[]; p_visit_id: string }
        Returns: Json
      }
      close_visit_billed: {
        Args: { p_bill_order_ids: string[]; p_visit_id: string }
        Returns: Json
      }
      current_restaurant_id: { Args: never; Returns: string }
      current_staff_role: { Args: never; Returns: string }
      customer_request_service: {
        Args: { p_table_id: string; p_type: string }
        Returns: Json
      }
      customer_send_message: {
        Args: { p_body: string; p_table_id: string }
        Returns: Json
      }
      insights_bill: { Args: { p_visit_id: string }; Returns: Json }
      insights_bill_rows: {
        Args: { p_from: string; p_to: string }
        Returns: {
          bill_status: string
          business_date: string
          cancelled_orders: number
          cancelled_value: number
          first_at: string
          is_sample: boolean
          open_orders: number
          ref_no: number
          rejected_orders: number
          rejected_value: number
          sales: number
          served_items: number
          served_orders: number
          total_orders: number
          visit_id: string
          visit_status: string
        }[]
      }
      insights_bills: {
        Args: {
          p_from: string
          p_item: string
          p_page: number
          p_page_size: number
          p_ref_kind: string
          p_ref_no: number
          p_sort: string
          p_status: string
          p_to: string
        }
        Returns: Json
      }
      insights_business_date: {
        Args: { p_at: string; p_start_hour: number; p_time_zone: string }
        Returns: string
      }
      insights_export: {
        Args: {
          p_from: string
          p_item: string
          p_ref_kind: string
          p_ref_no: number
          p_status: string
          p_to: string
        }
        Returns: Json
      }
      insights_filtered_bills: {
        Args: {
          p_from: string
          p_item: string
          p_ref_kind: string
          p_ref_no: number
          p_status: string
          p_to: string
        }
        Returns: {
          bill_status: string
          business_date: string
          cancelled_orders: number
          cancelled_value: number
          first_at: string
          is_sample: boolean
          open_orders: number
          ref_no: number
          rejected_orders: number
          rejected_value: number
          sales: number
          served_items: number
          served_orders: number
          total_orders: number
          visit_id: string
          visit_status: string
        }[]
      }
      insights_report: {
        Args: { p_from: string; p_group: string; p_to: string }
        Returns: Json
      }
      insights_scope: {
        Args: { p_from?: string; p_to?: string }
        Returns: {
          restaurant_id: string
          start_hour: number
          time_zone: string
        }[]
      }
      insights_summary: {
        Args: { p_from: string; p_to: string }
        Returns: Json
      }
      lock_open_visit: {
        Args: { p_restaurant_id: string; p_table_id: string }
        Returns: string
      }
      place_order: {
        Args: { p_items: Json; p_note: string; p_table_id: string }
        Returns: string
      }
      prepare_bill: {
        Args: { p_token: string; p_unserved_ids?: string[]; p_visit_id: string }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
