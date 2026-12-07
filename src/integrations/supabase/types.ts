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
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      admin_action_logs: {
        Row: {
          action_type: string
          admin_id: string
          created_at: string
          details: Json | null
          entity_id: string | null
          entity_type: string
          id: string
        }
        ComputedFields: never
        Insert: {
          action_type: string
          admin_id: string
          created_at?: string
          details?: Json | null
          entity_id?: string | null
          entity_type: string
          id?: string
        }
        Update: {
          action_type?: string
          admin_id?: string
          created_at?: string
          details?: Json | null
          entity_id?: string | null
          entity_type?: string
          id?: string
        }
        Relationships: []
      }
      admin_activity_logs: {
        Row: {
          action_type: string
          admin_id: string
          after_state: Json | null
          before_state: Json | null
          created_at: string
          description: string
          device_info: Json | null
          id: string
          ip_address: string | null
          module: string
          record_id: string | null
          record_table: string | null
        }
        ComputedFields: never
        Insert: {
          action_type: string
          admin_id: string
          after_state?: Json | null
          before_state?: Json | null
          created_at?: string
          description: string
          device_info?: Json | null
          id?: string
          ip_address?: string | null
          module: string
          record_id?: string | null
          record_table?: string | null
        }
        Update: {
          action_type?: string
          admin_id?: string
          after_state?: Json | null
          before_state?: Json | null
          created_at?: string
          description?: string
          device_info?: Json | null
          id?: string
          ip_address?: string | null
          module?: string
          record_id?: string | null
          record_table?: string | null
        }
        Relationships: []
      }
      admin_messages: {
        Row: {
          created_at: string
          id: string
          is_read: boolean
          message_body: string
          reply_to: string | null
          sender_name: string
          sender_role: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_read?: boolean
          message_body: string
          reply_to?: string | null
          sender_name: string
          sender_role: string
        }
        Update: {
          created_at?: string
          id?: string
          is_read?: boolean
          message_body?: string
          reply_to?: string | null
          sender_name?: string
          sender_role?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_messages_reply_to_fkey"
            columns: ["reply_to"]
            isOneToOne: false
            referencedRelation: "admin_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_password_audit_logs: {
        Row: {
          action: string
          actor_email: string | null
          actor_id: string | null
          actor_role: string | null
          created_at: string
          details: NonNullable<Json>
          id: string
          ip_address: string | null
          success: boolean
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_email?: string | null
          actor_id?: string | null
          actor_role?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          ip_address?: string | null
          success: boolean
          user_agent?: string | null
        }
        Update: {
          action?: string
          actor_email?: string | null
          actor_id?: string | null
          actor_role?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          ip_address?: string | null
          success?: boolean
          user_agent?: string | null
        }
        Relationships: []
      }
      admin_password_change_logs: {
        Row: {
          admin_email: string | null
          admin_id: string
          admin_name: string | null
          admin_role: string | null
          changed_at: string
          id: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          admin_email?: string | null
          admin_id: string
          admin_name?: string | null
          admin_role?: string | null
          changed_at?: string
          id?: string
          user_agent?: string | null
        }
        Update: {
          admin_email?: string | null
          admin_id?: string
          admin_name?: string | null
          admin_role?: string | null
          changed_at?: string
          id?: string
          user_agent?: string | null
        }
        Relationships: []
      }
      admin_sessions: {
        Row: {
          admin_id: string
          browser: string | null
          city: string | null
          community_name: string | null
          continent: string | null
          country: string | null
          created_at: string
          device_type: string | null
          id: string
          ip_address: string | null
          is_active: boolean
          latitude: number | null
          local_government: string | null
          login_at: string
          logout_at: string | null
          longitude: number | null
          os: string | null
          region: string | null
          state_name: string | null
          street_name: string | null
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          admin_id: string
          browser?: string | null
          city?: string | null
          community_name?: string | null
          continent?: string | null
          country?: string | null
          created_at?: string
          device_type?: string | null
          id?: string
          ip_address?: string | null
          is_active?: boolean
          latitude?: number | null
          local_government?: string | null
          login_at?: string
          logout_at?: string | null
          longitude?: number | null
          os?: string | null
          region?: string | null
          state_name?: string | null
          street_name?: string | null
          user_agent?: string | null
        }
        Update: {
          admin_id?: string
          browser?: string | null
          city?: string | null
          community_name?: string | null
          continent?: string | null
          country?: string | null
          created_at?: string
          device_type?: string | null
          id?: string
          ip_address?: string | null
          is_active?: boolean
          latitude?: number | null
          local_government?: string | null
          login_at?: string
          logout_at?: string | null
          longitude?: number | null
          os?: string | null
          region?: string | null
          state_name?: string | null
          street_name?: string | null
          user_agent?: string | null
        }
        Relationships: []
      }
      advance_payment_transactions: {
        Row: {
          amount: number
          balance_after: number
          balance_before: number
          billing_month: string | null
          created_at: string
          customer_id: string
          id: string
          months_covered: Json | null
          notes: string | null
          payment_request_id: string | null
          transaction_type: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          balance_after: number
          balance_before: number
          billing_month?: string | null
          created_at?: string
          customer_id: string
          id?: string
          months_covered?: Json | null
          notes?: string | null
          payment_request_id?: string | null
          transaction_type: string
        }
        Update: {
          amount?: number
          balance_after?: number
          balance_before?: number
          billing_month?: string | null
          created_at?: string
          customer_id?: string
          id?: string
          months_covered?: Json | null
          notes?: string | null
          payment_request_id?: string | null
          transaction_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "advance_payment_transactions_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "advance_payment_transactions_payment_request_id_fkey"
            columns: ["payment_request_id"]
            isOneToOne: false
            referencedRelation: "payment_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      announcements: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          message_body: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          message_body: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          message_body?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      backup_runs: {
        Row: {
          created_at: string
          csv_path: string | null
          error: string | null
          formats: string[]
          id: string
          mode: string
          pdf_path: string | null
          row_counts: NonNullable<Json>
          status: string
          total_bytes: number
          total_rows: number
          triggered_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          csv_path?: string | null
          error?: string | null
          formats?: string[]
          id?: string
          mode?: string
          pdf_path?: string | null
          row_counts?: NonNullable<Json>
          status?: string
          total_bytes?: number
          total_rows?: number
          triggered_by?: string | null
        }
        Update: {
          created_at?: string
          csv_path?: string | null
          error?: string | null
          formats?: string[]
          id?: string
          mode?: string
          pdf_path?: string | null
          row_counts?: NonNullable<Json>
          status?: string
          total_bytes?: number
          total_rows?: number
          triggered_by?: string | null
        }
        Relationships: []
      }
      bill_email_batches: {
        Row: {
          billing_month: string
          created_at: string
          created_by: string | null
          estate_id: string | null
          estate_name: string | null
          id: string
          scope: string
          status: string
          street_id: string | null
          street_name: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          billing_month: string
          created_at?: string
          created_by?: string | null
          estate_id?: string | null
          estate_name?: string | null
          id?: string
          scope?: string
          status?: string
          street_id?: string | null
          street_name?: string | null
          updated_at?: string
        }
        Update: {
          billing_month?: string
          created_at?: string
          created_by?: string | null
          estate_id?: string | null
          estate_name?: string | null
          id?: string
          scope?: string
          status?: string
          street_id?: string | null
          street_name?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      bill_email_queue: {
        Row: {
          amount_due: number
          attempts: number
          batch_id: string
          bill_reference: string
          billing_month: string
          created_at: string
          customer_email: string | null
          customer_id: string
          customer_name: string
          estate_name: string | null
          fail_reason: string | null
          house_number: string | null
          id: string
          scheduled_date: string
          sent_at: string | null
          status: string
          street_name: string | null
        }
        ComputedFields: never
        Insert: {
          amount_due?: number
          attempts?: number
          batch_id: string
          bill_reference: string
          billing_month: string
          created_at?: string
          customer_email?: string | null
          customer_id: string
          customer_name: string
          estate_name?: string | null
          fail_reason?: string | null
          house_number?: string | null
          id?: string
          scheduled_date: string
          sent_at?: string | null
          status?: string
          street_name?: string | null
        }
        Update: {
          amount_due?: number
          attempts?: number
          batch_id?: string
          bill_reference?: string
          billing_month?: string
          created_at?: string
          customer_email?: string | null
          customer_id?: string
          customer_name?: string
          estate_name?: string | null
          fail_reason?: string | null
          house_number?: string | null
          id?: string
          scheduled_date?: string
          sent_at?: string | null
          status?: string
          street_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bill_email_queue_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "bill_email_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      bill_generation_runs: {
        Row: {
          admin_id: string | null
          billing_month: string
          bills_created: number
          bills_skipped: number
          bills_updated: number
          created_at: string
          email_failed: number
          email_sent: number
          estate_id: string | null
          generated_by: string
          id: string
          notes: string | null
          notification_channels: string[]
          status: string
          total_amount: number
          total_customers: number
          whatsapp_failed: number
          whatsapp_sent: number
        }
        ComputedFields: never
        Insert: {
          admin_id?: string | null
          billing_month: string
          bills_created?: number
          bills_skipped?: number
          bills_updated?: number
          created_at?: string
          email_failed?: number
          email_sent?: number
          estate_id?: string | null
          generated_by: string
          id?: string
          notes?: string | null
          notification_channels?: string[]
          status?: string
          total_amount?: number
          total_customers?: number
          whatsapp_failed?: number
          whatsapp_sent?: number
        }
        Update: {
          admin_id?: string | null
          billing_month?: string
          bills_created?: number
          bills_skipped?: number
          bills_updated?: number
          created_at?: string
          email_failed?: number
          email_sent?: number
          estate_id?: string | null
          generated_by?: string
          id?: string
          notes?: string | null
          notification_channels?: string[]
          status?: string
          total_amount?: number
          total_customers?: number
          whatsapp_failed?: number
          whatsapp_sent?: number
        }
        Relationships: []
      }
      customer_bills: {
        Row: {
          amount: number
          billing_month: string
          created_at: string
          customer_id: string
          due_date: string
          id: string
          is_pre_digital: boolean
          paid_amount: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          billing_month: string
          created_at?: string
          customer_id: string
          due_date: string
          id?: string
          is_pre_digital?: boolean
          paid_amount?: number
          status?: string
          updated_at?: string
        }
        Update: {
          amount?: number
          billing_month?: string
          created_at?: string
          customer_id?: string
          due_date?: string
          id?: string
          is_pre_digital?: boolean
          paid_amount?: number
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_bills_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_dva_history: {
        Row: {
          account_name: string
          account_number: string
          bank_name: string
          created_at: string
          customer_id: string
          deactivated_at: string
          deactivation_reason: string | null
          id: string
          paystack_customer_code: string | null
        }
        ComputedFields: never
        Insert: {
          account_name: string
          account_number: string
          bank_name: string
          created_at?: string
          customer_id: string
          deactivated_at?: string
          deactivation_reason?: string | null
          id?: string
          paystack_customer_code?: string | null
        }
        Update: {
          account_name?: string
          account_number?: string
          bank_name?: string
          created_at?: string
          customer_id?: string
          deactivated_at?: string
          deactivation_reason?: string | null
          id?: string
          paystack_customer_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_dva_history_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_edit_logs: {
        Row: {
          customer_id: string
          edited_at: string
          field_name: string
          id: string
          is_read: boolean
          new_value: string | null
          old_value: string | null
        }
        ComputedFields: never
        Insert: {
          customer_id: string
          edited_at?: string
          field_name: string
          id?: string
          is_read?: boolean
          new_value?: string | null
          old_value?: string | null
        }
        Update: {
          customer_id?: string
          edited_at?: string
          field_name?: string
          id?: string
          is_read?: boolean
          new_value?: string | null
          old_value?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_edit_logs_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_login_logs: {
        Row: {
          customer_full_name: string | null
          customer_id: string | null
          customer_unique_id: string | null
          device_type: string | null
          id: string
          ip_address: string | null
          logged_in_at: string
          login_method: string | null
          success: boolean
          user_agent: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          customer_full_name?: string | null
          customer_id?: string | null
          customer_unique_id?: string | null
          device_type?: string | null
          id?: string
          ip_address?: string | null
          logged_in_at?: string
          login_method?: string | null
          success?: boolean
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          customer_full_name?: string | null
          customer_id?: string | null
          customer_unique_id?: string | null
          device_type?: string | null
          id?: string
          ip_address?: string | null
          logged_in_at?: string
          login_method?: string | null
          success?: boolean
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_login_logs_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          advance_balance: number
          advance_months_covered: Json | null
          business_name: string | null
          contact_person_email: string | null
          contact_person_first_name: string | null
          contact_person_last_name: string | null
          contact_person_mobile: string | null
          contact_person_position: string | null
          contact_person_whatsapp: string | null
          created_at: string
          credit_balance: number
          email: string | null
          full_name: string
          housing_number_id: string
          id: string
          identity_verified_at: string | null
          mobile_number: string | null
          password_set_at: string | null
          paystack_customer_code: string | null
          paystack_dva_account_name: string | null
          paystack_dva_account_number: string | null
          paystack_dva_bank_name: string | null
          pre_onboarding_paid_months: string[]
          property_spaces: Json | null
          qr_pasted: boolean
          qr_printed: boolean
          title: string | null
          unique_id: number
          updated_at: string
          user_id: string | null
          whatsapp_invalid: boolean
          whatsapp_number: string | null
        }
        ComputedFields: never
        Insert: {
          advance_balance?: number
          advance_months_covered?: Json | null
          business_name?: string | null
          contact_person_email?: string | null
          contact_person_first_name?: string | null
          contact_person_last_name?: string | null
          contact_person_mobile?: string | null
          contact_person_position?: string | null
          contact_person_whatsapp?: string | null
          created_at?: string
          credit_balance?: number
          email?: string | null
          full_name: string
          housing_number_id: string
          id?: string
          identity_verified_at?: string | null
          mobile_number?: string | null
          password_set_at?: string | null
          paystack_customer_code?: string | null
          paystack_dva_account_name?: string | null
          paystack_dva_account_number?: string | null
          paystack_dva_bank_name?: string | null
          pre_onboarding_paid_months?: string[]
          property_spaces?: Json | null
          qr_pasted?: boolean
          qr_printed?: boolean
          title?: string | null
          unique_id?: number
          updated_at?: string
          user_id?: string | null
          whatsapp_invalid?: boolean
          whatsapp_number?: string | null
        }
        Update: {
          advance_balance?: number
          advance_months_covered?: Json | null
          business_name?: string | null
          contact_person_email?: string | null
          contact_person_first_name?: string | null
          contact_person_last_name?: string | null
          contact_person_mobile?: string | null
          contact_person_position?: string | null
          contact_person_whatsapp?: string | null
          created_at?: string
          credit_balance?: number
          email?: string | null
          full_name?: string
          housing_number_id?: string
          id?: string
          identity_verified_at?: string | null
          mobile_number?: string | null
          password_set_at?: string | null
          paystack_customer_code?: string | null
          paystack_dva_account_name?: string | null
          paystack_dva_account_number?: string | null
          paystack_dva_bank_name?: string | null
          pre_onboarding_paid_months?: string[]
          property_spaces?: Json | null
          qr_pasted?: boolean
          qr_printed?: boolean
          title?: string | null
          unique_id?: number
          updated_at?: string
          user_id?: string | null
          whatsapp_invalid?: boolean
          whatsapp_number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customers_housing_number_id_fkey"
            columns: ["housing_number_id"]
            isOneToOne: false
            referencedRelation: "housing_numbers"
            referencedColumns: ["id"]
          },
        ]
      }
      debt_snapshots: {
        Row: {
          arrears_amount: number
          captured_at: string
          credit_balance: number
          customer_id: string
          estate_id: string
          id: string
          outstanding_debt: number
          snapshot_month: string
          street_id: string
        }
        ComputedFields: never
        Insert: {
          arrears_amount?: number
          captured_at?: string
          credit_balance?: number
          customer_id: string
          estate_id: string
          id?: string
          outstanding_debt?: number
          snapshot_month: string
          street_id: string
        }
        Update: {
          arrears_amount?: number
          captured_at?: string
          credit_balance?: number
          customer_id?: string
          estate_id?: string
          id?: string
          outstanding_debt?: number
          snapshot_month?: string
          street_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "debt_snapshots_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debt_snapshots_estate_id_fkey"
            columns: ["estate_id"]
            isOneToOne: false
            referencedRelation: "estates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debt_snapshots_street_id_fkey"
            columns: ["street_id"]
            isOneToOne: false
            referencedRelation: "streets"
            referencedColumns: ["id"]
          },
        ]
      }
      deleted_customer_payments: {
        Row: {
          amount: number
          archived_at: string
          customer_business_name: string | null
          customer_email: string | null
          customer_full_name: string
          customer_mobile: string | null
          customer_unique_id: number | null
          deleted_by: string | null
          dva_account_name: string | null
          dva_account_number: string | null
          dva_bank_name: string | null
          estate_name: string | null
          housing_number: string | null
          id: string
          original_customer_id: string
          paid_at: string | null
          payment_channel: string | null
          payment_request_id: string | null
          paystack_customer_code: string | null
          paystack_reference: string | null
          source: string
          street_name: string | null
          transaction_fee: number
        }
        ComputedFields: never
        Insert: {
          amount?: number
          archived_at?: string
          customer_business_name?: string | null
          customer_email?: string | null
          customer_full_name: string
          customer_mobile?: string | null
          customer_unique_id?: number | null
          deleted_by?: string | null
          dva_account_name?: string | null
          dva_account_number?: string | null
          dva_bank_name?: string | null
          estate_name?: string | null
          housing_number?: string | null
          id?: string
          original_customer_id: string
          paid_at?: string | null
          payment_channel?: string | null
          payment_request_id?: string | null
          paystack_customer_code?: string | null
          paystack_reference?: string | null
          source?: string
          street_name?: string | null
          transaction_fee?: number
        }
        Update: {
          amount?: number
          archived_at?: string
          customer_business_name?: string | null
          customer_email?: string | null
          customer_full_name?: string
          customer_mobile?: string | null
          customer_unique_id?: number | null
          deleted_by?: string | null
          dva_account_name?: string | null
          dva_account_number?: string | null
          dva_bank_name?: string | null
          estate_name?: string | null
          housing_number?: string | null
          id?: string
          original_customer_id?: string
          paid_at?: string | null
          payment_channel?: string | null
          payment_request_id?: string | null
          paystack_customer_code?: string | null
          paystack_reference?: string | null
          source?: string
          street_name?: string | null
          transaction_fee?: number
        }
        Relationships: []
      }
      dev_access_logs: {
        Row: {
          accessed_at: string
          customer_id: string | null
          customer_unique_id: number
          id: string
          ip_address: string | null
        }
        ComputedFields: never
        Insert: {
          accessed_at?: string
          customer_id?: string | null
          customer_unique_id: number
          id?: string
          ip_address?: string | null
        }
        Update: {
          accessed_at?: string
          customer_id?: string | null
          customer_unique_id?: number
          id?: string
          ip_address?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "dev_access_logs_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      developer_gate_settings: {
        Row: {
          id: number
          is_locked: boolean
          message: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: number
          is_locked?: boolean
          message?: string
          updated_at?: string
        }
        Update: {
          id?: number
          is_locked?: boolean
          message?: string
          updated_at?: string
        }
        Relationships: []
      }
      email_daily_usage: {
        Row: {
          emails_sent: number
          updated_at: string
          usage_date: string
        }
        ComputedFields: never
        Insert: {
          emails_sent?: number
          updated_at?: string
          usage_date: string
        }
        Update: {
          emails_sent?: number
          updated_at?: string
          usage_date?: string
        }
        Relationships: []
      }
      estates: {
        Row: {
          created_at: string
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      expenses: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          expense_date: string
          id: string
          narration: string
          receipt_path: string | null
          receipt_url: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          expense_date: string
          id?: string
          narration: string
          receipt_path?: string | null
          receipt_url?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          expense_date?: string
          id?: string
          narration?: string
          receipt_path?: string | null
          receipt_url?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      housing_numbers: {
        Row: {
          bedroom_units: number | null
          created_at: string
          housing_subtype: string
          housing_type: string
          id: string
          number: string
          street_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bedroom_units?: number | null
          created_at?: string
          housing_subtype: string
          housing_type: string
          id?: string
          number: string
          street_id: string
          updated_at?: string
        }
        Update: {
          bedroom_units?: number | null
          created_at?: string
          housing_subtype?: string
          housing_type?: string
          id?: string
          number?: string
          street_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "housing_numbers_street_id_fkey"
            columns: ["street_id"]
            isOneToOne: false
            referencedRelation: "streets"
            referencedColumns: ["id"]
          },
        ]
      }
      internal_cron_secrets: {
        Row: {
          created_at: string
          name: string
          secret: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          name: string
          secret: string
        }
        Update: {
          created_at?: string
          name?: string
          secret?: string
        }
        Relationships: []
      }
      notification_logs: {
        Row: {
          channel: string
          created_at: string
          customer_id: string
          delivered_at: string | null
          error_message: string | null
          id: string
          is_read: boolean
          message_content: string | null
          sent_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          channel: string
          created_at?: string
          customer_id: string
          delivered_at?: string | null
          error_message?: string | null
          id?: string
          is_read?: boolean
          message_content?: string | null
          sent_at?: string | null
          status?: string
        }
        Update: {
          channel?: string
          created_at?: string
          customer_id?: string
          delivered_at?: string | null
          error_message?: string | null
          id?: string
          is_read?: boolean
          message_content?: string | null
          sent_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_logs_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      password_reset_codes: {
        Row: {
          code_hash: string
          created_at: string
          customer_id: string
          expires_at: string
          id: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          code_hash: string
          created_at?: string
          customer_id: string
          expires_at: string
          id?: string
          used_at?: string | null
        }
        Update: {
          code_hash?: string
          created_at?: string
          customer_id?: string
          expires_at?: string
          id?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "password_reset_codes_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_notifications: {
        Row: {
          amount_paid: number
          created_at: string
          customer_id: string | null
          customer_name: string | null
          estate_name: string | null
          id: string
          is_read: boolean
          paid_at: string
          payment_channel: string
          payment_id: string | null
          payment_ref: string | null
          street_name: string | null
          transaction_fee: number
        }
        ComputedFields: never
        Insert: {
          amount_paid: number
          created_at?: string
          customer_id?: string | null
          customer_name?: string | null
          estate_name?: string | null
          id?: string
          is_read?: boolean
          paid_at: string
          payment_channel: string
          payment_id?: string | null
          payment_ref?: string | null
          street_name?: string | null
          transaction_fee?: number
        }
        Update: {
          amount_paid?: number
          created_at?: string
          customer_id?: string | null
          customer_name?: string | null
          estate_name?: string | null
          id?: string
          is_read?: boolean
          paid_at?: string
          payment_channel?: string
          payment_id?: string | null
          payment_ref?: string | null
          street_name?: string | null
          transaction_fee?: number
        }
        Relationships: []
      }
      payment_requests: {
        Row: {
          admin_id: string
          allocation_months: Json | null
          amount: number
          created_at: string
          customer_id: string
          id: string
          paid_at: string | null
          paystack_reference: string | null
          refund_reference: string | null
          refunded_at: string | null
          remaining_months: Json | null
          status: string
          updated_at: string
          verify_token: string
        }
        ComputedFields: never
        Insert: {
          admin_id: string
          allocation_months?: Json | null
          amount: number
          created_at?: string
          customer_id: string
          id?: string
          paid_at?: string | null
          paystack_reference?: string | null
          refund_reference?: string | null
          refunded_at?: string | null
          remaining_months?: Json | null
          status?: string
          updated_at?: string
          verify_token?: string
        }
        Update: {
          admin_id?: string
          allocation_months?: Json | null
          amount?: number
          created_at?: string
          customer_id?: string
          id?: string
          paid_at?: string | null
          paystack_reference?: string | null
          refund_reference?: string | null
          refunded_at?: string | null
          remaining_months?: Json | null
          status?: string
          updated_at?: string
          verify_token?: string
        }
        Relationships: []
      }
      paystack_webhook_events: {
        Row: {
          created_at: string
          event_type: string
          id: string
          payload: Json | null
          processed_at: string
          reference: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_type: string
          id?: string
          payload?: Json | null
          processed_at?: string
          reference: string
        }
        Update: {
          created_at?: string
          event_type?: string
          id?: string
          payload?: Json | null
          processed_at?: string
          reference?: string
        }
        Relationships: []
      }
      price_audit_log: {
        Row: {
          action: string
          admin_id: string
          created_at: string
          housing_subtype: string
          housing_type: string
          id: string
          new_price: number | null
          old_price: number | null
        }
        ComputedFields: never
        Insert: {
          action: string
          admin_id: string
          created_at?: string
          housing_subtype: string
          housing_type: string
          id?: string
          new_price?: number | null
          old_price?: number | null
        }
        Update: {
          action?: string
          admin_id?: string
          created_at?: string
          housing_subtype?: string
          housing_type?: string
          id?: string
          new_price?: number | null
          old_price?: number | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          alternative_phone_number: string | null
          created_at: string
          customer_number: number
          email: string
          full_name: string | null
          id: string
          phone_number: string | null
          role: Database["public"]["Enums"]["app_role"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alternative_phone_number?: string | null
          created_at?: string
          customer_number?: number
          email: string
          full_name?: string | null
          id: string
          phone_number?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
        }
        Update: {
          alternative_phone_number?: string | null
          created_at?: string
          customer_number?: number
          email?: string
          full_name?: string | null
          id?: string
          phone_number?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
        }
        Relationships: []
      }
      property_pricing: {
        Row: {
          created_at: string
          housing_subtype: string
          housing_type: string
          id: string
          price: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          housing_subtype: string
          housing_type: string
          id?: string
          price?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          housing_subtype?: string
          housing_type?: string
          id?: string
          price?: number
          updated_at?: string
        }
        Relationships: []
      }
      streets: {
        Row: {
          created_at: string
          estate_id: string
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          estate_id: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          estate_id?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "streets_estate_id_fkey"
            columns: ["estate_id"]
            isOneToOne: false
            referencedRelation: "estates"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      apply_credit_balance_to_outstanding: {
        Args: { _customer_id: string }
        Returns: {
          applied_total: number
          bills_cleared: number
        }[]
      }
      extract_raw_paystack_ref: { Args: { ref: string }; Returns: string }
      get_customer_space_pricing: {
        Args: Record<PropertyKey, never>
        Returns: {
          category: string
          customer_id: string
          monthly_total: number
          price_per_unit: number
          property_type: string
          units_occupied: number
        }[]
      }
      get_receipt_verification: {
        Args: { _token: string }
        Returns: {
          allocation_months: Json
          amount: number
          billing_period: string
          created_at: string
          customer_address: string
          customer_display_name: string
          customer_email_masked: string
          customer_phone_masked: string
          customer_unique_id: string
          paid_at: string
          payment_channel: string
          paystack_reference: string
          receipt_id: string
          remaining_months: Json
          status: string
          total_paid: number
          transaction_fee: number
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_admin_or_super_admin: { Args: { _user_id: string }; Returns: boolean }
      lookup_receipt_by_id: { Args: { _receipt_id: string }; Returns: string }
      sweep_all_credit_balances_to_arrears: {
        Args: Record<PropertyKey, never>
        Returns: {
          bills_cleared: number
          customers_processed: number
          total_applied: number
        }[]
      }
    }
    Enums: {
      app_role: "admin" | "customer" | "super_admin"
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
    Enums: {
      app_role: ["admin", "customer", "super_admin"],
    },
  },
} as const
