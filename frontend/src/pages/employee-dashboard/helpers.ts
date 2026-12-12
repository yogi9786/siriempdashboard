import { CustomerActivity } from '../../types';

export const getSubrecordDetails = (breakdownStr?: string | null) => {
  let hasScheme = false;
  let schemePlan = '';
  let schemeMonthly: string | number = '';
  let hasReview = false;
  let reviewRating = 5;
  let reviewText = '';
  let reviewScreenshot = '';
  let hasFeedback = false;
  let feedbackRating = 5;
  let feedbackText = '';
  let hasVideoReview = false;
  let videosCount = 1;
  let videoTitle = '';
  let videoScreenshot = '';
  let productId = '';
  let productName = '';
  let productCategory = '';
  let productType = '';
  let noteNotificationDate = '';
  let schemeReminderDate = '';

  if (breakdownStr) {
    try {
      const parsed = JSON.parse(breakdownStr);
      if (Array.isArray(parsed) && parsed.length > 0) {
        for (const item of parsed) {
          if (!productId && (item.product_id || item.tag_no)) {
            productId = item.product_id || item.tag_no;
          }
          if (!productName && (item.product_name || item.item_name)) {
            productName = item.product_name || item.item_name;
          }
          if (!productCategory && (item.product_category || item.counter)) {
            productCategory = item.product_category || item.counter;
          }
          if (!productType && (item.product_type || item.item_type)) {
            productType = item.product_type || item.item_type;
          }
          if (!noteNotificationDate && item.note_notification_date) {
            noteNotificationDate = item.note_notification_date;
          }
          if (!schemeReminderDate && item.scheme_reminder_date) {
            schemeReminderDate = item.scheme_reminder_date;
          }
          if (!hasScheme && (item.has_scheme || item.scheme_name)) {
            hasScheme = true;
            schemePlan = item.scheme_name || '';
            schemeMonthly = item.scheme_amount || '';
          }
          if (!hasReview && (item.has_google_review || item.google_review_text || item.google_review_screenshot)) {
            hasReview = true;
            reviewRating = item.google_review_rating || 5;
            reviewText = item.google_review_text || '';
            reviewScreenshot = item.google_review_screenshot || item.screenshot_url || '';
          }
          if (!hasFeedback && (item.has_customer_feedback || item.feedback_text)) {
            hasFeedback = true;
            feedbackRating = item.feedback_rating || 5;
            feedbackText = item.feedback_text || '';
          }
          if (!hasVideoReview && (item.has_video_review || item.video_title || item.video_screenshot)) {
            hasVideoReview = true;
            videosCount = item.videos_count ? Number(item.videos_count) : 1;
            videoTitle = item.video_title || '';
            videoScreenshot = item.video_screenshot || item.screenshot_url || '';
          }
        }
      } else if (typeof parsed === 'object') {
        productId = parsed.product_id || '';
        hasScheme = Boolean(parsed.goldScheme?.enrolled);
        schemePlan = parsed.goldScheme?.planName || '';
        schemeMonthly = parsed.goldScheme?.monthlyAmount || '';
        hasReview = Boolean(parsed.googleReview?.submitted);
        reviewRating = parsed.googleReview?.rating || 5;
        reviewText = parsed.googleReview?.reviewText || '';
        reviewScreenshot = parsed.googleReview?.screenshot_url || '';
        hasFeedback = Boolean(parsed.feedback?.rating);
        feedbackRating = parsed.feedback?.rating || 5;
        feedbackText = parsed.feedback?.comments || '';
      }
    } catch {}
  }
  return {
    hasScheme,
    schemePlan,
    schemeMonthly,
    hasReview,
    reviewRating,
    reviewText,
    reviewScreenshot,
    hasFeedback,
    feedbackRating,
    feedbackText,
    hasVideoReview,
    videosCount,
    videoTitle,
    videoScreenshot,
    productId,
    productName,
    productCategory,
    productType,
    noteNotificationDate,
    schemeReminderDate,
  };
};

export const isOutdoorActivity = (act: CustomerActivity): boolean => {
  if (act.status === 'Outdoor Marketing') return true;
  if (act.notes && act.notes.includes('[Outdoor Marketing')) return true;
  if (act.breakdown) {
    try {
      const parsed = JSON.parse(act.breakdown);
      if (Array.isArray(parsed) && parsed.some((p: any) => p.is_outdoor)) return true;
    } catch {}
  }
  return false;
};
