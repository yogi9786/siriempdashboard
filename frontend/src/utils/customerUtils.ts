import { CustomerActivity, CustomerDetailItem } from '../types';

/**
 * Parses the breakdown string (JSON array or legacy pipe-delimited text)
 * into a structured array of CustomerDetailItem.
 */
export const parseCustomerBreakdown = (
  breakdownStr?: string | null,
  fallbackCount: number = 1,
  defaultStatus: string = 'Window Shopping',
  fallbackName?: string,
  fallbackPhone?: string,
  fallbackDob?: string,
  fallbackAnniv?: string,
  fallbackVal?: number,
  fallbackWhatsapp?: string,
  fallbackVisitSource?: string,
  fallbackVisitSourceNote?: string
): CustomerDetailItem[] => {
  if (fallbackCount === 0) return [];

  const normalizeStatus = (st?: string | null): string => {
    if (!st || st === 'Window Shopping' || st === 'Window Shopping') return 'Window Shopping';
    return st;
  };

  if (breakdownStr && breakdownStr.trim()) {
    try {
      const parsed = JSON.parse(breakdownStr);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((item, idx) => ({
          id: item.id || idx + 1,
          name: item.name || '',
          phone: item.phone || '',
          whatsapp_number: item.whatsapp_number || (idx === 0 ? fallbackWhatsapp || '' : ''),
          visit_source: item.visit_source || (idx === 0 ? fallbackVisitSource || '' : ''),
          visit_source_note: item.visit_source_note || (idx === 0 ? fallbackVisitSourceNote || '' : ''),
          dob: item.dob || '',
          anniversary: item.anniversary || '',
          status: normalizeStatus(item.status || defaultStatus),
          exchange_type: item.exchange_type || (item.status === 'Exchange' ? 'Gold' : undefined),
          sold_image_url: item.sold_image_url || '',
          product_id: item.product_id || '',
          product_name: item.product_name || '',
          product_value: item.product_value !== undefined && item.product_value !== null ? item.product_value : '',
          notes: item.notes || '',
          supported_by_type: item.supported_by_type || '',
          supported_by_note: item.supported_by_note || '',
          referred_to_other_counter: Boolean(item.referred_to_other_counter),
          referred_counter_note: item.referred_counter_note || '',
          is_random_visit: Boolean(item.is_random_visit),
          // Schemes Closed
          has_scheme: Boolean(item.has_scheme || item.scheme_name),
          scheme_name: item.scheme_name || '',
          scheme_amount: item.scheme_amount !== undefined && item.scheme_amount !== null ? item.scheme_amount : '',
          scheme_reminder_date: item.scheme_reminder_date || '',
          scheme_notes: item.scheme_notes || '',
          // Google Reviews
          has_google_review: Boolean(item.has_google_review || item.google_review_text),
          google_review_rating: item.google_review_rating ? Number(item.google_review_rating) : 5,
          google_review_text: item.google_review_text || '',
          google_review_screenshot: item.google_review_screenshot || item.screenshot_url || '',
          // Video Reviews
          has_video_review: Boolean(item.has_video_review || item.video_title || item.video_screenshot),
          videos_count: item.videos_count ? Number(item.videos_count) : 1,
          video_title: item.video_title || '',
          video_url: item.video_url || '',
          video_screenshot: item.video_screenshot || '',
          // Customer Direct Feedback
          has_customer_feedback: Boolean(item.has_customer_feedback || item.feedback_text || item.feedback_screenshot || item.customer_feedback_proof),
          feedback_rating: item.feedback_rating ? Number(item.feedback_rating) : 5,
          feedback_text: item.feedback_text || '',
          feedback_screenshot: item.feedback_screenshot || item.customer_feedback_proof || '',
        }));
      }
    } catch {
      // Legacy pipe-separated breakdown string format
      const parts = breakdownStr.split('|').map((s) => s.trim());
      if (parts.length > 0) {
        return parts.map((part, idx) => {
          let st = part;
          const colonIdx = part.indexOf(':');
          if (colonIdx !== -1) {
            st = part.substring(colonIdx + 1).trim();
          }
          return {
            id: idx + 1,
            name: idx === 0 && fallbackName && !fallbackName.startsWith('Customer Interaction') ? fallbackName : '',
            phone: idx === 0 ? fallbackPhone || '' : '',
            whatsapp_number: idx === 0 ? fallbackWhatsapp || '' : '',
            visit_source: idx === 0 ? fallbackVisitSource || '' : '',
            visit_source_note: idx === 0 ? fallbackVisitSourceNote || '' : '',
            dob: idx === 0 ? fallbackDob || '' : '',
            anniversary: idx === 0 ? fallbackAnniv || '' : '',
            status: normalizeStatus(st || defaultStatus),
            exchange_type: 'Gold',
            sold_image_url: '',
            product_value: idx === 0 && fallbackVal ? fallbackVal : '',
            notes: '',
            has_scheme: false,
            scheme_name: '',
            scheme_amount: '',
            scheme_reminder_date: '',
            scheme_notes: '',
            has_google_review: false,
            google_review_rating: 5,
            google_review_text: '',
            google_review_screenshot: '',
            has_video_review: false,
            videos_count: 1,
            video_title: '',
            video_url: '',
            video_screenshot: '',
            has_customer_feedback: false,
            feedback_rating: 5,
            feedback_text: '',
            feedback_screenshot: '',
          };
        });
      }
    }
  }

  // Fallback generation based on count
  return Array.from({ length: Math.max(1, fallbackCount) }, (_, i) => ({
    id: i + 1,
    name: i === 0 && fallbackName && !fallbackName.startsWith('Customer Interaction') ? fallbackName : '',
    phone: i === 0 ? fallbackPhone || '' : '',
    whatsapp_number: i === 0 ? fallbackWhatsapp || '' : '',
    visit_source: i === 0 ? fallbackVisitSource || '' : '',
    visit_source_note: i === 0 ? fallbackVisitSourceNote || '' : '',
    dob: i === 0 ? fallbackDob || '' : '',
    anniversary: i === 0 ? fallbackAnniv || '' : '',
    status: normalizeStatus(defaultStatus),
    exchange_type: 'Gold',
    sold_image_url: '',
    product_value: i === 0 && fallbackVal ? fallbackVal : '',
    notes: '',
    has_scheme: false,
    scheme_name: '',
    scheme_amount: '',
    scheme_reminder_date: '',
    scheme_notes: '',
    has_google_review: false,
    google_review_rating: 5,
    google_review_text: '',
    google_review_screenshot: '',
    has_video_review: false,
    videos_count: 1,
    video_title: '',
    video_url: '',
    video_screenshot: '',
    has_customer_feedback: false,
    feedback_rating: 5,
    feedback_text: '',
    feedback_screenshot: '',
  }));
};

/**
 * Export customer activity list to a CSV spreadsheet file.
 */
export const exportCustomerActivitiesToCSV = (
  activities: CustomerActivity[],
  filenamePrefix: string = 'Siri_Samruddhi_Customers'
) => {
  const rows: string[][] = [
    [
      'Activity ID',
      'Activity Date',
      'Showroom Branch',
      'Employee Code',
      'Employee Name',
      'Customer Number / Sequence',
      'Customer Name',
      'Phone Number',
      'WhatsApp Number',
      'Visit Source',
      'Date of Birth (DOB)',
      'Anniversary Date',
      'Status / Outcome',
      'Product Value (INR)',
      'Scheme Closed?',
      'Scheme Name',
      'Scheme Amount (INR)',
      'Google Review Rating',
      'Google Review Feedback',
      'Customer Feedback Rating',
      'Customer Notes',
      'Overall Activity Notes',
    ],
  ];

  activities.forEach((act) => {
    const items = parseCustomerBreakdown(
      act.breakdown,
      act.customers_count || 1,
      act.status,
      act.customer_name,
      act.phone_number,
      act.dob,
      act.anniversary,
      act.product_value,
      act.whatsapp_number,
      act.visit_source,
      act.visit_source_note
    );

    if (items.length === 0) {
      // 0 customer count record
      rows.push([
        act.id.toString(),
        act.activity_date || '',
        act.branch_name || act.branch_code || '',
        act.employee_code || '',
        act.employee_name || '',
        '0',
        act.customer_name || 'No Window Shopping',
        act.phone_number || '',
        act.whatsapp_number || '',
        act.visit_source || '',
        act.dob || '',
        act.anniversary || '',
        act.status || 'Window Shopping',
        (act.product_value || 0).toString(),
        'No',
        '',
        '',
        '',
        '',
        '',
        '',
        act.notes || '',
      ]);
    } else {
      items.forEach((item, idx) => {
        rows.push([
          act.id.toString(),
          act.activity_date || '',
          act.branch_name || act.branch_code || '',
          act.employee_code || '',
          act.employee_name || '',
          `Customer #${idx + 1}`,
          item.name || (idx === 0 ? act.customer_name || 'Window Shopping Customer' : `Customer #${idx + 1}`),
          item.phone || (idx === 0 ? act.phone_number || '' : ''),
          item.whatsapp_number || (idx === 0 ? act.whatsapp_number || '' : ''),
          item.visit_source || (idx === 0 ? act.visit_source || '' : ''),
          item.dob || (idx === 0 ? act.dob || '' : ''),
          item.anniversary || (idx === 0 ? act.anniversary || '' : ''),
          item.status || act.status || 'Window Shopping',
          (item.product_value !== '' && item.product_value !== undefined ? item.product_value : idx === 0 ? act.product_value || 0 : 0).toString(),
          item.has_scheme ? 'Yes' : 'No',
          item.scheme_name || '',
          item.scheme_amount ? item.scheme_amount.toString() : '',
          item.has_google_review ? `${item.google_review_rating || 5} Stars` : '',
          item.google_review_text || '',
          item.has_customer_feedback ? `${item.feedback_rating || 5} Stars` : '',
          item.notes || '',
          idx === 0 ? act.notes || '' : '',
        ]);
      });
    }
  });

  const csvContent = rows
    .map((row) =>
      row
        .map((cell) => {
          const str = (cell ?? '').toString().replace(/"/g, '""');
          return `"${str}"`;
        })
        .join(',')
    )
    .join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const dateStr = new Date().toISOString().split('T')[0];
  link.setAttribute('href', url);
  link.setAttribute('download', `${filenamePrefix}_${dateStr}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

/**
 * Returns a human-friendly string summary of customer breakdown without any raw JSON.
 */
export const formatCleanBreakdownText = (
  breakdownStr?: string | null,
  fallbackStatus: string = 'Attended'
): string => {
  if (!breakdownStr || !breakdownStr.trim()) return fallbackStatus;
  const trimmed = breakdownStr.trim();
  
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const items = parseCustomerBreakdown(trimmed, 1, fallbackStatus);
      if (items && items.length > 0) {
        const summaries = items
          .filter((it) => it.name || it.status)
          .map((it) => (it.name ? `${it.name} (${it.status})` : it.status));
        if (summaries.length > 0) {
          return summaries.slice(0, 3).join(', ');
        }
      }
    } catch {
      return fallbackStatus;
    }
  }

  // If text contains raw JSON markers, sanitize
  if (trimmed.includes('{') || trimmed.includes('[')) {
    return fallbackStatus;
  }

  return trimmed;
};

export interface FormattedActivityNotes {
  text: string;
  whatsappQueued: boolean;
  whatsappStatus: string | null;
  outdoorArea: string | null;
  reminderDate: string | null;
}

export const formatActivityNotes = (notes?: string | null): FormattedActivityNotes => {
  if (!notes) {
    return {
      text: '',
      whatsappQueued: false,
      whatsappStatus: null,
      outdoorArea: null,
      reminderDate: null,
    };
  }

  let cleaned = notes;

  const areaMatch = cleaned.match(/\[Outdoor Marketing\s*-\s*Area:\s*([^\]]+)\]/i);
  const outdoorArea = areaMatch ? areaMatch[1].trim() : null;
  cleaned = cleaned.replace(/\[Outdoor Marketing\s*-\s*Area:[^\]]*\]/gi, '');

  const remMatch = cleaned.match(/\[Reminder:\s*([^\]]+)\]/i);
  const reminderDate = remMatch ? remMatch[1].trim() : null;
  cleaned = cleaned.replace(/\[Reminder:[^\]]*\]/gi, '');

  cleaned = cleaned.replace(/\[Outdoor Customer #\d+\]/gi, '');

  const whatsappQueued = /\[WhatsApp Dispatch Queued on Manager Approval\]/i.test(cleaned);
  cleaned = cleaned.replace(/\[WhatsApp Dispatch Queued on Manager Approval\]/gi, '');

  let whatsappStatus: string | null = null;
  const waSysMatch = cleaned.match(/\[WhatsApp System\]:\s*([^\n]+)/i);
  if (waSysMatch) {
    const rawWa = waSysMatch[1].trim();
    const countMatch = rawWa.match(/(\d+)\s+message\(s\)\s+sent/i);
    if (countMatch) {
      whatsappStatus = `WhatsApp: ${countMatch[1]} Sent`;
    } else if (/delivery warning/i.test(rawWa)) {
      whatsappStatus = 'WhatsApp: Delivery issue';
    } else if (/no messages dispatched/i.test(rawWa)) {
      whatsappStatus = 'WhatsApp: Not sent (no phone)';
    } else {
      whatsappStatus = `WhatsApp: ${rawWa}`;
    }
    cleaned = cleaned.replace(/\[WhatsApp System\]:[^\n]*/gi, '');
  }

  const text = cleaned.replace(/\n{2,}/g, '\n').trim();
  return { text, whatsappQueued, whatsappStatus, outdoorArea, reminderDate };
};
