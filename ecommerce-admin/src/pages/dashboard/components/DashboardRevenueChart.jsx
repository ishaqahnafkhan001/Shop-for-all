import {
    Bar,
    BarChart,
    CartesianGrid,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis
} from 'recharts';

const CustomTooltip = ({ active, payload, label }) => {
    if (!active || !payload?.length) return null;

    return (
        <div className="rounded-xl border border-gray-100 bg-white/90 p-4 shadow-xl backdrop-blur-md">
            <p className="mb-2 text-sm font-semibold text-gray-800">{label}</p>
            {payload.map((entry, index) => (
                <p key={index} className="text-sm font-medium text-slate-700">
                    {entry.name}: <span className="font-bold">৳{Number(entry.value || 0).toLocaleString()}</span>
                </p>
            ))}
        </div>
    );
};

const DashboardRevenueChart = ({ data = [] }) => (
    <div className="h-full flex flex-col"><div className="report-chart-legend"><span><i className="report-dot bg-indigo-600" />Net product sales</span><span><i className="report-dot bg-[#7e963d]" />Product gross profit</span></div><div className="min-h-0 flex-1">
    <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--admin-border)" />
            <XAxis
                dataKey="name"
                axisLine={false}
                tickLine={false}
                tick={{ fill: 'var(--admin-muted)', fontSize: 12 }}
                dy={10}
            />
            <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fill: 'var(--admin-muted)', fontSize: 12 }}
                tickFormatter={(value) => `৳${value}`}
            />
            <Tooltip cursor={{ fill: 'var(--admin-bg)' }} content={<CustomTooltip />} />
            <Bar dataKey="Revenue" name="Net product sales" fill="var(--admin-primary-hover)" radius={[6, 6, 0, 0]} maxBarSize={40} isAnimationActive={false} />
            <Bar dataKey="Profit" name="Product gross profit" fill="#7e963d" radius={[6, 6, 0, 0]} maxBarSize={40} isAnimationActive={false} />
        </BarChart>
    </ResponsiveContainer></div></div>
);

export default DashboardRevenueChart;
