export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      admins: {
        Row: {
          created_at: string;
          deleted_at: string | null;
          id: string;
          name: string | null;
          notification_prefs: NonNullable<Json>;
          phone: string | null;
          updated_at: string;
          whatsapp_opt_in: boolean;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          deleted_at?: string | null;
          id: string;
          name?: string | null;
          notification_prefs?: NonNullable<Json>;
          phone?: string | null;
          updated_at?: string;
          whatsapp_opt_in?: boolean;
        };
        Update: {
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          name?: string | null;
          notification_prefs?: NonNullable<Json>;
          phone?: string | null;
          updated_at?: string;
          whatsapp_opt_in?: boolean;
        };
        Relationships: [];
      };
      ai_usage: {
        Row: {
          cost: number;
          created_at: string;
          deleted_at: string | null;
          id: string;
          month: string;
          property_id: string;
          tokens_in: number;
          tokens_out: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          cost?: number;
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          month: string;
          property_id: string;
          tokens_in?: number;
          tokens_out?: number;
          updated_at?: string;
        };
        Update: {
          cost?: number;
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          month?: string;
          property_id?: string;
          tokens_in?: number;
          tokens_out?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ai_usage_property_id_fkey";
            columns: ["property_id"];
            isOneToOne: false;
            referencedRelation: "properties";
            referencedColumns: ["id"];
          },
        ];
      };
      conversations: {
        Row: {
          created_at: string;
          deleted_at: string | null;
          id: string;
          kind: Database["public"]["Enums"]["conversation_kind"];
          property_id: string;
          status: Database["public"]["Enums"]["conversation_status"];
          stay_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          kind: Database["public"]["Enums"]["conversation_kind"];
          property_id: string;
          status?: Database["public"]["Enums"]["conversation_status"];
          stay_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          kind?: Database["public"]["Enums"]["conversation_kind"];
          property_id?: string;
          status?: Database["public"]["Enums"]["conversation_status"];
          stay_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "conversations_property_id_fkey";
            columns: ["property_id"];
            isOneToOne: false;
            referencedRelation: "properties";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "conversations_stay_id_property_id_fkey";
            columns: ["stay_id", "property_id"];
            isOneToOne: false;
            referencedRelation: "stays";
            referencedColumns: ["id", "property_id"];
          },
        ];
      };
      feedback: {
        Row: {
          created_at: string;
          deleted_at: string | null;
          id: string;
          property_id: string;
          rating: number;
          section_id: string | null;
          stay_id: string;
          text: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          property_id: string;
          rating: number;
          section_id?: string | null;
          stay_id: string;
          text?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          property_id?: string;
          rating?: number;
          section_id?: string | null;
          stay_id?: string;
          text?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "feedback_property_id_fkey";
            columns: ["property_id"];
            isOneToOne: false;
            referencedRelation: "properties";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "feedback_section_id_property_id_fkey";
            columns: ["section_id", "property_id"];
            isOneToOne: false;
            referencedRelation: "sections";
            referencedColumns: ["id", "property_id"];
          },
          {
            foreignKeyName: "feedback_stay_id_property_id_fkey";
            columns: ["stay_id", "property_id"];
            isOneToOne: false;
            referencedRelation: "stays";
            referencedColumns: ["id", "property_id"];
          },
        ];
      };
      guest_sessions: {
        Row: {
          created_at: string;
          deleted_at: string | null;
          expires_at: string;
          id: string;
          locale: Database["public"]["Enums"]["app_locale"] | null;
          property_id: string;
          revoked_at: string | null;
          stay_id: string;
          updated_at: string;
          wizard_state: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          deleted_at?: string | null;
          expires_at: string;
          id?: string;
          locale?: Database["public"]["Enums"]["app_locale"] | null;
          property_id: string;
          revoked_at?: string | null;
          stay_id: string;
          updated_at?: string;
          wizard_state?: NonNullable<Json>;
        };
        Update: {
          created_at?: string;
          deleted_at?: string | null;
          expires_at?: string;
          id?: string;
          locale?: Database["public"]["Enums"]["app_locale"] | null;
          property_id?: string;
          revoked_at?: string | null;
          stay_id?: string;
          updated_at?: string;
          wizard_state?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: "guest_sessions_property_id_fkey";
            columns: ["property_id"];
            isOneToOne: false;
            referencedRelation: "properties";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guest_sessions_stay_id_property_id_fkey";
            columns: ["stay_id", "property_id"];
            isOneToOne: false;
            referencedRelation: "stays";
            referencedColumns: ["id", "property_id"];
          },
        ];
      };
      ical_feeds: {
        Row: {
          created_at: string;
          deleted_at: string | null;
          id: string;
          last_error: string | null;
          last_synced_at: string | null;
          property_id: string;
          provider: Database["public"]["Enums"]["ical_provider"];
          updated_at: string;
          url_secret_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          last_error?: string | null;
          last_synced_at?: string | null;
          property_id: string;
          provider: Database["public"]["Enums"]["ical_provider"];
          updated_at?: string;
          url_secret_id: string;
        };
        Update: {
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          last_error?: string | null;
          last_synced_at?: string | null;
          property_id?: string;
          provider?: Database["public"]["Enums"]["ical_provider"];
          updated_at?: string;
          url_secret_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ical_feeds_property_id_fkey";
            columns: ["property_id"];
            isOneToOne: false;
            referencedRelation: "properties";
            referencedColumns: ["id"];
          },
        ];
      };
      knowledge_chunks: {
        Row: {
          chunk_index: number;
          content: string;
          content_hash: string;
          created_at: string;
          deleted_at: string | null;
          embedding: string | null;
          id: string;
          property_id: string;
          source_id: string;
          source_type: Database["public"]["Enums"]["chunk_source_type"];
          tsv: unknown;
          updated_at: string;
          visibility: Database["public"]["Enums"]["visibility"];
        };
        ComputedFields: never;
        Insert: {
          chunk_index: number;
          content: string;
          content_hash: string;
          created_at?: string;
          deleted_at?: string | null;
          embedding?: string | null;
          id?: string;
          property_id: string;
          source_id: string;
          source_type: Database["public"]["Enums"]["chunk_source_type"];
          tsv?: never;
          updated_at?: string;
          visibility: Database["public"]["Enums"]["visibility"];
        };
        Update: {
          chunk_index?: number;
          content?: string;
          content_hash?: string;
          created_at?: string;
          deleted_at?: string | null;
          embedding?: string | null;
          id?: string;
          property_id?: string;
          source_id?: string;
          source_type?: Database["public"]["Enums"]["chunk_source_type"];
          tsv?: never;
          updated_at?: string;
          visibility?: Database["public"]["Enums"]["visibility"];
        };
        Relationships: [
          {
            foreignKeyName: "knowledge_chunks_property_id_fkey";
            columns: ["property_id"];
            isOneToOne: false;
            referencedRelation: "properties";
            referencedColumns: ["id"];
          },
        ];
      };
      knowledge_items: {
        Row: {
          body_md: string;
          checkin_essential: boolean;
          created_at: string;
          data: NonNullable<Json>;
          deleted_at: string | null;
          id: string;
          property_id: string;
          schedule: Json | null;
          section_id: string | null;
          title: string;
          type: Database["public"]["Enums"]["knowledge_type"];
          updated_at: string;
          visibility: Database["public"]["Enums"]["visibility"];
        };
        ComputedFields: never;
        Insert: {
          body_md?: string;
          checkin_essential?: boolean;
          created_at?: string;
          data?: NonNullable<Json>;
          deleted_at?: string | null;
          id?: string;
          property_id: string;
          schedule?: Json | null;
          section_id?: string | null;
          title: string;
          type: Database["public"]["Enums"]["knowledge_type"];
          updated_at?: string;
          visibility?: Database["public"]["Enums"]["visibility"];
        };
        Update: {
          body_md?: string;
          checkin_essential?: boolean;
          created_at?: string;
          data?: NonNullable<Json>;
          deleted_at?: string | null;
          id?: string;
          property_id?: string;
          schedule?: Json | null;
          section_id?: string | null;
          title?: string;
          type?: Database["public"]["Enums"]["knowledge_type"];
          updated_at?: string;
          visibility?: Database["public"]["Enums"]["visibility"];
        };
        Relationships: [
          {
            foreignKeyName: "knowledge_items_property_id_fkey";
            columns: ["property_id"];
            isOneToOne: false;
            referencedRelation: "properties";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "knowledge_items_section_id_property_id_fkey";
            columns: ["section_id", "property_id"];
            isOneToOne: false;
            referencedRelation: "sections";
            referencedColumns: ["id", "property_id"];
          },
        ];
      };
      media_assets: {
        Row: {
          ai_caption: string | null;
          ai_tags: string[];
          ai_visible_items: string[];
          alt: string | null;
          caption: string | null;
          created_at: string;
          deleted_at: string | null;
          height: number | null;
          id: string;
          kind: Database["public"]["Enums"]["media_kind"];
          mux_asset_id: string | null;
          mux_playback_id: string | null;
          mux_upload_id: string | null;
          processing_error: string | null;
          property_id: string;
          reviewed_at: string | null;
          section_id: string;
          status: Database["public"]["Enums"]["media_status"];
          storage_path: string | null;
          updated_at: string;
          width: number | null;
        };
        ComputedFields: never;
        Insert: {
          ai_caption?: string | null;
          ai_tags?: string[];
          ai_visible_items?: string[];
          alt?: string | null;
          caption?: string | null;
          created_at?: string;
          deleted_at?: string | null;
          height?: number | null;
          id?: string;
          kind: Database["public"]["Enums"]["media_kind"];
          mux_asset_id?: string | null;
          mux_playback_id?: string | null;
          mux_upload_id?: string | null;
          processing_error?: string | null;
          property_id: string;
          reviewed_at?: string | null;
          section_id: string;
          status?: Database["public"]["Enums"]["media_status"];
          storage_path?: string | null;
          updated_at?: string;
          width?: number | null;
        };
        Update: {
          ai_caption?: string | null;
          ai_tags?: string[];
          ai_visible_items?: string[];
          alt?: string | null;
          caption?: string | null;
          created_at?: string;
          deleted_at?: string | null;
          height?: number | null;
          id?: string;
          kind?: Database["public"]["Enums"]["media_kind"];
          mux_asset_id?: string | null;
          mux_playback_id?: string | null;
          mux_upload_id?: string | null;
          processing_error?: string | null;
          property_id?: string;
          reviewed_at?: string | null;
          section_id?: string;
          status?: Database["public"]["Enums"]["media_status"];
          storage_path?: string | null;
          updated_at?: string;
          width?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "media_assets_property_id_fkey";
            columns: ["property_id"];
            isOneToOne: false;
            referencedRelation: "properties";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "media_assets_section_id_property_id_fkey";
            columns: ["section_id", "property_id"];
            isOneToOne: false;
            referencedRelation: "sections";
            referencedColumns: ["id", "property_id"];
          },
        ];
      };
      messages: {
        Row: {
          citations: NonNullable<Json>;
          confidence: number | null;
          content: string;
          conversation_id: string;
          created_at: string;
          deleted_at: string | null;
          id: string;
          media_ids: string[];
          property_id: string;
          role: Database["public"]["Enums"]["message_role"];
          suggested_reply: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          citations?: NonNullable<Json>;
          confidence?: number | null;
          content: string;
          conversation_id: string;
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          media_ids?: string[];
          property_id: string;
          role: Database["public"]["Enums"]["message_role"];
          suggested_reply?: string | null;
          updated_at?: string;
        };
        Update: {
          citations?: NonNullable<Json>;
          confidence?: number | null;
          content?: string;
          conversation_id?: string;
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          media_ids?: string[];
          property_id?: string;
          role?: Database["public"]["Enums"]["message_role"];
          suggested_reply?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_property_id_fkey";
            columns: ["conversation_id", "property_id"];
            isOneToOne: false;
            referencedRelation: "conversations";
            referencedColumns: ["id", "property_id"];
          },
          {
            foreignKeyName: "messages_property_id_fkey";
            columns: ["property_id"];
            isOneToOne: false;
            referencedRelation: "properties";
            referencedColumns: ["id"];
          },
        ];
      };
      notifications: {
        Row: {
          admin_id: string;
          channel: Database["public"]["Enums"]["notification_channel"];
          created_at: string;
          deleted_at: string | null;
          event: Database["public"]["Enums"]["notification_event"];
          id: string;
          payload: NonNullable<Json>;
          sent_at: string | null;
          status: Database["public"]["Enums"]["notification_status"];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          admin_id: string;
          channel: Database["public"]["Enums"]["notification_channel"];
          created_at?: string;
          deleted_at?: string | null;
          event: Database["public"]["Enums"]["notification_event"];
          id?: string;
          payload?: NonNullable<Json>;
          sent_at?: string | null;
          status?: Database["public"]["Enums"]["notification_status"];
          updated_at?: string;
        };
        Update: {
          admin_id?: string;
          channel?: Database["public"]["Enums"]["notification_channel"];
          created_at?: string;
          deleted_at?: string | null;
          event?: Database["public"]["Enums"]["notification_event"];
          id?: string;
          payload?: NonNullable<Json>;
          sent_at?: string | null;
          status?: Database["public"]["Enums"]["notification_status"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notifications_admin_id_fkey";
            columns: ["admin_id"];
            isOneToOne: false;
            referencedRelation: "admins";
            referencedColumns: ["id"];
          },
        ];
      };
      properties: {
        Row: {
          address: string | null;
          checkin_time: string | null;
          checkout_time: string | null;
          city: string | null;
          cover_media_id: string | null;
          created_at: string;
          default_locale: Database["public"]["Enums"]["app_locale"];
          deleted_at: string | null;
          id: string;
          lat: number | null;
          lng: number | null;
          name: string;
          owner_id: string;
          slug: string;
          timezone: string;
          updated_at: string;
          wifi_secret_id: string | null;
          wifi_ssid: string | null;
        };
        ComputedFields: never;
        Insert: {
          address?: string | null;
          checkin_time?: string | null;
          checkout_time?: string | null;
          city?: string | null;
          cover_media_id?: string | null;
          created_at?: string;
          default_locale?: Database["public"]["Enums"]["app_locale"];
          deleted_at?: string | null;
          id?: string;
          lat?: number | null;
          lng?: number | null;
          name: string;
          owner_id: string;
          slug: string;
          timezone: string;
          updated_at?: string;
          wifi_secret_id?: string | null;
          wifi_ssid?: string | null;
        };
        Update: {
          address?: string | null;
          checkin_time?: string | null;
          checkout_time?: string | null;
          city?: string | null;
          cover_media_id?: string | null;
          created_at?: string;
          default_locale?: Database["public"]["Enums"]["app_locale"];
          deleted_at?: string | null;
          id?: string;
          lat?: number | null;
          lng?: number | null;
          name?: string;
          owner_id?: string;
          slug?: string;
          timezone?: string;
          updated_at?: string;
          wifi_secret_id?: string | null;
          wifi_ssid?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "properties_cover_media_id_id_fkey";
            columns: ["cover_media_id", "id"];
            isOneToOne: false;
            referencedRelation: "media_assets";
            referencedColumns: ["id", "property_id"];
          },
          {
            foreignKeyName: "properties_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "admins";
            referencedColumns: ["id"];
          },
        ];
      };
      sections: {
        Row: {
          created_at: string;
          deleted_at: string | null;
          icon: string | null;
          id: string;
          kind: Database["public"]["Enums"]["section_kind"];
          name: string;
          position: number;
          property_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          deleted_at?: string | null;
          icon?: string | null;
          id?: string;
          kind: Database["public"]["Enums"]["section_kind"];
          name: string;
          position?: number;
          property_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          deleted_at?: string | null;
          icon?: string | null;
          id?: string;
          kind?: Database["public"]["Enums"]["section_kind"];
          name?: string;
          position?: number;
          property_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sections_property_id_fkey";
            columns: ["property_id"];
            isOneToOne: false;
            referencedRelation: "properties";
            referencedColumns: ["id"];
          },
        ];
      };
      stays: {
        Row: {
          check_in: string;
          check_out: string;
          code_hash: string;
          created_at: string;
          deleted_at: string | null;
          external_uid: string | null;
          guest_name: string | null;
          guest_phone: string | null;
          id: string;
          property_id: string;
          source: Database["public"]["Enums"]["stay_source"];
          status: Database["public"]["Enums"]["stay_status"];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          check_in: string;
          check_out: string;
          code_hash: string;
          created_at?: string;
          deleted_at?: string | null;
          external_uid?: string | null;
          guest_name?: string | null;
          guest_phone?: string | null;
          id?: string;
          property_id: string;
          source?: Database["public"]["Enums"]["stay_source"];
          status?: Database["public"]["Enums"]["stay_status"];
          updated_at?: string;
        };
        Update: {
          check_in?: string;
          check_out?: string;
          code_hash?: string;
          created_at?: string;
          deleted_at?: string | null;
          external_uid?: string | null;
          guest_name?: string | null;
          guest_phone?: string | null;
          id?: string;
          property_id?: string;
          source?: Database["public"]["Enums"]["stay_source"];
          status?: Database["public"]["Enums"]["stay_status"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "stays_property_id_fkey";
            columns: ["property_id"];
            isOneToOne: false;
            referencedRelation: "properties";
            referencedColumns: ["id"];
          },
        ];
      };
      translations: {
        Row: {
          content: NonNullable<Json>;
          created_at: string;
          deleted_at: string | null;
          entity_id: string;
          entity_type: string;
          id: string;
          is_override: boolean;
          locale: Database["public"]["Enums"]["app_locale"];
          property_id: string;
          source_hash: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          content: NonNullable<Json>;
          created_at?: string;
          deleted_at?: string | null;
          entity_id: string;
          entity_type: string;
          id?: string;
          is_override?: boolean;
          locale: Database["public"]["Enums"]["app_locale"];
          property_id: string;
          source_hash: string;
          updated_at?: string;
        };
        Update: {
          content?: NonNullable<Json>;
          created_at?: string;
          deleted_at?: string | null;
          entity_id?: string;
          entity_type?: string;
          id?: string;
          is_override?: boolean;
          locale?: Database["public"]["Enums"]["app_locale"];
          property_id?: string;
          source_hash?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "translations_property_id_fkey";
            columns: ["property_id"];
            isOneToOne: false;
            referencedRelation: "properties";
            referencedColumns: ["id"];
          },
        ];
      };
      unanswered_questions: {
        Row: {
          created_at: string;
          deleted_at: string | null;
          id: string;
          locale: Database["public"]["Enums"]["app_locale"];
          property_id: string;
          question: string;
          resolved_item_id: string | null;
          stay_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          locale: Database["public"]["Enums"]["app_locale"];
          property_id: string;
          question: string;
          resolved_item_id?: string | null;
          stay_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          locale?: Database["public"]["Enums"]["app_locale"];
          property_id?: string;
          question?: string;
          resolved_item_id?: string | null;
          stay_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "unanswered_questions_property_id_fkey";
            columns: ["property_id"];
            isOneToOne: false;
            referencedRelation: "properties";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "unanswered_questions_resolved_item_id_property_id_fkey";
            columns: ["resolved_item_id", "property_id"];
            isOneToOne: false;
            referencedRelation: "knowledge_items";
            referencedColumns: ["id", "property_id"];
          },
          {
            foreignKeyName: "unanswered_questions_stay_id_property_id_fkey";
            columns: ["stay_id", "property_id"];
            isOneToOne: false;
            referencedRelation: "stays";
            referencedColumns: ["id", "property_id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      apply_knowledge_template: {
        Args: { p_items: Json; p_property_id: string; p_sections: Json };
        Returns: undefined;
      };
      create_stay: {
        Args: {
          p_check_in: string;
          p_check_out: string;
          p_code_hash: string;
          p_guest_name: string;
          p_guest_phone: string;
          p_property_id: string;
        };
        Returns: string;
      };
      delete_knowledge_chunks: {
        Args: {
          p_source_id: string;
          p_source_type: Database["public"]["Enums"]["chunk_source_type"];
        };
        Returns: undefined;
      };
      get_guest_wifi_password: {
        Args: { p_property_id: string };
        Returns: string;
      };
      get_own_property_wifi_password: {
        Args: { p_property_id: string };
        Returns: string;
      };
      list_index_drift: {
        Args: { p_include_missing_embeddings: boolean; p_limit: number };
        Returns: {
          kind: Database["public"]["Enums"]["media_kind"];
          property_id: string;
          section_id: string;
          source_id: string;
          source_type: Database["public"]["Enums"]["chunk_source_type"];
        }[];
      };
      match_knowledge_chunks: {
        Args: {
          p_include_stay_only?: boolean;
          p_limit?: number;
          p_property_id: string;
          p_query: string;
          p_query_embedding?: string;
        };
        Returns: {
          chunk_id: string;
          chunk_index: number;
          content: string;
          score: number;
          source_id: string;
          source_type: Database["public"]["Enums"]["chunk_source_type"];
          visibility: Database["public"]["Enums"]["visibility"];
        }[];
      };
      regenerate_stay_code: {
        Args: { p_code_hash: string; p_stay_id: string };
        Returns: undefined;
      };
      reorder_sections: {
        Args: { p_property_id: string; p_section_ids: string[] };
        Returns: undefined;
      };
      replace_knowledge_chunks: {
        Args: {
          p_chunks: Json;
          p_source_id: string;
          p_source_type: Database["public"]["Enums"]["chunk_source_type"];
        };
        Returns: number;
      };
      revoke_stay: { Args: { p_stay_id: string }; Returns: undefined };
      set_property_wifi_password: {
        Args: { p_password: string; p_property_id: string };
        Returns: undefined;
      };
      soft_delete_knowledge_item: {
        Args: { p_item_id: string };
        Returns: undefined;
      };
      soft_delete_property: {
        Args: { p_property_id: string };
        Returns: undefined;
      };
      soft_delete_section: {
        Args: { p_section_id: string };
        Returns: undefined;
      };
    };
    Enums: {
      app_locale: "en" | "es" | "fr" | "de" | "pt" | "it";
      chunk_source_type: "item" | "media";
      conversation_kind: "ai" | "host";
      conversation_status: "open" | "closed";
      ical_provider: "airbnb" | "booking" | "vrbo" | "other";
      knowledge_type:
        | "instruction"
        | "schedule"
        | "item_location"
        | "appliance"
        | "contact"
        | "rule"
        | "emergency"
        | "faq";
      media_kind: "image" | "video";
      media_status:
        | "uploaded"
        | "processing"
        | "needs_review"
        | "published"
        | "rejected"
        | "failed";
      message_role: "guest" | "assistant" | "host";
      notification_channel: "whatsapp" | "sms";
      notification_event:
        | "host_message"
        | "low_feedback"
        | "unanswered_question"
        | "brute_force"
        | "ical_error";
      notification_status: "pending" | "sent" | "failed";
      section_kind: "inside" | "outside";
      stay_source: "manual" | "ical";
      stay_status: "active" | "cancelled" | "expired";
      visibility: "public" | "stay_only";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      app_locale: ["en", "es", "fr", "de", "pt", "it"],
      chunk_source_type: ["item", "media"],
      conversation_kind: ["ai", "host"],
      conversation_status: ["open", "closed"],
      ical_provider: ["airbnb", "booking", "vrbo", "other"],
      knowledge_type: [
        "instruction",
        "schedule",
        "item_location",
        "appliance",
        "contact",
        "rule",
        "emergency",
        "faq",
      ],
      media_kind: ["image", "video"],
      media_status: [
        "uploaded",
        "processing",
        "needs_review",
        "published",
        "rejected",
        "failed",
      ],
      message_role: ["guest", "assistant", "host"],
      notification_channel: ["whatsapp", "sms"],
      notification_event: [
        "host_message",
        "low_feedback",
        "unanswered_question",
        "brute_force",
        "ical_error",
      ],
      notification_status: ["pending", "sent", "failed"],
      section_kind: ["inside", "outside"],
      stay_source: ["manual", "ical"],
      stay_status: ["active", "cancelled", "expired"],
      visibility: ["public", "stay_only"],
    },
  },
} as const;
