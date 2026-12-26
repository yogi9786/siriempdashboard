import React, { useState, useEffect } from 'react';
import {
  Calendar,
  Phone,
  User,
  Heart,
  Gift,
  IndianRupee,
  FileText,
  CheckCircle2,
  Clock,
  XCircle,
  Sparkles,
  Award,
  Star,
  MessageSquareHeart,
  Video,
  Eye,
  ArrowUpDown,
  FileImage,
  ExternalLink,
  Compass,
  MessageSquare,
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { CustomerActivity, CustomerDetailItem } from '../../../types';
import { parseCustomerBreakdown } from '../../../utils/customerUtils';
import { ActivityNotesDisplay } from './ActivityNotesDisplay';
import { getMediaUrl } from '../../../utils/media';
import { fetchProductMetaBatch, ProductMeta, formatProductLabel } from '../../../utils/productLookup';
import { useAuth } from '../../../context/AuthContext';
import { useToast } from '../../../context/ToastContext';
import api from '../../../api/client';

const WhatsAppIcon: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
    <path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.711 2.598 2.664-.698c.97.53 1.83.812 2.796.813 3.179 0 5.767-2.587 5.768-5.766.001-3.181-2.587-5.766-5.768-5.766zm3.376 8.212c-.144.405-.837.774-1.17.824-.312.045-.717.067-1.168-.08-.288-.094-.658-.236-1.144-.45-2.072-.913-3.414-3.033-3.518-3.173-.104-.14-1.01-1.344-1.01-2.564 0-1.22.637-1.82.863-2.066.226-.246.495-.308.66-.308.165 0 .33.003.475.01.153.008.358-.058.56.427.207.497.708 1.724.77 1.849.062.125.104.271.021.437-.083.165-.124.27-.247.416-.124.145-.262.325-.374.436-.125.124-.255.26-.11.51.145.249.645 1.062 1.385 1.722.953.849 1.756 1.112 2.004 1.237.248.125.394.104.539-.063.145-.166.621-.726.786-.975.166-.249.331-.208.558-.125.228.083 1.446.682 1.694.807.248.124.414.186.475.29.063.104.063.602-.081 1.007zM12 2C6.477 2 2 6.477 2 12c0 1.89.525 3.66 1.438 5.168L2 22l4.98-1.306A9.957 9.957 0 0 0 12 22c5.523 0 10-4.477 10-10S17.523 2 12 2z" />
  </svg>
);

interface CustomerActivityViewModalProps {
  isOpen: boolean;
  onClose: () => void;
  activity: CustomerActivity | null;
  onApprove?: (activity: CustomerActivity) => void;
  onReject?: (activity: CustomerActivity) => void;
  onFollowUp?: (activity: CustomerActivity) => void;
  onFollowUpUpdated?: () => void;
}

export const CustomerActivityViewModal: React.FC<CustomerActivityViewModalProps> = ({
  isOpen,
  onClose,
  activity,
  onApprove,
  onReject,
  onFollowUp,
  onFollowUpUpdated,
}) => {
  const { user } = useAuth();
  const { success, error: toastError } = useToast();
  const userRole = (user?.role || '').toUpperCase();
  const canManageFollowUp = userRole === 'MANAGER' || userRole === 'SUPER_ADMIN';

  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [productMetaMap, setProductMetaMap] = useState<Record<string, ProductMeta>>({});
  const [showFollowupForm, setShowFollowupForm] = useState<boolean>(false);
  const [followupStatus, setFollowupStatus] = useState<string>('Followed Up');
  const [followupDate, setFollowupDate] = useState<string>('');
  const [followupNote, setFollowupNote] = useState<string>('');
  const [isSavingFollowup, setIsSavingFollowup] = useState<boolean>(false);
  const [localFollowupOverride, setLocalFollowupOverride] = useState<Partial<CustomerActivity> | null>(null);

  useEffect(() => {
    setShowFollowupForm(false);
    setLocalFollowupOverride(null);
    if (activity) {
      setFollowupStatus(activity.report_followup_status || 'Followed Up');
      setFollowupDate(activity.report_followup_date || '');
      setFollowupNote(activity.report_followup_note || '');
    }
  }, [activity?.id, isOpen]);

  const handleSaveInlineFollowup = async () => {
    if (!activity) return;
    try {
      setIsSavingFollowup(true);
      const isAdmin = userRole === 'SUPER_ADMIN';
      const endpoint = isAdmin
        ? `/api/v1/admin/reports/${activity.id}/followup`
        : `/api/v1/customers/${activity.id}/report-followup`;
      const res = await api.post(endpoint, {
        status: followupStatus,
        note: followupNote.trim() || null,
        next_followup_date: followupDate || null,
      });
      setLocalFollowupOverride({
        report_followup_status: res.data?.report_followup_status || followupStatus,
        report_followup_note: res.data?.report_followup_note ?? (followupNote.trim() || undefined),
        report_followup_date: res.data?.report_followup_date ?? (followupDate || undefined),
        report_followup_by: res.data?.report_followup_by || user?.full_name,
      });
      setShowFollowupForm(false);
      success('Follow-up reminder updated.');
      onFollowUpUpdated?.();
      window.dispatchEvent(new Event('admin-notifications-refresh'));
    } catch (err: any) {
      toastError(err?.response?.data?.detail || 'Failed to update follow-up reminder.');
    } finally {
      setIsSavingFollowup(false);
    }
  };

  useEffect(() => {
    if (!activity) return;
    const parsedItems: CustomerDetailItem[] = parseCustomerBreakdown(
      activity.breakdown,
      activity.customers_count || 1,
      activity.status,
      activity.customer_name,
      activity.phone_number,
      activity.dob,
      activity.anniversary,
      activity.product_value,
      activity.whatsapp_number,
      activity.visit_source,
      activity.visit_source_note
    );
    const missingTags = parsedItems
      .filter((item) => item.product_id && !item.product_name)
      .map((item) => item.product_id);
    if (missingTags.length > 0) {
      fetchProductMetaBatch(missingTags).then((resolved) => {
        if (Object.keys(resolved).length > 0) {
          setProductMetaMap((prev) => ({ ...prev, ...resolved }));
        }
      });
    }
  }, [activity?.id, activity?.breakdown]);

  if (!isOpen || !activity) return null;

  const items: CustomerDetailItem[] = parseCustomerBreakdown(
    activity.breakdown,
    activity.customers_count || 1,
    activity.status,
    activity.customer_name,
    activity.phone_number,
    activity.dob,
    activity.anniversary,
    activity.product_value,
    activity.whatsapp_number,
    activity.visit_source,
    activity.visit_source_note
  );

  const isPending = activity.approval_status === 'PENDING';
  const isApproved = activity.approval_status === 'APPROVED';
  const isRejected = activity.approval_status === 'REJECTED';

  const formatOutcome = (st?: string) => {
    if (!st || st === 'Walkin' || st === 'Walk-in') return 'Window Shopping';
    return st;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white border border-[#E4DFD4] rounded-3xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#EBE6DC] bg-[#FAF8F3]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#7E22CE]/10 border border-[#D8B4FE] text-[#7E22CE] flex items-center justify-center shrink-0">
              <Eye className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-[#1D1D1B]">
                Customer Activity Details #{activity.id}
              </h3>
              <p className="text-xs text-[#6B6559] flex items-center gap-1.5 mt-0.5">
                <Calendar className="w-3.5 h-3.5 text-[#7E22CE]" />
                <span>Visit Date: {activity.activity_date}</span>
                {activity.branch_name && (
                  <span className="text-[#8A8479]">• {activity.branch_name}</span>
                )}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-white hover:bg-[#F2EDE4] text-[#6B6559] hover:text-[#1D1D1B] border border-[#E4DFD4] flex items-center justify-center font-bold text-sm cursor-pointer transition-colors shadow-2xs"
          >
            ✕
          </button>
        </div>

        {/* Modal Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {/* Staff attribution & Manager Approval banner */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-2xl bg-[#FAF8F3] border border-[#E4DFD4]">
              <span className="text-[10px] uppercase font-bold text-[#8A8479] tracking-wider block">
                Submitted By Staff Member
              </span>
              <div className="flex items-center justify-between mt-1">
                <div className="font-extrabold text-[#1D1D1B] text-sm">
                  {activity.employee_name || 'Staff Member'}
                </div>
                {activity.employee_code && (
                  <span className="font-mono text-xs px-2 py-0.5 rounded-lg bg-white text-[#536B8A] font-bold border border-[#CBD5E1]">
                    {activity.employee_code}
                  </span>
                )}
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#FAF8F3] border border-[#E4DFD4]">
              <span className="text-[10px] uppercase font-bold text-[#8A8479] tracking-wider block">
                Verification Status
              </span>
              <div className="mt-1 flex items-center justify-between">
                {isPending && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FEFCE8] border border-[#FEF08A] text-[#854D0E] text-xs font-bold">
                    <Clock className="w-3.5 h-3.5 text-[#EAB308]" />
                    <span>Pending Manager Verification</span>
                  </span>
                )}
                {isApproved && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F0FDF4] border border-[#BBF7D0] text-[#166534] text-xs font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A]" />
                    <span>Approved{activity.reviewed_by_name ? ` by ${activity.reviewed_by_name}` : ''}</span>
                  </span>
                )}
                {isRejected && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs font-bold">
                    <XCircle className="w-3.5 h-3.5 text-[#EF4444]" />
                    <span>Rejected{activity.reviewed_by_name ? ` by ${activity.reviewed_by_name}` : ''}</span>
                  </span>
                )}
              </div>
              {activity.rejection_reason && (
                <p className="text-[10px] text-[#DC2626] font-medium mt-1">
                  Reason: {activity.rejection_reason}
                </p>
              )}
            </div>
          </div>

          {/* Customer Records List */}
          <div className="space-y-4">
            {items.map((cust, idx) => {
              const outcome = formatOutcome(cust.status);

              return (
                <div
                  key={idx}
                  className="bg-white border border-[#E6E1D6] rounded-2xl p-4 shadow-xs space-y-3 relative"
                >
                  <div className="flex items-center justify-between pb-2 border-b border-[#F0ECE1]">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-full bg-[#7E22CE] text-white text-xs font-extrabold flex items-center justify-center">
                        {idx + 1}
                      </span>
                      <h4 className="font-extrabold text-[#1D1D1B] text-sm">
                        {cust.name || (items.length === 1 ? activity.customer_name : `Customer #${idx + 1}`)}
                      </h4>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      {((cust as any).is_outdoor || activity.notes?.includes('[Outdoor')) && (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#E8F4EE] text-[#1B694C] border border-[#A7F3D0] inline-flex items-center gap-1">
                          <Compass className="w-3 h-3 text-[#1B694C]" />
                          <span>Outdoor Marketing</span>
                        </span>
                      )}
                      {outcome !== 'Outdoor Marketing' && (
                        <span
                          className={`whitespace-nowrap inline-flex items-center shrink-0 leading-normal px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                            outcome === 'Sold'
                              ? 'bg-[#E8F4EE] text-[#21845F] border-[#C5E3D5]'
                              : outcome === 'Advance Paid'
                                ? 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]'
                                : outcome === 'Exchange'
                                ? 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]'
                                : outcome === 'Window Shopping'
                                  ? 'bg-[#F4F1EA] text-[#5E5A52] border-[#E4DFD4]'
                                  : outcome === 'Interested' || outcome === 'In Hold / Follow Up'
                                    ? 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]'
                                    : 'bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]'
                          }`}
                        >
                          {outcome}
                        </span>
                      )}
                      {outcome === 'Exchange' && cust.exchange_type && (
                        <span className="whitespace-nowrap inline-flex items-center shrink-0 px-2 py-0.5 rounded-full text-[10px] font-black bg-[#EFF6FF] text-[#1D4ED8] border border-[#93C5FD]">
                          {cust.exchange_type}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Customer Information Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    <div className="p-2.5 rounded-xl bg-[#FAF8F3] border border-[#EFEBE1]">
                      <span className="text-[10px] uppercase font-bold text-[#8A8479] block">Mobile / WhatsApp</span>
                      <div className="font-mono font-bold text-[#1D1D1B] mt-0.5 flex items-center gap-1">
                        <span>{cust.phone || 'N/A'}</span>
                        {(cust.whatsapp_number || cust.phone) && (
                          <a
                            href={`https://wa.me/${(cust.whatsapp_number || cust.phone || '').replace(/\D/g, '')}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[#25D366] hover:opacity-80"
                            title="Chat on WhatsApp"
                          >
                            <WhatsAppIcon className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                      {cust.whatsapp_number && (
                        <div className="text-[10.5px] font-mono font-bold text-[#1E7E34] mt-0.5 flex items-center gap-1">
                          <WhatsAppIcon className="w-3 h-3 text-[#25D366]" />
                          <span>WA: {cust.whatsapp_number}</span>
                        </div>
                      )}
                    </div>

                    <div className="p-2.5 rounded-xl bg-[#FAF8F3] border border-[#EFEBE1]">
                      <span className="text-[10px] uppercase font-bold text-[#8A8479] block">Value (₹)</span>
                      <div className="font-mono font-bold text-[#21845F] mt-0.5">
                        {cust.product_value
                          ? `₹${Number(cust.product_value).toLocaleString('en-IN')}`
                          : '₹0'}
                      </div>
                    </div>

                    <div className="p-2.5 rounded-xl bg-[#FAF8F3] border border-[#EFEBE1]">
                      <span className="text-[10px] uppercase font-bold text-[#8A8479] block">Product / Tag</span>
                      {Array.isArray((cust as any).products) && (cust as any).products.length > 1 ? (
                        <div className="mt-1 space-y-1">
                          {(cust as any).products.map((p: any, pIdx: number) => (
                            <div key={pIdx} className="flex items-center justify-between gap-1 text-[10.5px]">
                              <span className="font-mono font-bold text-[#536B8A] uppercase truncate">
                                {p.product_id || `Item #${pIdx + 1}`}
                              </span>
                              <span className="font-mono font-bold text-[#21845F] shrink-0">
                                {p.product_value ? `₹${Number(p.product_value).toLocaleString('en-IN')}` : '—'}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <>
                          <div className="font-mono font-bold text-[#536B8A] mt-0.5 uppercase truncate">
                            {cust.product_id || '—'}
                          </div>
                          {(() => {
                            const meta = cust.product_id ? productMetaMap[cust.product_id] : undefined;
                            const label = formatProductLabel(
                              cust.product_name || meta?.itemName,
                              cust.product_category || meta?.category,
                              cust.product_type || meta?.itemType
                            );
                            return label ? (
                              <div className="text-[10.5px] font-sans font-extrabold text-[#1D1D1B] truncate mt-0.5" title={label}>
                                {label}
                              </div>
                            ) : null;
                          })()}
                        </>
                      )}
                    </div>

                    <div className="p-2.5 rounded-xl bg-[#FAF8F3] border border-[#EFEBE1]">
                      <span className="text-[10px] uppercase font-bold text-[#8A8479] block">Special Dates</span>
                      <div className="font-medium text-[#1D1D1B] mt-0.5 space-y-0.5 text-[10.5px]">
                        {cust.dob && <div>DOB: {cust.dob}</div>}
                        {cust.anniversary && <div>Anniv: {cust.anniversary}</div>}
                        {!cust.dob && !cust.anniversary && <span className="text-[#8A8479]">—</span>}
                      </div>
                    </div>
                  </div>

                  {/* How Did Customer Visit Store */}
                  {(cust.visit_source || cust.visit_source_note) && (
                    <div className="p-2.5 rounded-xl bg-[#FAF5FF] border border-[#E9D5FF] text-xs flex flex-wrap items-center gap-2">
                      <span className="text-[10px] uppercase font-bold text-[#7E22CE]">Visit Source:</span>
                      {cust.visit_source && (
                        <span className="px-2 py-0.5 rounded-full bg-white border border-[#D8B4FE] text-[#7E22CE] font-bold text-[11px]">
                          {cust.visit_source === 'Direct Walkin' ? 'Direct Walk-in' : cust.visit_source}
                        </span>
                      )}
                      {cust.visit_source_note && (
                        <span className="text-[11px] font-semibold text-[#5E5A52]">
                          ({cust.visit_source === 'Reference' ? 'Referred by: ' : 'Note: '}
                          {cust.visit_source_note})
                        </span>
                      )}
                    </div>
                  )}

                  {/* Sold Item / Field Marketing / Interaction Photo Proof Card */}
                  {(cust.sold_image_url || cust.photo_url || (cust as any).image_url || (cust as any).field_photo_url || (cust as any).outdoor_photo_url || (cust as any).proof_photo_url || (cust as any).bill_photo_url || (cust as any).visit_photo_url) && (() => {
                    const proofPath = cust.photo_url || (cust as any).field_photo_url || (cust as any).outdoor_photo_url || (cust as any).proof_photo_url || cust.sold_image_url || (cust as any).image_url || (cust as any).bill_photo_url || (cust as any).visit_photo_url;
                    return (
                    <div className="p-3 rounded-xl bg-[#E8F4EE] border border-[#A7F3D0]">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-bold text-[#166534] flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-[#21845F]" />
                          {(cust.photo_url || (cust as any).field_photo_url || (cust as any).outdoor_photo_url) ? 'Field Marketing / Interaction Photo' : 'Uploaded Photo Proof'}
                        </span>
                        <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                          {(cust.photo_url || (cust as any).field_photo_url || (cust as any).outdoor_photo_url) ? 'Field Proof' : 'Photo Proof'}
                        </span>
                      </div>
                      <div className="w-full max-w-xs rounded-xl overflow-hidden border border-[#86EFAC] bg-white p-1">
                        <img
                          src={getMediaUrl(proofPath)}
                          alt="Photo Proof"
                          onClick={() => setLightboxUrl(getMediaUrl(proofPath))}
                          className="w-full max-h-48 object-contain rounded-lg cursor-pointer hover:opacity-90 transition-opacity"
                          title="Click to view full image"
                        />
                      </div>
                    </div>
                    );
                  })()}

                  {/* Video Review Card with 16:9 Aspect Ratio */}
                  {cust.has_video_review && (
                    <div className="p-3.5 rounded-xl bg-[#FAF5FF] border border-[#E9D5FF] space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-[#7E22CE] flex items-center gap-1.5">
                          <Video className="w-4 h-4 text-[#A855F7]" />
                          Customer Video Review ({cust.videos_count || 1} Video{(cust.videos_count || 1) > 1 ? 's' : ''})
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-200">
                          +{(cust.videos_count || 1) * 5} Points on Approval
                        </span>
                      </div>
                      {cust.video_title && (
                        <p className="text-xs font-semibold text-[#1D1D1B]">
                          "{cust.video_title}"
                        </p>
                      )}
                      {cust.video_url && (
                        <div>
                          <a
                            href={cust.video_url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs text-[#7E22CE] font-bold hover:underline inline-flex items-center gap-1"
                          >
                            <span>Open Video URL Link</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      )}
                      {cust.video_screenshot && (
                        <div className="pt-2 border-t border-purple-200">
                          <span className="text-[10px] uppercase font-bold text-purple-700 block mb-1.5">
                            Video Proof Thumbnail (16:9 Aspect Ratio):
                          </span>
                          <div className="w-full max-w-md aspect-video rounded-xl overflow-hidden border border-purple-300 bg-black shadow-sm flex items-center justify-center">
                            <img
                              src={getMediaUrl(cust.video_screenshot)}
                              alt="Video Proof Thumbnail"
                              onClick={() => setLightboxUrl(getMediaUrl(cust.video_screenshot))}
                              className="w-full h-full object-cover cursor-pointer hover:scale-105 transition-transform"
                              title="Click to zoom image"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Gold Scheme Enrollment Card with Notes and Reminder */}
                  {cust.has_scheme && cust.scheme_name && (
                    <div className="p-3.5 rounded-xl bg-[#FDF6E2] border border-[#DFCFA6]">
                      <span className="text-xs font-bold text-[#9A782F] flex items-center gap-1.5">
                        <Award className="w-4 h-4 text-[#D97706]" />
                        Gold Scheme Enrollment
                      </span>
                      <div className="text-xs text-[#1D1D1B] mt-2 space-y-1">
                        <div>Plan: <strong>{cust.scheme_name}</strong></div>
                        {cust.scheme_amount && <div>Monthly Installment: <strong>₹{cust.scheme_amount}</strong></div>}
                        {cust.scheme_notes && <div>Price Notes: <strong>{cust.scheme_notes}</strong></div>}
                        {cust.scheme_reminder_date && (
                          <div className="flex items-center gap-1 text-[#7E22CE] font-bold pt-1">
                            <Calendar className="w-3.5 h-3.5" />
                            <span>First Reminder Due: {cust.scheme_reminder_date}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Google Review Card */}
                  {cust.has_google_review && (
                    <div className="p-3.5 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE]">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#1D4ED8] flex items-center gap-1.5">
                          <Star className="w-4 h-4 text-[#2563EB]" />
                          Google Review ({cust.google_review_rating || 5} Stars)
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                          +1 Point on Approval
                        </span>
                      </div>
                      {cust.google_review_text && (
                        <p className="text-xs text-[#1D1D1B] mt-1.5 italic">
                          "{cust.google_review_text}"
                        </p>
                      )}
                      {cust.google_review_screenshot && (
                        <div className="mt-2.5 pt-2 border-t border-blue-200">
                          <span className="text-[10px] uppercase font-bold text-blue-700 block mb-1.5">
                            Google Review Photo Proof:
                          </span>
                          <div className="w-full max-w-sm rounded-xl overflow-hidden border border-blue-200 bg-white p-1">
                            <img
                              src={getMediaUrl(cust.google_review_screenshot)}
                              alt="Review Proof"
                              onClick={() => setLightboxUrl(getMediaUrl(cust.google_review_screenshot))}
                              className="w-full max-h-48 object-contain rounded-lg cursor-pointer hover:opacity-90"
                              title="Click to view full image"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Customer Feedback */}
                  {cust.has_customer_feedback && (
                    <div className="p-3 rounded-xl bg-[#F5EDF1] border border-[#E5CFDB]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#6B4657] flex items-center gap-1.5">
                          <MessageSquareHeart className="w-3.5 h-3.5 text-[#BE185D]" />
                          Direct Customer Feedback ({cust.feedback_rating || 5}★)
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-pink-100 text-pink-800">
                          +1 Point on Approval
                        </span>
                      </div>
                      {cust.feedback_text && (
                        <p className="text-xs text-[#1D1D1B] mt-1 italic">
                          "{cust.feedback_text}"
                        </p>
                      )}
                      {(cust.feedback_screenshot || cust.customer_feedback_proof) && (
                        <div className="mt-2.5 pt-2 border-t border-pink-200">
                          <span className="text-[10px] uppercase font-bold text-[#BE185D] block mb-1.5">
                            Customer Feedback Photo Proof:
                          </span>
                          <div className="w-full max-w-sm rounded-xl overflow-hidden border border-pink-200 bg-white p-1">
                            <img
                              src={getMediaUrl(cust.feedback_screenshot || cust.customer_feedback_proof)}
                              alt="Customer Feedback Proof"
                              onClick={() => setLightboxUrl(getMediaUrl(cust.feedback_screenshot || cust.customer_feedback_proof))}
                              className="w-full max-h-48 object-contain rounded-lg cursor-pointer hover:opacity-90"
                              title="Click to view full image"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Individual Customer Notes & Reminder */}
                  {(() => {
                    const effectiveCustNote =
                      (cust.notes || '').trim() ||
                      (items.length === 1 && idx === 0 ? (activity.notes || '').trim() : '');
                    if (!effectiveCustNote && !(cust as any).note_notification_date) return null;
                    return (
                    <div className="text-xs text-[#525252] bg-[#FAF8F3] p-2.5 rounded-xl border border-[#EFEBE1] space-y-1">
                      <div className="flex items-center justify-between flex-wrap gap-1">
                        <span className="font-bold text-[#5E5A52] block text-[10.5px] uppercase">
                          Customer Inquiries / Notes:
                        </span>
                        {(cust as any).note_notification_date && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#EFF6FF] text-[#1E40AF] border border-[#BFDBFE]">
                            <Calendar className="w-3 h-3 text-[#2563EB]" />
                            <span>Note Reminder: {(cust as any).note_notification_date}</span>
                          </span>
                        )}
                      </div>
                      {effectiveCustNote && (
                        <ActivityNotesDisplay notes={effectiveCustNote} />
                      )}
                    </div>
                    );
                  })()}

                  {/* Per-Customer Support & Counter Referral */}
                  {(cust.supported_by_type ||
                    cust.supported_by_note ||
                    (cust as any).supported_by_photo ||
                    cust.referred_to_other_counter) && (
                    <div className="p-2.5 rounded-xl bg-[#FAF5FF] border border-[#E9D5FF] space-y-1.5 text-xs">
                      {(cust.supported_by_type || cust.supported_by_note) && (
                        <div>
                          <span className="font-bold text-[#7E22CE]">Supported By: </span>
                          <span className="font-semibold text-[#1D1D1B]">
                            {cust.supported_by_type || 'Staff'}
                            {cust.supported_by_note ? ` — ${cust.supported_by_note}` : ''}
                          </span>
                        </div>
                      )}
                      {(cust as any).supported_by_photo && (
                        <div className="pt-1">
                          <span className="text-[10.5px] font-bold text-[#7E22CE] block mb-1">
                            Support Proof Photo:
                          </span>
                          <img
                            src={getMediaUrl((cust as any).supported_by_photo)}
                            alt="Support Proof"
                            onClick={() => setLightboxUrl(getMediaUrl((cust as any).supported_by_photo))}
                            className="w-20 h-20 object-cover rounded-lg border border-[#D8B4FE] cursor-pointer hover:opacity-85"
                          />
                        </div>
                      )}
                      {cust.referred_to_other_counter && (
                        <div>
                          <span className="font-bold text-[#7E22CE]">Referred to Other Counter (+2 Pts if Sold): </span>
                          <span className="text-[#1D1D1B]">{cust.referred_counter_note || 'Yes'}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Overall Activity Notes */}
          {activity.notes && (
            <div className="p-3.5 rounded-2xl bg-[#FAF8F3] border border-[#E4DFD4] space-y-1.5">
              <span className="text-[10px] uppercase font-bold text-[#8A8479] tracking-wider block">
                Overall Activity Notes
              </span>
              <ActivityNotesDisplay notes={activity.notes} />
            </div>
          )}

          {/* Support & Referral Details */}
          {((activity as any).supported_by_type ||
            (activity as any).supported_by_note ||
            (activity as any).referred_to_other_counter ||
            (activity as any).assigned_to_admin) && (
            <div className="p-3.5 rounded-2xl bg-[#FAF5FF] border border-[#E9D5FF] space-y-2 text-xs">
              {((activity as any).supported_by_type || (activity as any).supported_by_note) && (
                <div>
                  <span className="font-bold text-[#7E22CE]">Supported By: </span>
                  <span className="font-semibold text-[#1D1D1B]">
                    {(activity as any).supported_by_type || 'Staff'}
                    {(activity as any).supported_by_note ? ` — ${(activity as any).supported_by_note}` : ''}
                  </span>
                </div>
              )}
              {(activity as any).referred_to_other_counter && (
                <div>
                  <span className="font-bold text-[#7E22CE]">Referred to Other Counter (+2 Pts if Sold): </span>
                  <span className="text-[#1D1D1B]">{(activity as any).referred_counter_note || 'Yes'}</span>
                </div>
              )}
              {(activity as any).assigned_to_admin && (
                <div className="font-bold text-[#B45309]">
                  Assigned to Admin {(activity as any).assigned_to_admin_by ? `by ${(activity as any).assigned_to_admin_by}` : ''}
                </div>
              )}
            </div>
          )}

          {activity.has_report && (() => {
            const effStatus = localFollowupOverride?.report_followup_status ?? activity.report_followup_status ?? 'Pending';
            const effDate = localFollowupOverride?.report_followup_date ?? activity.report_followup_date;
            const effNote = localFollowupOverride?.report_followup_note ?? activity.report_followup_note;
            const effBy = localFollowupOverride?.report_followup_by ?? activity.report_followup_by;

            return (
            <div className="p-4 rounded-2xl bg-[#F5F3FF] border border-[#DDD6FE] space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 font-extrabold text-[#5B21B6]">
                  <FileText className="w-4 h-4 text-[#7E22CE]" />
                  <span>Customer Report &amp; Follow-up</span>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {(effDate || effStatus) && (
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                        effStatus === 'Completed'
                          ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                          : 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]'
                      }`}
                    >
                      <Clock className="w-3 h-3" />
                      <span>
                        {effDate ? `Follow-up: ${effDate} (${effStatus})` : effStatus}
                      </span>
                    </span>
                  )}
                </div>
              </div>

              {activity.report_description && (
                <div className="p-3 rounded-xl bg-white border border-[#E9D5FF] text-[#1D1D1B] whitespace-pre-wrap leading-relaxed">
                  {activity.report_description}
                </div>
              )}

              {Array.isArray(activity.report_images) && activity.report_images.length > 0 && (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {activity.report_images.map((imgUrl, idx) => (
                    <button
                      key={`${imgUrl}-${idx}`}
                      type="button"
                      onClick={() => setLightboxUrl(getMediaUrl(imgUrl))}
                      className="relative aspect-square rounded-xl overflow-hidden border border-[#DDD6FE] bg-white hover:opacity-90 transition-opacity cursor-pointer"
                    >
                      <img
                        src={getMediaUrl(imgUrl)}
                        alt={`Report image ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}

              {effNote && (
                <div className="p-2.5 rounded-xl bg-white/80 border border-[#DDD6FE] text-[11px] text-[#4C1D95]">
                  <span className="font-bold">Manager Follow-up Note: </span>
                  <span>{effNote}</span>
                  {effBy && (
                    <span className="text-[#7C3AED] ml-1">— {effBy}</span>
                  )}
                </div>
              )}

              {showFollowupForm && canManageFollowUp && (
                <div className="p-3.5 rounded-xl bg-white border border-[#C084FC] space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-bold text-[#1D1D1B] mb-1">
                        Follow-up Status
                      </label>
                      <select
                        value={followupStatus}
                        onChange={(e) => setFollowupStatus(e.target.value)}
                        className="w-full text-xs font-semibold select-luxury-slate rounded-xl px-2.5 py-1.5"
                      >
                        <option value="Pending">Pending</option>
                        <option value="Followed Up">Followed Up</option>
                        <option value="Completed">Completed</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-[#1D1D1B] mb-1">
                        Next Reminder Date
                      </label>
                      <input
                        type="date"
                        value={followupDate}
                        onChange={(e) => setFollowupDate(e.target.value)}
                        className="w-full text-xs input-luxury-beige rounded-xl px-2.5 py-1.5"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#1D1D1B] mb-1">
                      Follow-up Note
                    </label>
                    <textarea
                      rows={2}
                      value={followupNote}
                      onChange={(e) => setFollowupNote(e.target.value)}
                      placeholder="Enter follow-up outcome or next action..."
                      className="w-full text-xs input-luxury-beige rounded-xl px-2.5 py-1.5 resize-none"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setShowFollowupForm(false)}
                      disabled={isSavingFollowup}
                    >
                      Cancel
                    </Button>
                    <Button
                      size="sm"
                      onClick={handleSaveInlineFollowup}
                      disabled={isSavingFollowup}
                      className="bg-[#7E22CE] hover:bg-[#6B21A8] text-white"
                    >
                      {isSavingFollowup ? 'Saving...' : 'Save Follow-up'}
                    </Button>
                  </div>
                </div>
              )}
            </div>
            );
          })()}
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3.5 border-t border-[#EBE6DC] bg-[#FAF8F3] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onClick={onClose}
            className="bg-white hover:bg-[#F2EDE4] text-[#1D1D1B] border-[#D5CFC4] text-xs font-bold px-5 py-2 rounded-xl shadow-2xs"
          >
            Close
          </Button>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end flex-wrap">
            {activity.has_report && canManageFollowUp && (
              <button
                type="button"
                onClick={() => {
                  if (onFollowUp) {
                    onFollowUp(activity);
                  } else {
                    setShowFollowupForm((prev) => !prev);
                  }
                }}
                className="flex-1 sm:flex-initial px-4 py-2 rounded-xl bg-[#7E22CE] hover:bg-[#6B21A8] text-white text-xs font-extrabold shadow-sm flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-98"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>{showFollowupForm ? 'Cancel Follow Up' : 'Follow Up'}</span>
              </button>
            )}

            {activity.approval_status === 'PENDING' && (onApprove || onReject) && (
              <>
                {onReject && (
                  <button
                    type="button"
                    onClick={() => onReject(activity)}
                    className="flex-1 sm:flex-initial px-3.5 py-2 rounded-xl bg-white border border-[#FECACA] hover:bg-[#FEF2F2] text-[#DC2626] text-xs font-bold shadow-2xs flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-98"
                  >
                    <XCircle className="w-3.5 h-3.5 text-[#DC2626]" />
                    <span>Reject Entry</span>
                  </button>
                )}
                {onApprove && (
                  <button
                    type="button"
                    onClick={() => onApprove(activity)}
                    className="flex-1 sm:flex-initial px-4 py-2 rounded-xl bg-[#23815F] hover:bg-[#1B694C] text-white text-xs font-extrabold shadow-sm flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-98 hover:scale-[1.02]"
                  >
                    <CheckCircle2 className="w-4 h-4 text-white" />
                    <span>Approve Customer Entry</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Lightbox Preview Modal for Zooming Photos */}
      {lightboxUrl && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="relative max-w-3xl w-full max-h-[90vh] flex flex-col items-center">
            <div className="w-full flex items-center justify-between pb-3 text-white">
              <span className="text-sm font-bold flex items-center gap-2">
                <FileImage className="w-4 h-4 text-amber-400" />
                Image Proof Preview
              </span>
              <button
                type="button"
                onClick={() => setLightboxUrl(null)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                ✕
              </button>
            </div>
            <div className="w-full rounded-2xl overflow-hidden bg-black flex items-center justify-center border border-white/10 shadow-2xl">
              <img
                src={lightboxUrl}
                alt="Enlarged Proof"
                className="max-h-[80vh] w-auto max-w-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
