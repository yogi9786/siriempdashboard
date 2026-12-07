import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Crown,
  Trophy,
  Medal,
  Star,
  Video,
  MessageSquareHeart,
  Clock,
  Search,
  Info,
} from 'lucide-react';
import { LoadingSpinner } from '../../../components/ui/LoadingSpinner';
import { EmptyState } from '../../../components/ui/EmptyState';
import { useAdminBranch } from '../../../context/AdminBranchContext';
import { useToast } from '../../../context/ToastContext';
import api from '../../../api/client';

interface StaffPointsLeaderboardItem {
  employee_id: number;
  employee_code: string;
  full_name: string;
  designation: string;
  department: string;
  branch_id: number;
  branch_name: string;
  branch_code: string;
  city: string;
  google_review_points: number;
  video_review_points: number;
  feedback_points: number;
  total_points: number;
  pending_points: number;
  rank: number;
}

export const AdminPerformancePage: React.FC = () => {
  const navigate = useNavigate();
  const { branches, selectedBranchId } = useAdminBranch();
  const { error: toastError } = useToast();

  const [rawLeaderboard, setRawLeaderboard] = useState<StaffPointsLeaderboardItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [branchFilter, setBranchFilter] = useState<string>(selectedBranchId?.toString() || 'all');
  const [deptFilter, setDeptFilter] = useState<string>('all');

  const fetchLeaderboard = async () => {
    try {
      setIsLoading(true);
      const params: Record<string, any> = {};
      if (branchFilter !== 'all') params.branch_id = parseInt(branchFilter, 10);

      const res = await api.get<StaffPointsLeaderboardItem[]>('/api/v1/admin/points-leaderboard', { params });
      setRawLeaderboard(res.data || []);
    } catch (err) {
      console.error('Failed to load staff points leaderboard:', err);
      toastError('Failed to fetch staff points leaderboard.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchLeaderboard();
  }, [branchFilter]);

  const leaderboard = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return rawLeaderboard.filter((emp) => {
      if (deptFilter !== 'all') {
        const dept = (emp.department || '').toLowerCase();
        if (deptFilter === 'Marketing') {
          if (!dept.includes('marketing') && !dept.includes('outdoor')) return false;
        } else if (!dept.includes(deptFilter.toLowerCase())) {
          return false;
        }
      }
      if (q) {
        return (
          emp.full_name.toLowerCase().includes(q) ||
          emp.employee_code.toLowerCase().includes(q) ||
          (emp.branch_name || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [rawLeaderboard, searchTerm, deptFilter]);

  const top1 = leaderboard[0];
  const top2 = leaderboard[1];
  const top3 = leaderboard[2];

  return (
    <div className="space-y-7 pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#EBE6DC] pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-[#92400E] bg-[#FEF3C7] px-2.5 py-1 rounded-full border border-[#FDE68A] inline-flex items-center gap-1">
              <Trophy className="w-3.5 h-3.5 text-[#D97706]" />
              <span>Points Earned Ranking</span>
            </span>
            <span className="text-xs text-[#8A8479] font-medium">{leaderboard.length} Staff Ranked</span>
          </div>
          <h1 className="text-2xl font-extrabold text-[#1D1D1B] tracking-tight mt-1">
            Staff Points Leaderboard
          </h1>
          <p className="text-xs text-[#8A8479] font-medium mt-0.5">
            Showroom staff ranked by total verified points earned from Google Reviews, Customer Feedbacks, and Video Reviews
          </p>
        </div>
      </div>

      {/* Points Calculation Notice */}
      <div className="p-4 rounded-2xl bg-linear-to-r from-[#FEF9E7] via-white to-[#FAF8F3] border border-[#FDE68A] flex items-start gap-3 shadow-2xs">
        <div className="w-8 h-8 rounded-xl bg-[#FEF3C7] border border-[#FDE68A] text-[#D97706] flex items-center justify-center shrink-0 mt-0.5">
          <Info className="w-4 h-4" />
        </div>
        <div className="space-y-1 text-xs">
          <p className="font-bold text-[#1D1D1B]">Staff Points Formula:</p>
          <div className="flex flex-wrap gap-2 text-[11px] font-semibold text-[#5E5A52]">
            <span className="bg-white px-2.5 py-0.5 rounded-md border border-[#E4DFD4]">
              Google Review: <b className="text-[#7E22CE]">1 Point</b>
            </span>
            <span className="bg-white px-2.5 py-0.5 rounded-md border border-[#E4DFD4]">
              Customer Feedback: <b className="text-[#BE185D]">1 Point</b>
            </span>
            <span className="bg-white px-2.5 py-0.5 rounded-md border border-[#E4DFD4]">
              Video Review: <b className="text-[#2563EB]">5 Points</b>
            </span>
            <span className="bg-white px-2.5 py-0.5 rounded-md border border-[#E4DFD4]">
              Schemes: <b className="text-[#D97706]">Dreams 5 • Ambari 3 • Nidhi 2</b>
            </span>
            <span className="bg-white px-2.5 py-0.5 rounded-md border border-[#E4DFD4]">
              Counter Ref / Random Sold: <b className="text-[#21845F]">+2 Points</b>
            </span>
          </div>
        </div>
      </div>

      {/* Top 3 Podium Cards */}
      {leaderboard.length >= 3 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Rank 2 (Silver) */}
          <div
            onClick={() => navigate(`/admin/employees/${top2.employee_id}`)}
            className="bg-white border border-[#E4DFD4] hover:border-[#94A3B8] rounded-3xl p-5 shadow-xs hover:shadow-md transition-all cursor-pointer group flex flex-col justify-between order-2 md:order-1"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="w-8 h-8 rounded-xl bg-[#F1F5F9] border border-[#CBD5E1] text-[#475569] font-extrabold text-sm flex items-center justify-center shadow-2xs">
                  #{top2.rank}
                </span>
                <Medal className="w-5 h-5 text-[#94A3B8]" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-[#1D1D1B] group-hover:text-[#7E22CE] transition-colors">
                  {top2.full_name}
                </h3>
                <p className="text-xs text-[#8A8479] font-medium">{top2.designation} • {top2.branch_name}</p>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-[#EBE6DC]">
                <span className="text-xs text-[#8A8479] font-medium">Points Earned</span>
                <span className="px-3 py-1 rounded-full bg-[#F1F5F9] border border-[#CBD5E1] text-[#334155] font-black text-sm">
                  {top2.total_points} Pts
                </span>
              </div>
            </div>
          </div>

          {/* Rank 1 (Gold Crown - Featured) */}
          <div
            onClick={() => navigate(`/admin/employees/${top1.employee_id}`)}
            className="bg-linear-to-br from-[#FEF3C7] via-white to-[#FDE68A]/30 border-2 border-[#F59E0B] rounded-3xl p-6 shadow-md hover:shadow-xl transition-all cursor-pointer group flex flex-col justify-between order-1 md:order-2 relative overflow-hidden -translate-y-1"
          >
            <div className="absolute top-0 right-0 w-24 h-24 bg-[#F59E0B]/10 rounded-full blur-2xl pointer-events-none" />
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="w-10 h-10 rounded-2xl bg-linear-to-br from-[#F59E0B] to-[#D97706] text-white font-extrabold text-base flex items-center justify-center shadow-md">
                  #{top1.rank}
                </span>
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#FEF3C7] border border-[#FDE68A] text-[#B45309] font-extrabold text-xs">
                  <Crown className="w-3.5 h-3.5 fill-[#B45309]" /> Top Points Earner
                </span>
              </div>
              <div>
                <h3 className="text-lg font-extrabold text-[#1D1D1B] group-hover:text-[#B45309] transition-colors">
                  {top1.full_name}
                </h3>
                <p className="text-xs text-[#78350F] font-bold">{top1.designation} • {top1.branch_name}</p>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#FDE68A]">
                <div className="p-2 rounded-xl bg-white/80 border border-[#FDE68A] text-center">
                  <span className="text-[10px] font-bold text-[#78350F] block">Reviews / Videos</span>
                  <span className="text-xs font-extrabold text-[#1D1D1B]">
                    {top1.google_review_points}G • {top1.video_review_points}V • {top1.feedback_points}F
                  </span>
                </div>
                <div className="p-2 rounded-xl bg-white/80 border border-[#FDE68A] text-center">
                  <span className="text-[10px] font-bold text-[#78350F] block">Total Earned</span>
                  <span className="text-base font-black text-[#B45309]">{top1.total_points} Pts</span>
                </div>
              </div>
            </div>
          </div>

          {/* Rank 3 (Bronze) */}
          <div
            onClick={() => navigate(`/admin/employees/${top3.employee_id}`)}
            className="bg-white border border-[#E4DFD4] hover:border-[#D97706] rounded-3xl p-5 shadow-xs hover:shadow-md transition-all cursor-pointer group flex flex-col justify-between order-3"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="w-8 h-8 rounded-xl bg-[#FAF1EC] border border-[#ECCFC0] text-[#B97855] font-extrabold text-sm flex items-center justify-center shadow-2xs">
                  #{top3.rank}
                </span>
                <Trophy className="w-5 h-5 text-[#B97855]" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-[#1D1D1B] group-hover:text-[#7E22CE] transition-colors">
                  {top3.full_name}
                </h3>
                <p className="text-xs text-[#8A8479] font-medium">{top3.designation} • {top3.branch_name}</p>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-[#EBE6DC]">
                <span className="text-xs text-[#8A8479] font-medium">Points Earned</span>
                <span className="px-3 py-1 rounded-full bg-[#FAF1EC] border border-[#ECCFC0] text-[#B97855] font-black text-sm">
                  {top3.total_points} Pts
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="p-4 bg-white border border-[#E4DFD4] rounded-2xl shadow-xs flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 text-[#8A8479] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search leaderboard by staff name, code, or branch..."
            className="w-full pl-10 pr-4 py-2 input-luxury-purple rounded-xl text-xs"
          />
        </div>

        <div className="flex items-center gap-2.5 w-full sm:w-auto">
          <select
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            className="px-3 py-2 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs font-bold text-[#1D1D1B] focus:outline-none cursor-pointer"
          >
            <option value="all">All Branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id.toString()}>
                {b.name} Showroom
              </option>
            ))}
          </select>

          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="px-3 py-2 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs font-bold text-[#1D1D1B] focus:outline-none cursor-pointer"
          >
            <option value="all">All Departments</option>
            <option value="Sales">Sales</option>
            <option value="Gold Schemes">Gold Schemes</option>
            <option value="Marketing">Marketing / Outdoor</option>
          </select>
        </div>
      </div>

      {/* Points Leaderboard Table */}
      <div className="bg-white border border-[#E4DFD4] rounded-3xl p-6 shadow-[0_4px_18px_rgba(40,35,25,0.045)]">
        {isLoading ? (
          <LoadingSpinner message="Calculating staff points..." />
        ) : leaderboard.length === 0 ? (
          <EmptyState
            title="No staff rankings found"
            description="No employee records found matching your filters."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#FAF8F3] border-b border-[#E4DFD4] text-[#5E5A52] uppercase font-bold text-[11px]">
                <tr>
                  <th className="px-4 py-3">Rank</th>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Branch</th>
                  <th className="px-4 py-3">Google Reviews (1 Pt)</th>
                  <th className="px-4 py-3">Video Reviews (5 Pts)</th>
                  <th className="px-4 py-3">Feedbacks (1 Pt)</th>
                  <th className="px-4 py-3">Schemes &amp; Conv</th>
                  <th className="px-4 py-3">Pending</th>
                  <th className="px-4 py-3 text-center">Total Points Earned</th>
                  <th className="px-4 py-3 text-right">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBE6DC] font-medium">
                {leaderboard.map((emp) => (
                  <tr
                    key={emp.employee_id}
                    onClick={() => navigate(`/admin/employees/${emp.employee_id}`)}
                    className="hover:bg-[#FAF5FF] transition-colors cursor-pointer group"
                  >
                    <td className="px-4 py-3.5">
                      <span
                        className={`w-7 h-7 rounded-xl font-extrabold text-xs flex items-center justify-center shadow-2xs ${
                          emp.rank === 1
                            ? 'bg-[#FEF3C7] text-[#B45309] border border-[#FDE68A]'
                            : emp.rank === 2
                            ? 'bg-[#F1F5F9] text-[#475569] border border-[#CBD5E1]'
                            : emp.rank === 3
                            ? 'bg-[#FAF1EC] text-[#B97855] border border-[#ECCFC0]'
                            : 'bg-[#FAF8F3] text-[#8A8479] border border-[#E4DFD4]'
                        }`}
                      >
                        #{emp.rank}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-xl bg-[#F3E8FF] border border-[#D8B4FE] text-[#7E22CE] flex items-center justify-center font-bold text-xs shrink-0">
                          {emp.full_name.charAt(0)}
                        </div>
                        <div>
                          <span className="font-bold text-[#1D1D1B] group-hover:text-[#7E22CE] transition-colors block">
                            {emp.full_name}
                          </span>
                          <span className="text-[10px] text-[#8A8479] font-mono whitespace-nowrap inline-flex items-center shrink-0">
                            {emp.employee_code}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="whitespace-nowrap inline-flex items-center shrink-0 px-2.5 py-1 rounded-full bg-[#FAF8F3] border border-[#D8B4FE] text-[#7E22CE] font-bold text-[10px]">
                        {emp.branch_name}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 font-bold text-[#7E22CE]">
                      <span className="inline-flex items-center gap-1">
                        <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                        {emp.google_review_points} Pts
                      </span>
                    </td>
                    <td className="px-4 py-3.5 font-bold text-[#2563EB]">
                      <span className="inline-flex items-center gap-1">
                        <Video className="w-3.5 h-3.5" />
                        {emp.video_review_points} Pts
                      </span>
                    </td>
                    <td className="px-4 py-3.5 font-bold text-[#BE185D]">
                      <span className="inline-flex items-center gap-1">
                        <MessageSquareHeart className="w-3.5 h-3.5" />
                        {emp.feedback_points} Pts
                      </span>
                    </td>
                    <td className="px-4 py-3.5 font-bold text-[#21845F]">
                      {((emp as any).scheme_points || 0) + ((emp as any).conversion_points || 0)} Pts
                    </td>
                    <td className="px-4 py-3.5">
                      {emp.pending_points > 0 ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#B45309] text-[10px] font-bold">
                          <Clock className="w-3 h-3" /> {emp.pending_points} Pending
                        </span>
                      ) : (
                        <span className="text-[#8A8479] text-[11px]">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#FEF3C7] border border-[#FDE68A] text-[#92400E] font-black text-xs">
                        <Trophy className="w-3.5 h-3.5 text-[#D97706]" />
                        {emp.total_points} Pts
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <span className="text-xs font-bold text-[#7E22CE] group-hover:underline">
                        View 360° →
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
