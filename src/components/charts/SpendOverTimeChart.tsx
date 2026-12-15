"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatMoney } from "@/lib/format";

export function SpendOverTimeChart({
  data,
}: {
  data: { month: string; total: number }[];
}) {
  return (
    <div role="img" aria-label="Area chart of total subscription spend per month over the last 12 months">
      <ResponsiveContainer width="100%" height={260}>
        <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
          <XAxis dataKey="month" tick={{ fontSize: 11 }} tickMargin={8} />
          <YAxis tick={{ fontSize: 11 }} tickFormatter={(v: number) => `$${v}`} width={48} />
          <Tooltip
            formatter={(value) => [formatMoney(Number(value)), "Spent"]}
            labelFormatter={(month) => monthLabel(String(month))}
          />
          <Area
            type="monotone"
            dataKey="total"
            stroke="#ae1e32"
            fill="#ae1e32"
            fillOpacity={0.15}
            strokeWidth={2}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function monthLabel(key: string): string {
  const [year, month] = key.split("-");
  return new Date(Number(year), Number(month) - 1, 1).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
  });
}
