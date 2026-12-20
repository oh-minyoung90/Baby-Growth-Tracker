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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      body_measures: {
        Row: {
          child_id: string
          created_at: string
          date: string
          height_cm: number | null
          id: string
          memo: string | null
          owner_id: string
          updated_at: string
          weight_kg: number | null
        }
        ComputedFields: never
        Insert: {
          child_id?: string
          created_at?: string
          date: string
          height_cm?: number | null
          id?: string
          memo?: string | null
          owner_id?: string
          updated_at?: string
          weight_kg?: number | null
        }
        Update: {
          child_id?: string
          created_at?: string
          date?: string
          height_cm?: number | null
          id?: string
          memo?: string | null
          owner_id?: string
          updated_at?: string
          weight_kg?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "body_measures_child_id_owner_id_fkey"
            columns: ["child_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      children: {
        Row: {
          birth_date: string
          created_at: string
          id: string
          nickname: string
          owner_id: string
          profile_photo: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          birth_date: string
          created_at?: string
          id?: string
          nickname: string
          owner_id?: string
          profile_photo?: string | null
          updated_at?: string
        }
        Update: {
          birth_date?: string
          created_at?: string
          id?: string
          nickname?: string
          owner_id?: string
          profile_photo?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      food_status_history: {
        Row: {
          caution_tag: boolean
          changed_at: string
          check_note: string | null
          food_id: string
          from_status: string
          id: string
          meal_entry_id: string | null
          owner_id: string
          reaction_date: string | null
          reason: string | null
          symptom_note: string | null
          to_status: string
          trigger: string
        }
        ComputedFields: never
        Insert: {
          caution_tag?: boolean
          changed_at?: string
          check_note?: string | null
          food_id: string
          from_status: string
          id?: string
          meal_entry_id?: string | null
          owner_id?: string
          reaction_date?: string | null
          reason?: string | null
          symptom_note?: string | null
          to_status: string
          trigger: string
        }
        Update: {
          caution_tag?: boolean
          changed_at?: string
          check_note?: string | null
          food_id?: string
          from_status?: string
          id?: string
          meal_entry_id?: string | null
          owner_id?: string
          reaction_date?: string | null
          reason?: string | null
          symptom_note?: string | null
          to_status?: string
          trigger?: string
        }
        Relationships: [
          {
            foreignKeyName: "food_status_history_food_id_fkey"
            columns: ["food_id"]
            isOneToOne: false
            referencedRelation: "foods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "food_status_history_meal_entry_id_fkey"
            columns: ["meal_entry_id"]
            isOneToOne: false
            referencedRelation: "meal_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      foods: {
        Row: {
          caution_since: string | null
          caution_tag: boolean
          check_note: string | null
          child_id: string
          created_at: string
          first_tried_date: string | null
          food_group: string
          id: string
          is_default: boolean
          manual_first_tried_date: string | null
          manual_tried: boolean
          memo: string | null
          name: string
          name_key: string | null
          owner_id: string
          preference: string | null
          reaction_date: string | null
          status: string
          symptom_note: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          caution_since?: string | null
          caution_tag?: boolean
          check_note?: string | null
          child_id?: string
          created_at?: string
          first_tried_date?: string | null
          food_group: string
          id?: string
          is_default?: boolean
          manual_first_tried_date?: string | null
          manual_tried?: boolean
          memo?: string | null
          name: string
          name_key?: never
          owner_id?: string
          preference?: string | null
          reaction_date?: string | null
          status?: string
          symptom_note?: string | null
          updated_at?: string
        }
        Update: {
          caution_since?: string | null
          caution_tag?: boolean
          check_note?: string | null
          child_id?: string
          created_at?: string
          first_tried_date?: string | null
          food_group?: string
          id?: string
          is_default?: boolean
          manual_first_tried_date?: string | null
          manual_tried?: boolean
          memo?: string | null
          name?: string
          name_key?: never
          owner_id?: string
          preference?: string | null
          reaction_date?: string | null
          status?: string
          symptom_note?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "foods_child_id_owner_id_fkey"
            columns: ["child_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      meal_entries: {
        Row: {
          child_id: string
          created_at: string
          date: string
          eaten: boolean
          id: string
          intake: string | null
          meal_type: string
          memo: string | null
          menu_name: string | null
          owner_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          child_id?: string
          created_at?: string
          date: string
          eaten: boolean
          id?: string
          intake?: string | null
          meal_type: string
          memo?: string | null
          menu_name?: string | null
          owner_id?: string
          updated_at?: string
        }
        Update: {
          child_id?: string
          created_at?: string
          date?: string
          eaten?: boolean
          id?: string
          intake?: string | null
          meal_type?: string
          memo?: string | null
          menu_name?: string | null
          owner_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "meal_entries_child_id_owner_id_fkey"
            columns: ["child_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      meal_entry_foods: {
        Row: {
          food_id: string | null
          food_name: string
          id: string
          meal_entry_id: string
          owner_id: string
          position: number
        }
        ComputedFields: never
        Insert: {
          food_id?: string | null
          food_name: string
          id?: string
          meal_entry_id: string
          owner_id?: string
          position: number
        }
        Update: {
          food_id?: string | null
          food_name?: string
          id?: string
          meal_entry_id?: string
          owner_id?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "meal_entry_foods_food_fkey"
            columns: ["food_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "foods"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "meal_entry_foods_meal_entry_fkey"
            columns: ["meal_entry_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "meal_entries"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      meal_entry_recipes: {
        Row: {
          id: string
          meal_entry_id: string
          owner_id: string
          position: number
          recipe_id: string | null
          recipe_name: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          meal_entry_id: string
          owner_id?: string
          position: number
          recipe_id?: string | null
          recipe_name: string
        }
        Update: {
          id?: string
          meal_entry_id?: string
          owner_id?: string
          position?: number
          recipe_id?: string | null
          recipe_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "meal_entry_recipes_meal_entry_fkey"
            columns: ["meal_entry_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "meal_entries"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "meal_entry_recipes_recipe_fkey"
            columns: ["recipe_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      milestones: {
        Row: {
          child_id: string
          created_at: string
          date: string
          id: string
          memo: string | null
          owner_id: string
          title: string
          title_key: string | null
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          child_id?: string
          created_at?: string
          date: string
          id?: string
          memo?: string | null
          owner_id?: string
          title: string
          title_key?: never
          type: string
          updated_at?: string
        }
        Update: {
          child_id?: string
          created_at?: string
          date?: string
          id?: string
          memo?: string | null
          owner_id?: string
          title?: string
          title_key?: never
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "milestones_child_id_owner_id_fkey"
            columns: ["child_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      photos: {
        Row: {
          created_at: string
          id: string
          owner_id: string
          storage_path: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          owner_id?: string
          storage_path: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          owner_id?: string
          storage_path?: string
          updated_at?: string
        }
        Relationships: []
      }
      preparation_tasks: {
        Row: {
          completed: boolean
          created_at: string
          due_date: string | null
          id: string
          memo: string | null
          name: string
          owner_id: string
          updated_at: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          completed?: boolean
          created_at?: string
          due_date?: string | null
          id?: string
          memo?: string | null
          name: string
          owner_id?: string
          updated_at?: string
          url?: string | null
        }
        Update: {
          completed?: boolean
          created_at?: string
          due_date?: string | null
          id?: string
          memo?: string | null
          name?: string
          owner_id?: string
          updated_at?: string
          url?: string | null
        }
        Relationships: []
      }
      recipe_ingredients: {
        Row: {
          amount: string | null
          created_at: string
          food_id: string | null
          id: string
          name: string
          owner_id: string
          position: number
          recipe_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: string | null
          created_at?: string
          food_id?: string | null
          id?: string
          name: string
          owner_id?: string
          position: number
          recipe_id: string
          updated_at?: string
        }
        Update: {
          amount?: string | null
          created_at?: string
          food_id?: string | null
          id?: string
          name?: string
          owner_id?: string
          position?: number
          recipe_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipe_ingredients_food_fkey"
            columns: ["food_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "foods"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "recipe_ingredients_recipe_fkey"
            columns: ["recipe_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      recipes: {
        Row: {
          created_at: string
          id: string
          name: string
          note: string | null
          owner_id: string
          photo_id: string | null
          servings: string | null
          steps: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          note?: string | null
          owner_id?: string
          photo_id?: string | null
          servings?: string | null
          steps: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          note?: string | null
          owner_id?: string
          photo_id?: string | null
          servings?: string | null
          steps?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipes_photo_fkey"
            columns: ["photo_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "photos"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      shopping_items: {
        Row: {
          category: string
          created_at: string
          id: string
          is_frequent: boolean
          memo: string | null
          name: string
          owner_id: string
          status: string
          updated_at: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          id?: string
          is_frequent?: boolean
          memo?: string | null
          name: string
          owner_id?: string
          status?: string
          updated_at?: string
          url?: string | null
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          is_frequent?: boolean
          memo?: string | null
          name?: string
          owner_id?: string
          status?: string
          updated_at?: string
          url?: string | null
        }
        Relationships: []
      }
      sleep_logs: {
        Row: {
          bed_time: string | null
          child_id: string
          created_at: string
          date: string
          id: string
          memo: string | null
          naps: NonNullable<Json>
          owner_id: string
          updated_at: string
          wake_time: string | null
        }
        ComputedFields: never
        Insert: {
          bed_time?: string | null
          child_id?: string
          created_at?: string
          date: string
          id?: string
          memo?: string | null
          naps?: NonNullable<Json>
          owner_id?: string
          updated_at?: string
          wake_time?: string | null
        }
        Update: {
          bed_time?: string | null
          child_id?: string
          created_at?: string
          date?: string
          id?: string
          memo?: string | null
          naps?: NonNullable<Json>
          owner_id?: string
          updated_at?: string
          wake_time?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sleep_logs_child_id_owner_id_fkey"
            columns: ["child_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      add_food: {
        Args: {
          already_tried?: boolean
          first_tried_date?: string
          food_group: string
          memo?: string
          name: string
          preference?: string
        }
        Returns: {
          caution_since: string | null
          caution_tag: boolean
          check_note: string | null
          child_id: string
          created_at: string
          first_tried_date: string | null
          food_group: string
          id: string
          is_default: boolean
          manual_first_tried_date: string | null
          manual_tried: boolean
          memo: string | null
          name: string
          name_key: string | null
          owner_id: string
          preference: string | null
          reaction_date: string | null
          status: string
          symptom_note: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "foods"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      add_food_for_child: {
        Args: {
          already_tried?: boolean
          first_tried_date?: string
          food_group: string
          memo?: string
          name: string
          p_child_id: string
          preference?: string
        }
        Returns: {
          caution_since: string | null
          caution_tag: boolean
          check_note: string | null
          child_id: string
          created_at: string
          first_tried_date: string | null
          food_group: string
          id: string
          is_default: boolean
          manual_first_tried_date: string | null
          manual_tried: boolean
          memo: string | null
          name: string
          name_key: string | null
          owner_id: string
          preference: string | null
          reaction_date: string | null
          status: string
          symptom_note: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "foods"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      clear_caution_tag: {
        Args: { food_id: string; reason?: string }
        Returns: {
          caution_since: string | null
          caution_tag: boolean
          check_note: string | null
          child_id: string
          created_at: string
          first_tried_date: string | null
          food_group: string
          id: string
          is_default: boolean
          manual_first_tried_date: string | null
          manual_tried: boolean
          memo: string | null
          name: string
          name_key: string | null
          owner_id: string
          preference: string | null
          reaction_date: string | null
          status: string
          symptom_note: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "foods"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      copy_meal_entry: {
        Args: { date: string; id: string; meal_type: string }
        Returns: Json
      }
      copy_meal_entry_versioned: {
        Args: {
          date: string
          id: string
          meal_type: string
          p_child_id: string
          p_expected_updated_at: string
        }
        Returns: Json
      }
      delete_all_data: {
        Args: { expected_owner_id: string }
        Returns: undefined
      }
      delete_child_records: {
        Args: { expected_owner_id: string; target_child_id: string }
        Returns: string
      }
      delete_meal_entry: { Args: { id: string }; Returns: undefined }
      delete_meal_entry_versioned: {
        Args: { id: string; p_child_id: string; p_expected_updated_at: string }
        Returns: undefined
      }
      export_backup: { Args: Record<PropertyKey, never>; Returns: Json }
      export_family_backup: { Args: Record<PropertyKey, never>; Returns: Json }
      food_meal_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          eaten_count: number
          food_id: string
        }[]
      }
      food_meal_counts_for_child: {
        Args: { p_child_id: string }
        Returns: {
          eaten_count: number
          food_id: string
        }[]
      }
      import_backup: { Args: { payload: Json }; Returns: undefined }
      import_backup_rows: { Args: { payload: Json }; Returns: undefined }
      move_meal_entry: {
        Args: { date: string; id: string; meal_type: string; uncheck: boolean }
        Returns: Json
      }
      move_meal_entry_versioned: {
        Args: {
          date: string
          id: string
          meal_type: string
          p_child_id: string
          p_expected_updated_at: string
          uncheck: boolean
        }
        Returns: Json
      }
      owns_recipe_photo_path: { Args: { path: string }; Returns: boolean }
      recalc_food: {
        Args: { food_id: string; meal_entry_id?: string }
        Returns: {
          caution_since: string | null
          caution_tag: boolean
          check_note: string | null
          child_id: string
          created_at: string
          first_tried_date: string | null
          food_group: string
          id: string
          is_default: boolean
          manual_first_tried_date: string | null
          manual_tried: boolean
          memo: string | null
          name: string
          name_key: string | null
          owner_id: string
          preference: string | null
          reaction_date: string | null
          status: string
          symptom_note: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "foods"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      recalc_meal_foods: {
        Args: { food_ids: string[]; meal_entry_id?: string }
        Returns: Json
      }
      register_first_child: {
        Args: {
          p_birth_date: string
          p_nickname: string
          p_profile_photo?: string
        }
        Returns: {
          birth_date: string
          created_at: string
          id: string
          nickname: string
          owner_id: string
          profile_photo: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "children"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      register_sibling: {
        Args: {
          p_birth_date: string
          p_existing_child: string
          p_id: string
          p_nickname: string
          p_profile_photo?: string
        }
        Returns: {
          birth_date: string
          created_at: string
          id: string
          nickname: string
          owner_id: string
          profile_photo: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "children"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      release_food_caution: {
        Args: { food_id: string; reason?: string }
        Returns: {
          caution_since: string | null
          caution_tag: boolean
          check_note: string | null
          child_id: string
          created_at: string
          first_tried_date: string | null
          food_group: string
          id: string
          is_default: boolean
          manual_first_tried_date: string | null
          manual_tried: boolean
          memo: string | null
          name: string
          name_key: string | null
          owner_id: string
          preference: string | null
          reaction_date: string | null
          status: string
          symptom_note: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "foods"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      require_meal_version: {
        Args: {
          p_child_id: string
          p_expected_updated_at: string
          p_id: string
        }
        Returns: undefined
      }
      require_withdrawal_otp: {
        Args: { expected_owner_id: string }
        Returns: undefined
      }
      restore_confirmed_backup: {
        Args: { expected_owner_id: string; payload: Json }
        Returns: undefined
      }
      save_home_sleep: {
        Args: { p_changes: Json; p_child_id: string }
        Returns: {
          bed_time: string | null
          child_id: string
          created_at: string
          date: string
          id: string
          memo: string | null
          naps: NonNullable<Json>
          owner_id: string
          updated_at: string
          wake_time: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "sleep_logs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      save_meal_entry: {
        Args: {
          date?: string
          eaten?: boolean
          foods?: Json
          id?: string
          intake?: string
          meal_type?: string
          memo?: string
          recipes?: Json
        }
        Returns: Json
      }
      save_meal_entry_with_menu: {
        Args: {
          date?: string
          eaten?: boolean
          foods?: Json
          id?: string
          intake?: string
          meal_type?: string
          memo?: string
          menu_name?: string
          recipes?: Json
        }
        Returns: Json
      }
      save_meal_for_child: {
        Args: {
          date?: string
          eaten?: boolean
          foods?: Json
          id?: string
          intake?: string
          meal_type?: string
          memo?: string
          menu_name?: string
          p_child_id: string
          recipes?: Json
        }
        Returns: Json
      }
      save_meal_for_child_versioned: {
        Args: {
          date: string
          eaten: boolean
          foods: Json
          id: string
          intake?: string
          meal_type: string
          memo?: string
          menu_name?: string
          p_child_id: string
          p_expected_updated_at: string
          recipes: Json
        }
        Returns: Json
      }
      save_recipe: {
        Args: {
          create_new?: boolean
          id: string
          ingredients: Json
          name: string
          note?: string
          photo_id?: string
          servings?: string
          steps: Json
        }
        Returns: string
      }
      seed_default_foods: { Args: Record<PropertyKey, never>; Returns: number }
      seed_default_foods_for_child: {
        Args: { p_child_id: string }
        Returns: number
      }
      set_food_caution: {
        Args: {
          check_note?: string
          food_id: string
          reaction_date: string
          reason?: string
          symptom_note?: string
          today: string
        }
        Returns: {
          caution_since: string | null
          caution_tag: boolean
          check_note: string | null
          child_id: string
          created_at: string
          first_tried_date: string | null
          food_group: string
          id: string
          is_default: boolean
          manual_first_tried_date: string | null
          manual_tried: boolean
          memo: string | null
          name: string
          name_key: string | null
          owner_id: string
          preference: string | null
          reaction_date: string | null
          status: string
          symptom_note: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "foods"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_meal_eaten: { Args: { eaten: boolean; id: string }; Returns: Json }
      set_meal_status: { Args: { id: string; status: string }; Returns: Json }
      set_meal_status_versioned: {
        Args: {
          id: string
          p_child_id: string
          p_expected_updated_at: string
          status: string
        }
        Returns: Json
      }
      single_child_id: { Args: Record<PropertyKey, never>; Returns: string }
      update_food: {
        Args: {
          already_tried?: boolean
          first_tried_date?: string
          food_group: string
          food_id: string
          memo?: string
          name: string
          preference?: string
        }
        Returns: {
          caution_since: string | null
          caution_tag: boolean
          check_note: string | null
          child_id: string
          created_at: string
          first_tried_date: string | null
          food_group: string
          id: string
          is_default: boolean
          manual_first_tried_date: string | null
          manual_tried: boolean
          memo: string | null
          name: string
          name_key: string | null
          owner_id: string
          preference: string | null
          reaction_date: string | null
          status: string
          symptom_note: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "foods"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      valid_recipe_steps: { Args: { steps: Json }; Returns: boolean }
      withdraw_account: {
        Args: { expected_owner_id: string }
        Returns: undefined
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
