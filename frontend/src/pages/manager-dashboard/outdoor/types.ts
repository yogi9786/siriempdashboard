export interface CustomerEntryState {
  id?: number;
  name: string;
  phone: string;
  dob: string;
  anniversary_date: string;
  follow_up_date: string;
  area_name: string;
  photo_url: string;
  is_converted: boolean;
  has_google_review: boolean;
  google_review_rating: number;
  google_review_text: string;
  has_customer_feedback: boolean;
  feedback_rating: number;
  feedback_text: string;
  interested_gold: boolean;
  interested_diamond: boolean;
  interested_silver: boolean;
  scheme_name?: string;
  notes: string;
}

export interface DutyFormState {
  area: string;
  scheme_name?: string;
  customers_attended_count: number;
  converted_customers_count: number;
  google_ratings_count: number;
  photo_url: string;
  photo_urls: string[];
  notes: string;
  status: string;
  isUploadingPhotos: boolean;
  isSaving: boolean;
  attendedList: CustomerEntryState[];
  convertedList: CustomerEntryState[];
}

export interface LightboxState {
  photos: string[];
  currentIndex: number;
  title: string;
  subtitle: string;
  date?: string;
}
