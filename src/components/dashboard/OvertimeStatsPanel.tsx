import React, { useEffect, useMemo, useState } from 'react';
import { ClockIcon, CalendarDaysIcon, TrophyIcon, UsersIcon } from '@heroicons/react/24/outline';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { dashboardAPI } from '@/utils/api';
import type { OvertimeStats } from '@/utils/api/system.api';

/**
 * Tab "Tăng ca" của Dashboard: tổng giờ OT trong năm, theo tháng, người OT nhiều nhất.
 * Số liệu = giờ tăng ca ĐÃ DUYỆT (đơn HRM + đơn đồng bộ từ Lavian) do BE tính
 * (GET /api-hrm/dashboard/overtime-stats/) — FE không tự cộng lại.
 */
const BAR_COLOR = '#E0177A'; // primary-500
const BAR_PEAK = '#960E53'; // primary-700 — tháng cao nhất

const fmtHours = (v: number) => `${(v || 0).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} giờ`;

const Card = ({ icon: Icon, label, value, sub }: { icon: React.ElementType; label: string; value: string; sub?: string }) => (
  <div className="bg-white rounded-2xl border border-gray-100 border-l-4 border-l-primary-500 shadow-sm p-5 min-w-0">
    <div className="h-9 w-9 bg-primary-100 text-primary-600 rounded-xl flex items-center justify-center mb-3">
      <Icon className="h-5 w-5" />
    </div>
    <p className="text-[11px] font-medium text-gray-600 uppercase tracking-wide">{label}</p>
    <p className="text-2xl font-extrabold text-gray-900 tracking-tight mt-0.5 truncate" title={value}>{value}</p>
    {sub && <p className="text-xs text-gray-600 mt-1 truncate" title={sub}>{sub}</p>}
  </div>
);

const MonthTooltip = ({ active, payload }: any) => {
  if (!active || !payload?.length) return null;
  const m = payload[0].payload;
  return (
    <div className="bg-gray-900/95 rounded-xl px-3 py-2 shadow-xl text-xs max-w-[220px]">
      <p className="text-white/60 mb-0.5">Tháng {m.month}</p>
      <p className="text-white font-bold text-sm">{fmtHours(m.hours)}</p>
      <p className="text-white/80">{m.employee_count} người tăng ca</p>
      {m.top && <p className="text-white/80 mt-0.5 truncate">Nhiều nhất: {m.top.full_name} ({fmtHours(m.top.hours)})</p>}
    </div>
  );
};

const OvertimeStatsPanel: React.FC = () => {
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [data, setData] = useState<OvertimeStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    dashboardAPI.getOvertimeStats(year)
      .then((res) => { if (!cancelled) setData(res); })
      .catch((err: any) => {
        if (!cancelled) setError(err?.response?.data?.error || err.message || 'Lỗi khi tải thống kê tăng ca');
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [year]);

  const peakMonth = useMemo(() => {
    if (!data) return null;
    return data.months.reduce((best, m) => (m.hours > (best?.hours ?? 0) ? m : best), null as OvertimeStats['months'][number] | null);
  }, [data]);

  const top = data?.top_employees[0];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-gray-900">Thống kê tăng ca năm {year}</h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Giờ tăng ca đã duyệt (đơn trên HRM + đơn đồng bộ từ Lavian). Giờ tính lương có thể thấp hơn do đối chiếu chấm công và hạn mức tháng.
          </p>
        </div>
        <select
          value={year}
          onChange={(e) => setYear(Number(e.target.value))}
          className="h-9 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-800 focus:border-primary-500 focus:ring-primary-500"
          aria-label="Chọn năm"
        >
          {[thisYear, thisYear - 1, thisYear - 2].map((y) => <option key={y} value={y}>Năm {y}</option>)}
        </select>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm flex items-center justify-center py-16">
          <div className="animate-spin rounded-full h-7 w-7 border-b-2 border-primary-600" />
        </div>
      ) : error ? (
        <div className="bg-white rounded-2xl border border-red-100 shadow-sm p-6 text-sm text-red-600 text-center">{error}</div>
      ) : data && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card icon={ClockIcon} label={`Tổng giờ OT năm ${year}`} value={fmtHours(data.total_hours)} />
            <Card icon={CalendarDaysIcon} label="Tháng OT cao nhất"
              value={peakMonth ? `Tháng ${peakMonth.month}` : '—'}
              sub={peakMonth ? fmtHours(peakMonth.hours) : 'Chưa có giờ tăng ca'} />
            <Card icon={TrophyIcon} label="OT nhiều nhất năm"
              value={top ? top.full_name : '—'}
              sub={top ? `${fmtHours(top.hours)} · ${top.employee_code}${top.department ? ` · ${top.department}` : ''}` : 'Chưa có giờ tăng ca'} />
            <Card icon={UsersIcon} label="Số người có tăng ca" value={`${data.employee_count}`} sub="Trong năm" />
          </div>

          <div className="bg-white rounded-2xl border border-gray-100 border-l-4 border-l-primary-500 shadow-sm p-5">
            <h3 className="text-sm font-bold text-gray-900">Giờ tăng ca theo tháng</h3>
            <p className="text-xs text-gray-500 mt-0.5 mb-3">Rê chuột vào cột để xem số người và người tăng ca nhiều nhất tháng</p>
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={data.months} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" vertical={false} />
                <XAxis dataKey="month" tickFormatter={(m) => `T${m}`} tick={{ fontSize: 11, fill: '#4b5563' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#4b5563' }} axisLine={false} tickLine={false} width={40}
                  tickFormatter={(v) => `${v}h`} allowDecimals={false} />
                <Tooltip content={<MonthTooltip />} cursor={{ fill: 'rgba(224, 23, 122, 0.06)' }} />
                <Bar dataKey="hours" radius={[4, 4, 0, 0]} maxBarSize={36}>
                  {data.months.map((m) => (
                    <Cell key={m.month} fill={peakMonth && m.month === peakMonth.month ? BAR_PEAK : BAR_COLOR} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl border border-gray-100 border-l-4 border-l-primary-500 shadow-sm p-5 min-w-0">
              <h3 className="text-sm font-bold text-gray-900 mb-3">Theo tháng</h3>
              <div className="overflow-x-auto rounded-xl border border-gray-100">
                <table className="w-full text-xs">
                  <thead className="bg-gray-50 border-b border-gray-100">
                    <tr>
                      <th className="text-left px-3 py-2.5 font-semibold text-gray-600">Tháng</th>
                      <th className="text-right px-3 py-2.5 font-semibold text-gray-600">Tổng giờ</th>
                      <th className="text-right px-3 py-2.5 font-semibold text-gray-600">Số người</th>
                      <th className="text-left px-3 py-2.5 font-semibold text-gray-600">OT nhiều nhất</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {data.months.filter((m) => m.hours > 0).map((m) => (
                      <tr key={m.month}>
                        <td className="px-3 py-2 font-medium text-gray-800 whitespace-nowrap">Tháng {m.month}</td>
                        <td className="px-3 py-2 text-right tabular-nums font-semibold text-gray-900 whitespace-nowrap">{fmtHours(m.hours)}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-gray-700">{m.employee_count}</td>
                        <td className="px-3 py-2 text-gray-700">
                          {m.top ? <><span className="font-medium text-gray-900">{m.top.full_name}</span> · {fmtHours(m.top.hours)}</> : '—'}
                        </td>
                      </tr>
                    ))}
                    {data.months.every((m) => m.hours <= 0) && (
                      <tr><td colSpan={4} className="px-3 py-6 text-center text-gray-500">Chưa có giờ tăng ca đã duyệt trong năm {year}</td></tr>
                    )}
                  </tbody>
                  {data.total_hours > 0 && (
                    <tfoot className="bg-primary-50 border-t-2 border-primary-200">
                      <tr>
                        <td className="px-3 py-2 font-bold text-gray-900">Cả năm</td>
                        <td className="px-3 py-2 text-right tabular-nums font-bold text-gray-900 whitespace-nowrap">{fmtHours(data.total_hours)}</td>
                        <td className="px-3 py-2 text-right tabular-nums font-bold text-gray-900">{data.employee_count}</td>
                        <td className="px-3 py-2" />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-gray-100 border-l-4 border-l-primary-500 shadow-sm p-5 min-w-0">
              <h3 className="text-sm font-bold text-gray-900 mb-3">Top {data.top_employees.length || 10} người tăng ca nhiều nhất năm</h3>
              <div className="overflow-x-auto rounded-xl border border-gray-100">
                <table className="w-full text-xs">
                  <thead className="bg-gray-50 border-b border-gray-100">
                    <tr>
                      <th className="text-left px-3 py-2.5 font-semibold text-gray-600 w-8">#</th>
                      <th className="text-left px-3 py-2.5 font-semibold text-gray-600">Nhân viên</th>
                      <th className="text-left px-3 py-2.5 font-semibold text-gray-600">Phòng ban</th>
                      <th className="text-right px-3 py-2.5 font-semibold text-gray-600">Giờ OT</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {data.top_employees.map((p, i) => (
                      <tr key={p.employee_id}>
                        <td className="px-3 py-2 tabular-nums text-gray-500">{i + 1}</td>
                        <td className="px-3 py-2">
                          <p className="font-medium text-gray-900">{p.full_name}</p>
                          <p className="text-[11px] text-gray-500">{p.employee_code}</p>
                        </td>
                        <td className="px-3 py-2 text-gray-700">{p.department || '—'}</td>
                        <td className="px-3 py-2 text-right tabular-nums font-semibold text-gray-900 whitespace-nowrap">{fmtHours(p.hours)}</td>
                      </tr>
                    ))}
                    {data.top_employees.length === 0 && (
                      <tr><td colSpan={4} className="px-3 py-6 text-center text-gray-500">Chưa có giờ tăng ca đã duyệt trong năm {year}</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default OvertimeStatsPanel;
