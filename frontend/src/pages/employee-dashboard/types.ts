import { CustomerActivity } from '../../types';

export interface DetailedReviewItem {
  id: string | number;
  activityId: number;
  activityDate: string;
  customerName: string;
  phoneNumber?: string;
  productId?: string;
  productValue?: number | string;
  customerStatus: string;
  reviewType: 'SOLD' | 'REFERRED' | 'SCHEME';
  rating?: number;
  reviewText?: string;
  videosCount?: number;
  videoTitle?: string;
  photoProofUrl?: string;
  approvalStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewedByName?: string;
  rejectionReason?: string;
  pointsEarned: number;
  notes?: string;
  rawActivity: CustomerActivity;
}

export interface CustomerEntryState {
  id?: number;
  name: string;
  phone: string;
  dob: string;
  anniversary_date: string;
  follow_up_date: string;
  area_name: string;
  photo_url: string;
  has_google_review: boolean;
  google_review_rating: number;
  google_review_text: string;
  google_review_screenshot?: string;
  has_video_review?: boolean;
  video_review_title?: string;
  video_review_url?: string;
  video_review_proof?: string;
  has_customer_feedback: boolean;
  feedback_rating: number;
  feedback_text: string;
  customer_feedback_proof?: string;
  interested_gold: boolean;
  interested_diamond: boolean;
  interested_silver: boolean;
  scheme_name?: string;
  is_converted?: boolean;
  notes: string;
  note_notification_date?: string;
  updated_by_manager?: boolean;
}
