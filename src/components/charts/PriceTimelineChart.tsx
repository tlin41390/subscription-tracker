"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatMoney } from "@/lib/format";

export function PriceTimelineChart({
  data,
}: {
  data: { date: string; amount: number }[];
}) {
  return (
    <div
      role="img"
      aria-label="Line chart of the charged amount per renewal over time; jumps in the line are price increases"
    >
      <ResponsiveContainer width="100%" height={240}>
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
          <XAxis
            dataKey="date"
            tick={{ fontSize: 11 }}
            tickMargin={8}
            tickFormatter={(d: string) =>
              new Date(d).toLocaleDateString("en-US", { month: "short", year: "2-digit" })
            }
          />
          <YAxis
            tick={{ fontSize: 11 }}
            tickFormatter={(v: number) => `$${v}`}
            width={48}
            domain={["auto", "auto"]}
          />
          <Tooltip
            formatter={(value) => [formatMoney(Number(value)), "Charged"]}
            labelFormatter={(d) =>
              new Date(String(d)).toLocaleDateString("en-US", {
                year: "numeric",
                month: "long",
                day: "numeric",
              })
            }
          />
          <Line
            type="stepAfter"
            dataKey="amount"
            stroke="#ae1e32"
            strokeWidth={2}
            dot={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
