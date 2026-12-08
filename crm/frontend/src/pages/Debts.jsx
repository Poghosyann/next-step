import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api';
import { AlertCircle, Search, DollarSign, Users, Eye, CheckCircle, X, CreditCard, RefreshCw, Edit2, Check, ArrowLeft } from 'lucide-react';
import { useToast } from '../context/ToastContext';

const Debts = () => {
  const navigate = useNavigate();
  const { addToast } = useToast();

  const [debtors, setDebtors] = useState([]);
  const [totalDebtors, setTotalDebtors] = useState(0);
  const [totalDebtAmount, setTotalDebtAmount] = useState(0);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [courseFilter, setCourseFilter] = useState('all');
  const [coursesList, setCoursesList] = useState([]);
  const [editingStudentId, setEditingStudentId] = useState(null);
  const [editingLessonsVal, setEditingLessonsVal] = useState(0);

  const defaultDirections = [
    'Ֆինանսական հաշվառում',
    'Հարկային հաշվառում',
    '1C ՀԾ ծրագրեր',
    'Գլխավոր հաշվապահի դասընթաց',
    'Excel'
  ];

  const allDirections = Array.from(new Set([
    ...defaultDirections,
    ...coursesList.map(c => c.title)
  ])).filter(Boolean);

  useEffect(() => {
    api.get('/courses').then(res => setCoursesList(res.data || [])).catch(console.error);
  }, []);

  // Quick Payment Modal state
  const [payingStudent, setPayingStudent] = useState(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Կանխիկ');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [submittingPayment, setSubmittingPayment] = useState(false);

  const fetchDebts = useCallback(async () => {
    try {
      setLoading(true);
      const params = {};
      if (search.trim()) params.search = search.trim();
      if (courseFilter && courseFilter !== 'all') params.course_direction = courseFilter;

      const res = await api.get('/debts', { params });
      setDebtors(res.data.items || []);
      setTotalDebtors(res.data.total_debtors || 0);
      setTotalDebtAmount(res.data.total_debt_amount || 0);
    } catch (err) {
      console.error('Error fetching debts:', err);
      addToast('Սխալ պարտքերի ցանկը բեռնելիս', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, courseFilter, addToast]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchDebts();
    }, 250);
    return () => clearTimeout(timer);
  }, [fetchDebts]);

  const handleQuickPay = (student) => {
    setPayingStudent(student);
    const suggestedAmount = student.balance < 0 ? Math.abs(student.balance) : (student.monthly_fee || 36000);
    setPaymentAmount(suggestedAmount);
    setPaymentMethod('Կանխիկ');
    setPaymentNotes(`Պարտքի մարում (${student.full_name})`);
  };

  const handleSaveStudentLessons = async (studentId) => {
    try {
      await api.put(`/students/${studentId}/lessons`, {
        attended_lessons: parseInt(editingLessonsVal, 10) || 0
      });
      setEditingStudentId(null);
      fetchDebts();
      addToast('Ուսանողի դասերի քանակը և բալանսը թարմացվեցին', 'success');
    } catch (err) {
      console.error(err);
      addToast('Սխալ դասերի քանակը թարմացնելիս', 'error');
    }
  };

  const handlePaymentSubmit = async (e) => {
    e.preventDefault();
    if (!payingStudent || !paymentAmount) return;

    try {
      setSubmittingPayment(true);
      await api.post('/payments', {
        student_id: payingStudent.id,
        amount: parseInt(paymentAmount, 10),
        method: paymentMethod,
        notes: paymentNotes
      });
      addToast(`Վճարումը (${parseInt(paymentAmount, 10).toLocaleString()} ֏) հաջողությամբ գրանցվեց`, 'success');
      setPayingStudent(null);
      fetchDebts();
    } catch (err) {
      console.error('Payment error:', err);
      addToast('Սխալ վճարումը գրանցելիս', 'error');
    } finally {
      setSubmittingPayment(false);
    }
  };

  if (payingStudent) {
    return (
      <div className="p-8 max-w-2xl mx-auto">
        <div className="flex items-center gap-4 mb-6">
          <button
            type="button"
            onClick={() => setPayingStudent(null)}
            className="p-2.5 bg-white border border-gray-200 rounded-xl text-gray-600 hover:text-gray-900 hover:bg-gray-50 transition shadow-sm"
            title="Վերադառնալ"
          >
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1 className="text-2xl font-bold text-gray-800">Մուտքագրել Վճարում</h1>
            <p className="text-sm text-gray-500">
              {payingStudent.full_name} ({payingStudent.course_direction || 'Առանց դասընթացի'})
            </p>
          </div>
        </div>

        <div className="glass-panel bg-white p-8">
          <form onSubmit={handlePaymentSubmit} className="space-y-5">
            <div className="bg-red-50 border border-red-100 rounded-lg p-3.5 text-sm flex justify-between items-center">
              <span className="text-red-700 font-medium">Ընթացիկ պարտք:</span>
              <span className="font-extrabold text-red-600 text-base">{payingStudent.balance?.toLocaleString()} ֏</span>
            </div>

            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1.5">Վճարվող Գումար (AMD) *</label>
              <input
                required
                type="number"
                value={paymentAmount}
                onChange={(e) => setPaymentAmount(e.target.value)}
                className="glass-input w-full font-bold text-lg text-emerald-700"
                placeholder="36000"
              />
            </div>

            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1.5">Վճարման Եղանակ</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="glass-input w-full"
              >
                <option value="Կանխիկ">Կանխիկ</option>
                <option value="Փոխանցում">Բանկային փոխանցում</option>
                <option value="Քարտ">Քարտային վճարում (POS)</option>
                <option value="Idram">Idram / Telcell</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1.5">Նշումներ</label>
              <input
                type="text"
                value={paymentNotes}
                onChange={(e) => setPaymentNotes(e.target.value)}
                className="glass-input w-full"
                placeholder="Լրացուցիչ նշում..."
              />
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setPayingStudent(null)}
                className="px-6 py-2.5 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 transition font-medium"
              >
                Չեղարկել
              </button>
              <button
                type="submit"
                disabled={submittingPayment}
                className="glass-button px-8 py-2.5"
              >
                {submittingPayment ? 'Գրանցվում է...' : 'Հաստատել Վճարումը'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="p-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-extrabold text-gray-800 tracking-tight flex items-center gap-3">
            <span className="p-2 bg-red-100 text-red-600 rounded-lg">
              <AlertCircle size={28} />
            </span>
            <span>Պարտքերի Կառավարում</span>
          </h1>
          <p className="text-gray-500 mt-1">Ուսանողներ, որոնց բալանսը բացասական է կամ սպառված</p>
        </div>
        <button
          onClick={fetchDebts}
          className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-200 text-gray-700 rounded-lg hover:bg-gray-50 transition shadow-sm font-medium"
        >
          <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          Թարմացնել
        </button>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
        <div className="glass-panel p-6 border-l-4 border-l-red-500 bg-white">
          <div className="flex justify-between items-center">
            <div>
              <p className="text-sm font-bold text-gray-500 uppercase tracking-wider">Ընդհանուր Պարտքի Գումար</p>
              {loading ? (
                <div className="h-9 w-40 bg-red-100/70 rounded-lg animate-pulse mt-2" />
              ) : (
                <h3 className="text-3xl font-extrabold text-red-600 mt-2">
                  -{totalDebtAmount.toLocaleString()} ֏
                </h3>
              )}
            </div>
            <div className="p-4 bg-red-50 text-red-600 rounded-xl">
              <DollarSign size={32} />
            </div>
          </div>
        </div>

        <div className="glass-panel p-6 border-l-4 border-l-brand bg-white">
          <div className="flex justify-between items-center">
            <div>
              <p className="text-sm font-bold text-gray-500 uppercase tracking-wider">Պարտապան Ուսանողներ</p>
              {loading ? (
                <div className="h-9 w-32 bg-gray-200 rounded-lg animate-pulse mt-2" />
              ) : (
                <h3 className="text-3xl font-extrabold text-gray-800 mt-2">
                  {totalDebtors} <span className="text-base font-normal text-gray-500">ուսանող</span>
                </h3>
              )}
            </div>
            <div className="p-4 bg-brand/10 text-brand rounded-xl">
              <Users size={32} />
            </div>
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="glass-panel p-4 mb-6 flex flex-col md:flex-row gap-4 items-center justify-between bg-white">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-3 top-3 text-gray-400" size={18} />
          <input
            type="text"
            placeholder="Որոնել ըստ անվան, հեռախոսի կամ էլ. հասցեի..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="glass-input pl-10 w-full"
          />
        </div>
        <div className="w-full md:w-72">
          <select
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            className="glass-input w-full"
          >
            <option value="all">Բոլոր ուղղությունները</option>
            {allDirections.map((dir, idx) => (
              <option key={idx} value={dir}>{dir}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Debtors Table */}
      <div className="glass-panel overflow-hidden bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-gray-800">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50/60 text-gray-500 text-xs font-semibold uppercase tracking-wider">
                <th className="p-3.5 whitespace-nowrap">Ուսանող</th>
                <th className="p-3.5 whitespace-nowrap">Հեռախոսահամար</th>
                <th className="p-3.5 whitespace-nowrap">Ուղղություն</th>
                <th className="p-3.5 text-center whitespace-nowrap">Ամսավճար (8 դաս)</th>
                <th className="p-3.5 text-center whitespace-nowrap">Արված Դասեր</th>
                <th className="p-3.5 text-right whitespace-nowrap">Վճարված Է</th>
                <th className="p-3.5 text-right whitespace-nowrap">Պարտքի Չափ</th>
                <th className="p-3.5 text-right whitespace-nowrap">Գործողություն</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx} className="border-b border-gray-100 animate-pulse">
                    <td className="p-3.5">
                      <div className="h-4 w-36 bg-gray-200 rounded mb-1.5" />
                      <div className="h-3 w-28 bg-gray-100 rounded" />
                    </td>
                    <td className="p-3.5"><div className="h-4 w-28 bg-gray-200 rounded" /></td>
                    <td className="p-3.5"><div className="h-4 w-40 bg-gray-200 rounded" /></td>
                    <td className="p-3.5 text-center"><div className="h-4 w-16 bg-gray-200 rounded mx-auto" /></td>
                    <td className="p-3.5 text-center"><div className="h-5 w-14 bg-gray-200 rounded mx-auto" /></td>
                    <td className="p-3.5 text-right"><div className="h-4 w-20 bg-gray-200 rounded ml-auto" /></td>
                    <td className="p-3.5 text-right"><div className="h-6 w-24 bg-red-100 rounded-md ml-auto" /></td>
                    <td className="p-3.5 text-right"><div className="h-8 w-28 bg-gray-200 rounded-lg ml-auto" /></td>
                  </tr>
                ))
              ) : (
                debtors.map((st) => (
                <tr key={st.id} className="border-b border-gray-100 hover:bg-red-50/20 transition">
                  <td className="p-3.5 whitespace-nowrap">
                    <div className="font-bold text-gray-800">{st.full_name}</div>
                    <div className="text-xs text-gray-400">{st.email}</div>
                  </td>
                  <td className="p-3.5 font-medium text-gray-700 whitespace-nowrap">{st.phone}</td>
                  <td className="p-3.5 whitespace-nowrap">
                    <div className="text-brand font-semibold text-sm">{st.course_direction}</div>
                    {st.student_groups && st.student_groups.some(g => g.group_name && g.group_name.trim()) && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {st.student_groups
                          .filter(g => g.group_name && g.group_name.trim())
                          .map(g => (
                            <span key={g.group_id} className="inline-block text-[11px] font-semibold px-1.5 py-0.2 rounded bg-gray-100 text-gray-700 border border-gray-200">
                              {g.group_name}
                            </span>
                          ))}
                      </div>
                    )}
                  </td>
                  <td className="p-3.5 text-center text-sm font-medium text-gray-600 whitespace-nowrap">
                    {(st.effective_monthly_fee || st.monthly_fee || 0).toLocaleString()} ֏
                  </td>
                  <td className="p-3.5 text-center whitespace-nowrap">
                    {editingStudentId === st.id ? (
                      <div className="inline-flex items-center gap-1">
                        <input
                          type="number"
                          min="0"
                          value={editingLessonsVal}
                          onChange={(e) => setEditingLessonsVal(e.target.value)}
                          className="w-16 px-2 py-0.5 text-xs border border-brand rounded bg-white text-center font-bold focus:outline-none"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveStudentLessons(st.id)}
                          className="p-1 bg-emerald-600 text-white rounded hover:bg-emerald-700"
                          title="Պահպանել"
                        >
                          <Check size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingStudentId(null)}
                          className="p-1 bg-gray-200 text-gray-600 rounded hover:bg-gray-300"
                          title="Չեղարկել"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ) : (
                      <div className="inline-flex flex-col items-center gap-0.5">
                        <div className="inline-flex items-center gap-1.5">
                          <span className="inline-block bg-gray-100 text-gray-700 px-2 py-0.5 rounded text-xs font-semibold">
                            {st.total_lessons_attended || 0}
                            {st.max_course_lessons > 0 ? `/${st.max_course_lessons}` : ''} դաս
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingStudentId(st.id);
                              setEditingLessonsVal(st.total_lessons_attended || 0);
                            }}
                            className="p-1 text-gray-400 hover:text-brand rounded hover:bg-brand/10 transition"
                            title="Խմբագրել ուսանողի դասերի քանակը"
                          >
                            <Edit2 size={13} />
                          </button>
                        </div>
                        {st.billed_months > 0 && (
                          <span className="text-[10px] font-semibold text-gray-400">
                            {st.billed_months}{st.max_months > 0 ? `/${st.max_months}` : ''} ամիս
                          </span>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="p-3.5 text-right font-medium text-gray-700 whitespace-nowrap">
                    {(st.total_paid || 0).toLocaleString()} ֏
                  </td>
                  <td className="p-3.5 text-right whitespace-nowrap">
                    <span className="inline-block bg-red-100 text-red-700 border border-red-200 px-2.5 py-1 rounded-md font-bold text-sm">
                      {st.balance?.toLocaleString()} ֏
                    </span>
                  </td>
                  <td className="p-3.5 text-right whitespace-nowrap">
                    <div className="flex justify-end items-center gap-2">
                      <button
                        onClick={() => handleQuickPay(st)}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-sm font-medium flex items-center gap-1.5 transition shadow-sm"
                        title="Մուտքագրել վճարում"
                      >
                        <CreditCard size={14} />
                        Վճարել
                      </button>
                      <button
                        onClick={() => navigate(`/students/${st.id}`)}
                        className="p-1.5 text-gray-400 hover:text-gray-800 hover:bg-gray-100 rounded-lg transition"
                        title="Դիտել պրոֆիլը"
                      >
                        <Eye size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
                ))
              )}
              {debtors.length === 0 && !loading && (
                <tr>
                  <td colSpan="8" className="p-16 text-center">
                    <div className="flex flex-col items-center justify-center text-gray-400">
                      <CheckCircle size={48} className="text-emerald-500 mb-3" />
                      <h4 className="text-lg font-bold text-gray-700">Պարտք ունեցող ուսանողներ չկան</h4>
                      <p className="text-sm text-gray-500 mt-1">Բոլոր ուսանողների բալանսը դրական է կամ հաշվեկշիռը զրոյացված է:</p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default Debts;
