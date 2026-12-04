/**
 * DBスキーマの型。supabase/migrations に合わせて手で書いている。
 * Supabaseプロジェクトの準備後は `supabase gen types typescript` の出力で置き換える。
 */
/** 今日の進み具合と、訪問の記録。日付は YYYY-MM-DD。 */
type DailyStatusRow = {
  day: string;
  claimed: string[];
  study_seconds: number;
  answers: number;
  explanations: number;
  streak: number;
  last_visit: string | null;
};

/** 受け取った報酬。 */
type DailyClaimRow = {
  kind: string;
  tickets: number;
  item_id: string | null;
  streak: number;
};

export type Database = {
  public: {
    Tables: {
      explain_terms: {
        Row: {
          id: string;
          device_id: string | null;
          user_id: string | null;
          subject: string;
          term: string;
          keywords: string[];
          archived_at: string | null;
          created_at: string;
        };
        Insert: {
          id: string;
          device_id?: string | null;
          user_id?: string | null;
          subject: string;
          term: string;
          keywords: string[];
          archived_at?: string | null;
          created_at?: string;
        };
        Update: {
          subject?: string;
          term?: string;
          keywords?: string[];
          archived_at?: string | null;
        };
        Relationships: [];
      };
      explanation_logs: {
        Row: {
          id: string;
          device_id: string | null;
          user_id: string | null;
          term_id: string;
          body: string;
          total_count: number;
          missing: string[];
          explained_at: string;
          created_at: string;
        };
        Insert: {
          id: string;
          device_id?: string | null;
          user_id?: string | null;
          term_id: string;
          body: string;
          total_count: number;
          missing: string[];
          explained_at: string;
          created_at?: string;
        };
        Update: Record<PropertyKey, never>;
        Relationships: [];
      };
      notes: {
        Row: {
          id: string;
          user_id: string;
          body: string;
          has_image: boolean;
          image_uploaded_at: string | null;
          created_at: string;
        };
        Insert: {
          id: string;
          user_id: string;
          body?: string;
          has_image?: boolean;
          /** 追加の後で、写真を送り終えてから書く。 */
          image_uploaded_at?: never;
          created_at?: never;
        };
        Update: {
          id?: never;
          user_id?: never;
          body?: never;
          has_image?: never;
          image_uploaded_at?: string;
          created_at?: never;
        };
        Relationships: [];
      };
      user_settings: {
        Row: {
          id: string;
          device_id: string | null;
          user_id: string | null;
          world_id: string | null;
          hero_name: string | null;
          title_id: string | null;
          friend_show_world: boolean;
          friend_show_level: boolean;
          friend_show_today: boolean;
          friend_show_streak: boolean;
          friend_show_week: boolean;
          updated_at: string;
        };
        Insert: {
          id?: string;
          device_id?: string | null;
          user_id?: string | null;
          world_id?: string | null;
          hero_name?: string | null;
          title_id?: string | null;
          friend_show_world?: boolean;
          friend_show_level?: boolean;
          friend_show_today?: boolean;
          friend_show_streak?: boolean;
          friend_show_week?: boolean;
          updated_at?: string;
        };
        Update: {
          id?: string;
          device_id?: string | null;
          user_id?: string | null;
          world_id?: string | null;
          hero_name?: string | null;
          title_id?: string | null;
          friend_show_world?: boolean;
          friend_show_level?: boolean;
          friend_show_today?: boolean;
          friend_show_streak?: boolean;
          friend_show_week?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      study_logs: {
        Row: {
          id: string;
          device_id: string | null;
          user_id: string | null;
          subject: string;
          started_at: string;
          ended_at: string;
          duration_seconds: number;
          created_at: string;
        };
        Insert: {
          id: string;
          device_id?: string | null;
          user_id?: string | null;
          subject: string;
          started_at: string;
          ended_at: string;
          /** DBが計算する列のため、書き込めない。 */
          duration_seconds?: never;
          created_at?: string;
        };
        Update: {
          id?: string;
          device_id?: string | null;
          user_id?: string | null;
          subject?: string;
          started_at?: string;
          ended_at?: string;
          duration_seconds?: never;
          created_at?: string;
        };
        Relationships: [];
      };
      quiz_cards: {
        Row: {
          id: string;
          device_id: string | null;
          user_id: string | null;
          subject: string;
          question: string;
          answer: string;
          created_at: string;
          archived_at: string | null;
        };
        Insert: {
          id: string;
          device_id?: string | null;
          user_id?: string | null;
          subject: string;
          question: string;
          answer: string;
          created_at?: string;
          archived_at?: string | null;
        };
        Update: {
          id?: string;
          device_id?: string | null;
          user_id?: string | null;
          subject?: string;
          question?: string;
          answer?: string;
          created_at?: string;
          archived_at?: string | null;
        };
        Relationships: [];
      };
      answer_logs: {
        Row: {
          id: string;
          device_id: string | null;
          user_id: string | null;
          card_id: string;
          user_answer: string;
          is_correct: boolean;
          mistake_reason: string | null;
          answered_at: string;
          created_at: string;
        };
        Insert: {
          id: string;
          device_id?: string | null;
          user_id?: string | null;
          card_id: string;
          user_answer: string;
          is_correct: boolean;
          mistake_reason?: string | null;
          answered_at: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          device_id?: string | null;
          user_id?: string | null;
          card_id?: string;
          user_answer?: string;
          is_correct?: boolean;
          mistake_reason?: string | null;
          answered_at?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "answer_logs_card_id_device_id_fkey";
            columns: ["card_id", "device_id"];
            isOneToOne: false;
            referencedRelation: "quiz_cards";
            referencedColumns: ["id", "device_id"];
          },
          {
            foreignKeyName: "answer_logs_card_id_user_id_fkey";
            columns: ["card_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "quiz_cards";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      /** 利用者のAIのAPIキー。本人は ciphertext を読めない（secret key だけが読む）。 */
      ai_keys: {
        Row: {
          user_id: string;
          provider: string;
          ciphertext: string;
          last4: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          provider: string;
          ciphertext: string;
          last4: string;
          updated_at?: string;
        };
        Update: {
          provider?: string;
          ciphertext?: string;
          last4?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      /** AIを呼んだ記録。1日の回数の上限に使う。 */
      ai_requests: {
        Row: { id: number; user_id: string; kind: string; created_at: string };
        Insert: { user_id: string; kind: string };
        Update: never;
        Relationships: [];
      };
      /** お問い合わせ。送った人は足すだけで、上限を数える列のほかは読めない。 */
      support_messages: {
        Row: { id: number; device_id: string | null; user_id: string | null; created_at: string };
        Insert: {
          device_id?: string;
          user_id?: string;
          kind: string;
          body: string;
          reply_email: string | null;
          page: string | null;
        };
        Update: never;
        Relationships: [];
      };
      /** ログインボーナスとミッションを受け取った記録。追記は受け取る関数だけ。 */
      daily_claims: {
        Row: {
          id: number;
          device_id: string | null;
          user_id: string | null;
          day: string;
          kind: string;
          tickets: number;
          item_id: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      /** 引いた記録。追記はくじの関数だけが行い、本人は読むだけ。 */
      gacha_pulls: {
        Row: {
          id: number;
          device_id: string | null;
          user_id: string | null;
          batch_id: string;
          seq: number;
          item_id: string;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      /** 素材の交換。追記は交換の関数だけが行い、本人は読むだけ。 */
      material_exchanges: {
        Row: {
          id: number;
          device_id: string | null;
          user_id: string | null;
          kind: string;
          world_id: string;
          tickets: number;
          /** 経験値と交換したときの、もらった経験値。ほかは0。 */
          xp: number;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      /** 交換で使った素材。 */
      material_spends: {
        Row: {
          id: number;
          exchange_id: number;
          device_id: string | null;
          user_id: string | null;
          item_id: string;
          count: number;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      material_exchange: {
        Args: { p_device_id: string; p_kind: string; p_world_id: string };
        Returns: { kind: string; tickets: number; title_id: string | null }[];
      };
      my_friend_code: {
        Args: { p_renew: boolean };
        Returns: string;
      };
      my_friend_request: {
        Args: { p_code: string };
        Returns: string;
      };
      my_friend_respond: {
        Args: { p_link_id: number; p_accept: boolean };
        Returns: string;
      };
      my_friend_remove: {
        Args: { p_link_id: number };
        Returns: boolean;
      };
      my_friend_block: {
        Args: { p_link_id: number };
        Returns: boolean;
      };
      my_friend_unblock: {
        Args: { p_block_id: number };
        Returns: boolean;
      };
      my_friend_list: {
        Args: Record<PropertyKey, never>;
        Returns: { link_id: number; state: string; name: string | null; since: string }[];
      };
      my_friend_profiles: {
        Args: Record<PropertyKey, never>;
        Returns: {
          link_id: number | null;
          is_me: boolean;
          name: string | null;
          world_id: string | null;
          title_id: string | null;
          study_seconds: number | null;
          correct_count: number | null;
          material_xp: number | null;
          today_seconds: number | null;
          streak: number | null;
          week_seconds: number | null;
        }[];
      };
      my_friend_blocks: {
        Args: Record<PropertyKey, never>;
        Returns: { block_id: number; name: string | null; created_at: string }[];
      };
      read_app_status: {
        Args: Record<PropertyKey, never>;
        Returns: { maintenance: boolean; notice: string | null; updated_at: string }[];
      };
      admin_set_status: {
        Args: { p_maintenance: boolean; p_notice: string };
        Returns: boolean;
      };
      is_admin: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      admin_support_list: {
        Args: { p_status: string | null; p_before_id: number | null };
        Returns: {
          id: number;
          kind: string;
          body: string;
          reply_email: string | null;
          page: string | null;
          status: string;
          admin_note: string | null;
          by_user: boolean;
          created_at: string;
          updated_at: string;
        }[];
      };
      admin_support_counts: {
        Args: Record<PropertyKey, never>;
        Returns: { status: string; count: number }[];
      };
      admin_support_update: {
        Args: { p_id: number; p_status: string; p_note: string };
        Returns: boolean;
      };
      my_material_exchange: {
        Args: { p_kind: string; p_world_id: string };
        Returns: { kind: string; tickets: number; title_id: string | null }[];
      };
      daily_claim: {
        Args: { p_device_id: string; p_kind: string; p_world_id: string };
        Returns: DailyClaimRow[];
      };
      daily_status: {
        Args: { p_device_id: string };
        Returns: DailyStatusRow[];
      };
      my_daily_claim: {
        Args: { p_kind: string; p_world_id: string };
        Returns: DailyClaimRow[];
      };
      my_daily_status: {
        Args: Record<PropertyKey, never>;
        Returns: DailyStatusRow[];
      };
      daily_quest_claim: {
        Args: {
          p_device_id: string;
          p_quest_kind: string;
          p_subject: string;
          p_world_id: string;
        };
        Returns: DailyClaimRow[];
      };
      my_daily_quest_claim: {
        Args: { p_quest_kind: string; p_subject: string; p_world_id: string };
        Returns: DailyClaimRow[];
      };
      gacha_collection: {
        Args: { p_device_id: string };
        Returns: { item_id: string; copies: number }[];
      };
      gacha_pull: {
        Args: { p_device_id: string; p_world_id: string; p_count: number };
        Returns: { seq: number; item_id: string; rarity: string }[];
      };
      gacha_status: {
        Args: { p_device_id: string };
        Returns: { earned: number; spent: number; since_top: number }[];
      };
      my_gacha_collection: {
        Args: Record<PropertyKey, never>;
        Returns: { item_id: string; copies: number }[];
      };
      my_gacha_pull: {
        Args: { p_world_id: string; p_count: number };
        Returns: { seq: number; item_id: string; rarity: string }[];
      };
      my_gacha_status: {
        Args: Record<PropertyKey, never>;
        Returns: { earned: number; spent: number; since_top: number }[];
      };
      claim_device_records: {
        Args: { p_device_id: string; p_user_id: string };
        Returns: {
          study_logs: number;
          cards: number;
          answers: number;
          terms: number;
          explanations: number;
        }[];
      };
      my_progress_totals: {
        Args: Record<PropertyKey, never>;
        Returns: { study_seconds: number; correct_count: number; material_xp: number }[];
      };
      my_subject_stats: {
        Args: { p_since: string };
        Returns: {
          subject: string;
          study_seconds: number;
          answer_count: number;
          correct_count: number;
          knowledge_count: number;
          understanding_count: number;
          careless_count: number;
        }[];
      };
      progress_totals: {
        Args: { p_device_id: string };
        Returns: { study_seconds: number; correct_count: number; material_xp: number }[];
      };
      subject_stats: {
        Args: { p_device_id: string; p_since: string };
        Returns: {
          subject: string;
          study_seconds: number;
          answer_count: number;
          correct_count: number;
          knowledge_count: number;
          understanding_count: number;
          careless_count: number;
        }[];
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
