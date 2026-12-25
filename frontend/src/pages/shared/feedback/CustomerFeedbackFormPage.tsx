import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import axios from 'axios';
import { Star, CheckCircle2, AlertCircle, Sparkles } from 'lucide-react';
import api from '../../../api/client';
import logoImg from '../../../assets/siri samruddhi logo.png';

const publicApi = axios.create({
  baseURL: api.defaults.baseURL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 15000,
});

interface PublicFormInfo {
  token: string;
  customer_name: string;
  staff_name: string;
  branch_name: string;
  visit_source?: string | null;
  is_submitted: boolean;
  submitted_at?: string | null;
}

const SOURCE_OPTIONS = [
  'Tele Calling',
  'Social Media',
  'Direct Walk-in',
  'Outdoor Marketing',
  'Reference',
];

export const CustomerFeedbackFormPage: React.FC = () => {
  const { token } = useParams<{ token: string }>();

  const [info, setInfo] = useState<PublicFormInfo | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [staffName, setStaffName] = useState<string>('');
  const [staffSupported, setStaffSupported] = useState<'Yes' | 'No' | ''>('');
  const [productExplained, setProductExplained] = useState<'Yes' | 'No' | ''>('');
  const [howDidYouKnow, setHowDidYouKnow] = useState<string>('');
  const [overallRating, setOverallRating] = useState<number>(0);
  const [willRecommend, setWillRecommend] = useState<'Yes' | 'No' | ''>('');
  const [suggestions, setSuggestions] = useState<string>('');

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedSuccess, setSubmittedSuccess] = useState<boolean>(false);

  useEffect(() => {
    const fetchFormInfo = async () => {
      if (!token) {
        setLoadError('Invalid feedback link.');
        setLoading(false);
        return;
      }
      try {
        setLoading(true);
        const res = await publicApi.get<PublicFormInfo>(`/api/v1/feedback-forms/public/${token}`);
        setInfo(res.data);
        if (res.data.visit_source) {
          const normalized = res.data.visit_source === 'Direct Walkin' ? 'Direct Walk-in' : res.data.visit_source;
          if (SOURCE_OPTIONS.includes(normalized)) {
            setHowDidYouKnow(normalized);
          }
        }
        if (res.data.is_submitted) {
          setSubmittedSuccess(true);
        }
      } catch (err: any) {
        setLoadError(err?.response?.data?.detail || 'This feedback form link is invalid or has expired.');
      } finally {
        setLoading(false);
      }
    };
    fetchFormInfo();
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!staffSupported) {
      setSubmitError('Please select Yes or No for staff support.');
      return;
    }
    if (!productExplained) {
      setSubmitError('Please select Yes or No for product explanation.');
      return;
    }
    if (!howDidYouKnow) {
      setSubmitError('Please select how you came to know about Siri Samruddhi Palace.');
      return;
    }
    if (overallRating < 1 || overallRating > 5) {
      setSubmitError('Please select an overall rating from 1 to 5.');
      return;
    }
    if (!willRecommend) {
      setSubmitError('Please select Yes or No for recommendation.');
      return;
    }

    try {
      setSubmitting(true);
      await publicApi.post(`/api/v1/feedback-forms/public/${token}`, {
        staff_name: staffName.trim(),
        staff_supported: staffSupported,
        product_explained: productExplained,
        how_did_you_know: howDidYouKnow,
        overall_rating: overallRating,
        will_recommend: willRecommend,
        suggestions: suggestions.trim() || undefined,
      });
      setSubmittedSuccess(true);
    } catch (err: any) {
      setSubmitError(err?.response?.data?.detail || 'Failed to submit feedback. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAF8F3] flex items-center justify-center p-4">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-4 border-[#C5A869] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-semibold text-[#5E5A52]">Loading your feedback form...</p>
        </div>
      </div>
    );
  }

  if (loadError || !info) {
    return (
      <div className="min-h-screen bg-[#FAF8F3] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-[#E4DFD4] rounded-3xl p-8 text-center space-y-4 shadow-sm">
          <AlertCircle className="w-12 h-12 text-red-500 mx-auto" />
          <h1 className="text-xl font-extrabold text-[#1D1D1B]">Link Unavailable</h1>
          <p className="text-sm text-[#5E5A52]">{loadError || 'Feedback link not found.'}</p>
        </div>
      </div>
    );
  }

  if (submittedSuccess) {
    return (
      <div className="min-h-screen bg-linear-to-b from-[#FAF8F3] to-[#F3EDE0] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-[#C5E3D5] rounded-3xl p-8 text-center space-y-4 shadow-md">
          <img src={logoImg} alt="Siri Samruddhi Gold Palace" className="w-16 h-16 object-contain mx-auto" />
          <div className="w-14 h-14 rounded-full bg-[#E8F4EE] text-[#21845F] flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <span className="inline-block px-3 py-1 rounded-full bg-[#E8F4EE] text-[#21845F] text-xs font-extrabold uppercase tracking-wider">
            Feedback Submitted
          </span>
          <h1 className="text-xl font-black text-[#1D1D1B]">Thank You, {info.customer_name}!</h1>
          <p className="text-sm text-[#5E5A52] leading-relaxed">
            Your valuable feedback for <strong className="text-[#1D1D1B]">{info.branch_name}</strong> has been recorded. We truly appreciate your time and trust in Siri Samruddhi Gold Palace.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-linear-to-b from-[#FAF8F3] via-[#FBF9F4] to-[#F3EDE0] py-4 sm:py-8 px-3 sm:px-6">
      <div className="max-w-xl mx-auto space-y-4 sm:space-y-5">
        {/* Header Card */}
        <div className="bg-[#18181B] text-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-md border border-[#C5A869]/40">
          <div className="flex items-center gap-3 sm:gap-4">
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[#27272A] border border-[#C5A869]/50 p-1.5 flex items-center justify-center shrink-0">
              <img src={logoImg} alt="Siri Samruddhi Gold Palace" className="w-full h-full object-contain" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#E5C378]">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Siri Samruddhi Gold Palace</span>
              </div>
              <h1 className="text-lg sm:text-xl font-black tracking-tight mt-0.5">Customer Feedback Form</h1>
              <p className="text-xs text-[#D4D4D8] mt-1 truncate">
                Dear <strong className="text-white">{info.customer_name}</strong> • {info.branch_name}
              </p>
            </div>
          </div>
        </div>

        {/* Form Card */}
        <form onSubmit={handleSubmit} className="bg-white border border-[#E4DFD4] rounded-2xl sm:rounded-3xl p-4 sm:p-8 shadow-sm space-y-5 sm:space-y-6">
          {submitError && (
            <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}

          {/* 1. Staff Name */}
          <div className="space-y-2">
            <label className="block text-sm font-bold text-[#1D1D1B]">
              1. Staff Name <span className="text-xs font-normal text-[#8A8479]">(Optional)</span>
            </label>
            <input
              type="text"
              value={staffName}
              onChange={(e) => setStaffName(e.target.value)}
              placeholder="Enter staff name (optional)"
              className="w-full px-4 py-2.5 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-sm font-semibold text-[#1D1D1B] focus:outline-none focus:border-[#7E22CE]"
            />
          </div>

          {/* 2. Does the staff support you? */}
          <div className="space-y-2">
            <label className="block text-sm font-bold text-[#1D1D1B]">
              2. Does the staff support you? <span className="text-red-500">*</span>
            </label>
            <div className="grid grid-cols-2 gap-3">
              {(['Yes', 'No'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setStaffSupported(opt)}
                  className={`py-2.5 px-4 rounded-xl text-sm font-bold border transition-all cursor-pointer ${
                    staffSupported === opt
                      ? opt === 'Yes'
                        ? 'bg-[#21845F] text-white border-[#21845F] shadow-xs'
                        : 'bg-[#DC2626] text-white border-[#DC2626] shadow-xs'
                      : 'bg-[#FAF8F3] text-[#1D1D1B] border-[#E4DFD4] hover:border-[#7E22CE]'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          {/* 3. Does the staff explain the product properly and clear all your doubts? */}
          <div className="space-y-2">
            <label className="block text-sm font-bold text-[#1D1D1B]">
              3. Does the staff explain the product properly and clear all your doubts? <span className="text-red-500">*</span>
            </label>
            <div className="grid grid-cols-2 gap-3">
              {(['Yes', 'No'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setProductExplained(opt)}
                  className={`py-2.5 px-4 rounded-xl text-sm font-bold border transition-all cursor-pointer ${
                    productExplained === opt
                      ? opt === 'Yes'
                        ? 'bg-[#21845F] text-white border-[#21845F] shadow-xs'
                        : 'bg-[#DC2626] text-white border-[#DC2626] shadow-xs'
                      : 'bg-[#FAF8F3] text-[#1D1D1B] border-[#E4DFD4] hover:border-[#7E22CE]'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          {/* 4. How did you come to know about Siri Samruddhi Palace? */}
          <div className="space-y-2">
            <label className="block text-sm font-bold text-[#1D1D1B]">
              4. How did you come to know about Siri Samruddhi Palace? <span className="text-red-500">*</span>
            </label>
            <select
              value={howDidYouKnow}
              onChange={(e) => setHowDidYouKnow(e.target.value)}
              required
              className="w-full px-4 py-2.5 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-sm font-semibold text-[#1D1D1B] focus:outline-none focus:border-[#7E22CE] cursor-pointer"
            >
              <option value="">-- Select an option --</option>
              {SOURCE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          {/* 5. Overall rating of your experience: 1 to 5 */}
          <div className="space-y-2">
            <label className="block text-sm font-bold text-[#1D1D1B]">
              5. Overall rating of your experience <span className="text-red-500">*</span>
            </label>
            <div className="grid grid-cols-5 gap-1.5 sm:gap-2.5">
              {[1, 2, 3, 4, 5].map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => setOverallRating(num)}
                  className={`flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-black transition-all cursor-pointer ${
                    overallRating === num
                      ? 'bg-[#FEF3C7] border-[#D97706] text-[#B45309] shadow-xs scale-105'
                      : overallRating > num
                      ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#D97706]'
                      : 'bg-[#FAF8F3] border-[#E4DFD4] text-[#5E5A52] hover:border-[#D97706]'
                  }`}
                >
                  <Star
                    className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${
                      overallRating >= num ? 'fill-amber-400 text-amber-500' : 'text-gray-300'
                    }`}
                  />
                  <span>{num}</span>
                </button>
              ))}
            </div>
          </div>

          {/* 6. Will you recommend sirisamruddhi gold palace to your friends and relatives? */}
          <div className="space-y-2">
            <label className="block text-sm font-bold text-[#1D1D1B]">
              6. Will you recommend Siri Samruddhi Gold Palace to your friends and relatives? <span className="text-red-500">*</span>
            </label>
            <div className="grid grid-cols-2 gap-3">
              {(['Yes', 'No'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setWillRecommend(opt)}
                  className={`py-2.5 px-4 rounded-xl text-sm font-bold border transition-all cursor-pointer ${
                    willRecommend === opt
                      ? opt === 'Yes'
                        ? 'bg-[#21845F] text-white border-[#21845F] shadow-xs'
                        : 'bg-[#DC2626] text-white border-[#DC2626] shadow-xs'
                      : 'bg-[#FAF8F3] text-[#1D1D1B] border-[#E4DFD4] hover:border-[#7E22CE]'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          {/* 7. Any Suggestions? */}
          <div className="space-y-2">
            <label className="block text-sm font-bold text-[#1D1D1B]">
              7. Any Suggestions? <span className="text-xs font-normal text-[#8A8479]">(Optional)</span>
            </label>
            <textarea
              value={suggestions}
              onChange={(e) => setSuggestions(e.target.value)}
              rows={3}
              placeholder="Share any suggestions or comments (optional)..."
              className="w-full px-4 py-2.5 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-sm text-[#1D1D1B] focus:outline-none focus:border-[#7E22CE]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3.5 rounded-2xl bg-[#7E22CE] hover:bg-[#6B21A8] disabled:opacity-60 text-white font-black text-sm shadow-sm transition-all cursor-pointer"
          >
            {submitting ? 'Submitting Feedback...' : 'Submit Feedback'}
          </button>
        </form>
      </div>
    </div>
  );
};
