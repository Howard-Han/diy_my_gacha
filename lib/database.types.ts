
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "audit_logs": {
                  Row: {
                    "action": string,"actor_id": string | null,"created_at": string,"detail": NonNullable<Json>,"id": number,"machine_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"created_at"?: string,"detail"?: NonNullable<Json>,"id"?: never,"machine_id": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"created_at"?: string,"detail"?: NonNullable<Json>,"id"?: never,"machine_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_logs_machine_id_fkey"
      columns: ["machine_id"]
isOneToOne: false
      referencedRelation: "machines"
      referencedColumns: ["id"]
    }
                  ]
                },"draws": {
                  Row: {
                    "drawn_at": string,"id": string,"machine_id": string,"participant_id": string,"prize_id": string,"redeem_code": string,"redeemed_at": string | null,"request_id": string,"ticket_id": string,"void_reason": string | null,"voided_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "drawn_at"?: string,"id"?: string,"machine_id": string,"participant_id": string,"prize_id": string,"redeem_code": string,"redeemed_at"?: string | null,"request_id": string,"ticket_id": string,"void_reason"?: string | null,"voided_at"?: string | null
                  }
                  Update: {
                    "drawn_at"?: string,"id"?: string,"machine_id"?: string,"participant_id"?: string,"prize_id"?: string,"redeem_code"?: string,"redeemed_at"?: string | null,"request_id"?: string,"ticket_id"?: string,"void_reason"?: string | null,"voided_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "draws_machine_id_fkey"
      columns: ["machine_id"]
isOneToOne: false
      referencedRelation: "machines"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "draws_participant_id_fkey"
      columns: ["participant_id"]
isOneToOne: false
      referencedRelation: "participants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "draws_prize_id_fkey"
      columns: ["prize_id"]
isOneToOne: false
      referencedRelation: "prizes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "draws_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    }
                  ]
                },"entry_passes": {
                  Row: {
                    "expires_at": string,"id": string,"machine_id": string,"used_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "expires_at": string,"id"?: string,"machine_id": string,"used_at"?: string | null
                  }
                  Update: {
                    "expires_at"?: string,"id"?: string,"machine_id"?: string,"used_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "entry_passes_machine_id_fkey"
      columns: ["machine_id"]
isOneToOne: false
      referencedRelation: "machines"
      referencedColumns: ["id"]
    }
                  ]
                },"entry_tokens": {
                  Row: {
                    "expires_at": string,"machine_id": string,"revoked_at": string | null,"token": string,"whole_event": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "expires_at": string,"machine_id": string,"revoked_at"?: string | null,"token": string,"whole_event"?: boolean
                  }
                  Update: {
                    "expires_at"?: string,"machine_id"?: string,"revoked_at"?: string | null,"token"?: string,"whole_event"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "entry_tokens_machine_id_fkey"
      columns: ["machine_id"]
isOneToOne: false
      referencedRelation: "machines"
      referencedColumns: ["id"]
    }
                  ]
                },"machines": {
                  Row: {
                    "allow_owner_draw": boolean,"created_at": string,"description": string,"draws_per_person": number,"ended_at": string | null,"ends_at": string | null,"id": string,"owner_id": string,"published_at": string | null,"qr_ttl_minutes": number | null,"starts_at": string | null,"status": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "allow_owner_draw"?: boolean,"created_at"?: string,"description"?: string,"draws_per_person"?: number,"ended_at"?: string | null,"ends_at"?: string | null,"id"?: string,"owner_id"?: string,"published_at"?: string | null,"qr_ttl_minutes"?: number | null,"starts_at"?: string | null,"status"?: string,"title"?: string,"updated_at"?: string
                  }
                  Update: {
                    "allow_owner_draw"?: boolean,"created_at"?: string,"description"?: string,"draws_per_person"?: number,"ended_at"?: string | null,"ends_at"?: string | null,"id"?: string,"owner_id"?: string,"published_at"?: string | null,"qr_ttl_minutes"?: number | null,"starts_at"?: string | null,"status"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"participants": {
                  Row: {
                    "blocked_at": string | null,"display_name": string,"email": string | null,"id": string,"joined_at": string,"machine_id": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "blocked_at"?: string | null,"display_name": string,"email"?: string | null,"id"?: string,"joined_at"?: string,"machine_id": string,"user_id"?: string | null
                  }
                  Update: {
                    "blocked_at"?: string | null,"display_name"?: string,"email"?: string | null,"id"?: string,"joined_at"?: string,"machine_id"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "participants_machine_id_fkey"
      columns: ["machine_id"]
isOneToOne: false
      referencedRelation: "machines"
      referencedColumns: ["id"]
    }
                  ]
                },"prizes": {
                  Row: {
                    "id": string,"image_path": string | null,"is_consolation": boolean,"machine_id": string,"name": string,"quantity": number,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"image_path"?: string | null,"is_consolation"?: boolean,"machine_id": string,"name": string,"quantity": number,"sort_order"?: number
                  }
                  Update: {
                    "id"?: string,"image_path"?: string | null,"is_consolation"?: boolean,"machine_id"?: string,"name"?: string,"quantity"?: number,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "prizes_machine_id_fkey"
      columns: ["machine_id"]
isOneToOne: false
      referencedRelation: "machines"
      referencedColumns: ["id"]
    }
                  ]
                },"tickets": {
                  Row: {
                    "id": string,"machine_id": string,"prize_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"machine_id": string,"prize_id": string
                  }
                  Update: {
                    "id"?: string,"machine_id"?: string,"prize_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tickets_machine_id_fkey"
      columns: ["machine_id"]
isOneToOne: false
      referencedRelation: "machines"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tickets_prize_id_fkey"
      columns: ["prize_id"]
isOneToOne: false
      referencedRelation: "prizes"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "add_prize_stock":
{ Args: { "p_image_path"?: string,"p_is_consolation"?: boolean,"p_machine_id": string,"p_name"?: string,"p_prize_id"?: string,"p_quantity": number }; Returns: string
                           },
"anonymize_user":
{ Args: { "p_user_id": string }; Returns: undefined
                           },
"copy_machine":
{ Args: { "p_machine_id": string }; Returns: string
                           },
"create_entry_pass":
{ Args: { "p_token": string }; Returns: {
              "error_code": string,"expires_at": string,"pass_id": string
            }[]
                           },
"delete_machine":
{ Args: { "p_confirm_title": string,"p_machine_id": string }; Returns: (string)[]
                           },
"draw_ticket":
{ Args: { "p_machine_id": string,"p_request_id": string }; Returns: {
              "draw_id": string,"error_code": string,"prize_id": string,"redeem_code": string
            }[]
                           },
"get_entry_pass":
{ Args: { "p_pass_id": string }; Returns: Json
                           },
"get_my_draws":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_or_rotate_token":
{ Args: { "p_force"?: boolean,"p_machine_id": string }; Returns: {
              "expires_at": string,"server_time": string,"status": string,"token": string,"whole_event": boolean
            }[]
                           },
"get_play_state":
{ Args: { "p_machine_id": string }; Returns: Json
                           },
"join_machine":
{ Args: { "p_name": string,"p_pass_id": string }; Returns: {
              "error_code": string,"machine_id": string,"participant_id": string
            }[]
                           },
"publish_machine":
{ Args: { "p_machine_id": string }; Returns: undefined
                           },
"purge_expired":
{ Args: Record<PropertyKey, never>; Returns: (string)[]
                           },
"save_draft":
{ Args: { "p_machine_id": string,"p_prizes": Json,"p_settings": Json }; Returns: (string)[]
                           },
"set_machine_status":
{ Args: { "p_machine_id": string,"p_status": string }; Returns: undefined
                           },
"set_participant_blocked":
{ Args: { "p_blocked": boolean,"p_participant_id": string }; Returns: undefined
                           },
"set_redeemed":
{ Args: { "p_draw_id": string,"p_redeemed": boolean }; Returns: undefined
                           },
"update_live_settings":
{ Args: { "p_description": string,"p_ends_at": string,"p_machine_id": string,"p_qr_ttl_minutes": number }; Returns: undefined
                           },
"void_draw":
{ Args: { "p_draw_id": string,"p_reason": string }; Returns: undefined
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            
          }
        }
} as const
