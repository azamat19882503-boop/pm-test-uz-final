import { lazy, Suspense, type ComponentProps } from 'react';

export interface LazyBarSeries {
  dataKey: string;
  name?: string;
  fill: string;
  radius?: [number, number, number, number];
  maxBarSize?: number;
}

export interface LazyBarChartProps {
  data: Array<Record<string, string | number>>;
  xAxisKey: string;
  bars: LazyBarSeries[];
  heightClassName?: string;
  margin?: { top?: number; right?: number; left?: number; bottom?: number };
  yAxisUnit?: string;
  yAxisDomain?: [number, number];
  xAxisTick?: Record<string, string | number>;
  yAxisTick?: Record<string, string | number>;
  hideAxesLines?: boolean;
  gridStroke?: string;
  tooltipContentStyle?: ComponentProps<'div'>['style'];
}

const RechartsBarChartImpl = lazy(() =>
  import('recharts').then((m) => {
    const { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } = m;
    function InnerBarChart({
      data,
      xAxisKey,
      bars,
      margin,
      yAxisUnit,
      yAxisDomain,
      xAxisTick,
      yAxisTick,
      hideAxesLines = false,
      gridStroke = '#E6EEF7',
      tooltipContentStyle,
    }: Omit<LazyBarChartProps, 'heightClassName'>) {
      return (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={margin}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
            <XAxis
              dataKey={xAxisKey}
              tick={xAxisTick}
              axisLine={hideAxesLines ? false : undefined}
              tickLine={hideAxesLines ? false : undefined}
            />
            <YAxis
              domain={yAxisDomain}
              tick={yAxisTick}
              unit={yAxisUnit}
              axisLine={hideAxesLines ? false : undefined}
              tickLine={hideAxesLines ? false : undefined}
            />
            <Tooltip contentStyle={tooltipContentStyle} />
            {bars.map((bar) => (
              <Bar
                key={bar.dataKey}
                dataKey={bar.dataKey}
                name={bar.name}
                fill={bar.fill}
                radius={bar.radius}
                maxBarSize={bar.maxBarSize}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      );
    }
    return { default: InnerBarChart };
  }),
);

function ChartSkeleton() {
  return (
    <div
      className="h-full w-full rounded-2xl bg-slate-100/80 animate-pulse flex items-end gap-3 p-4"
      role="status"
      aria-label="Grafik yuklanmoqda"
    >
      <div className="flex-1 h-1/3 rounded-t-lg bg-slate-200/80" />
      <div className="flex-1 h-2/3 rounded-t-lg bg-slate-200/80" />
      <div className="flex-1 h-1/2 rounded-t-lg bg-slate-200/80" />
      <div className="flex-1 h-4/5 rounded-t-lg bg-slate-200/80" />
      <div className="flex-1 h-3/5 rounded-t-lg bg-slate-200/80" />
    </div>
  );
}

export function LazyBarChart({
  heightClassName = 'h-[260px] w-full',
  ...props
}: LazyBarChartProps) {
  return (
    <div className={heightClassName}>
      <Suspense fallback={<ChartSkeleton />}>
        <RechartsBarChartImpl {...props} />
      </Suspense>
    </div>
  );
}
