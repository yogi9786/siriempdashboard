export interface FeedbackResponseItem {
  id: number;
  form_link_id: number;
  token?: string;
  activity_id?: number;
  branch_id?: number;
  branch_name?: string;
  employee_id?: number;
  customer_name: string;
  phone_number?: string;
  whatsapp_number?: string;
  staff_name: string;
  staff_supported: string;
  product_explained: string;
  how_did_you_know: string;
  overall_rating: number;
  will_recommend: string;
  suggestions?: string;
  submitted_at: string;
}

export interface FeedbackLinkItem {
  id: number;
  token: string;
  feedback_url: string;
  activity_id?: number;
  branch_id?: number;
  branch_name?: string;
  employee_id?: number;
  staff_name?: string;
  customer_name: string;
  phone_number?: string;
  whatsapp_number?: string;
  visit_source?: string;
  initial_whatsapp_sent_at?: string;
  scheduled_send_at?: string;
  feedback_whatsapp_status: string;
  feedback_whatsapp_sent_at?: string;
  feedback_whatsapp_error?: string;
  is_submitted: boolean;
  submitted_at?: string;
}

export interface FeedbackStats {
  total_responses: number;
  average_rating: number;
  staff_supported_yes_pct: number;
  product_explained_yes_pct: number;
  will_recommend_yes_pct: number;
  pending_scheduled_links: number;
  sent_links: number;
}
