export interface AdminOutdoorCustomer {
  id: number;
  branch_id: number;
  branch_name: string;
  branch_code: string;
  marketing_employee_id: number;
  marketing_employee_name: string;
  marketing_employee_code: string;
  customer_name: string;
  phone?: string;
  dob?: string;
  anniversary_date?: string;
  is_converted: boolean;
  interested_in?: string;
  has_google_review: boolean;
  google_review_rating?: number;
  google_review_text?: string;
  area_name?: string;
  scheme_name?: string;
  date: string;
  status: string;
  approval_status?: string;
  rejection_reason?: string;
  notes?: string;
}

export interface AdminOutdoorDuty {
  id: number;
  branch_id: number;
  branch_name: string;
  branch_code: string;
  employee_id: number;
  employee_name: string;
  employee_code: string;
  designation: string;
  department: string;
  date: string;
  area?: string;
  scheme_name?: string;
  customers_attended_count: number;
  converted_customers_count: number;
  google_ratings_count: number;
  photo_url?: string;
  photo_urls: string[];
  notes?: string;
  status: string;
  customers: AdminOutdoorCustomer[];
  created_at?: string;
}

export interface AdminOutdoorOverview {
  total_duties: number;
  total_attended: number;
  total_converted: number;
  total_google_ratings: number;
  total_photos: number;
  conversion_rate: number;
  branch_metrics: {
    branch_id: number;
    branch_name: string;
    branch_code: string;
    duties_count: number;
    attended_count: number;
    converted_count: number;
    google_ratings_count: number;
    conversion_rate: number;
  }[];
}

export interface LightboxState {
  photos: string[];
  currentIndex: number;
  title: string;
  subtitle: string;
  date?: string;
}
