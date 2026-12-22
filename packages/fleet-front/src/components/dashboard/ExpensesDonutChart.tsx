import { useQuery } from "@tanstack/react-query";
import { CalendarClockIcon, DownloadIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { cn, formatINR } from "@/lib/utils";
import { orpc } from "@/orpc";
import { downloadExcelCompatibleCsv } from "@/routes/dashboard/accountant/-shared/admin-helpers";
import type { DashboardPeriod, ExpenseCategoryStatsItem } from "./types";

interface ExpensesDonutChartProps {
	period?: DashboardPeriod;
	startDate?: string;
	endDate?: string;
	periodLabel?: string;
	className?: string;
}

const periodOptions = [
	{ value: "all_time", label: "All time" },
	{ value: "last_7d", label: "Last 7 days (Week)" },
	{ value: "last_30d", label: "Last 30 days (Month)" },
	{ value: "last_6m", label: "Last 6 months" },
	{ value: "last_12m", label: "Last 12 months (Year)" },
	{ value: "custom", label: "Custom date range" },
] as const;

function ExpensesDonutChartSkeleton({ className }: { className?: string }) {
	return (
		<div
			className={cn(
				"rounded-[20px] bg-white p-6 shadow-[0px_2px_8px_0px_rgba(0,0,0,0.08)] sm:p-8",
				className,
			)}
		>
			<div className="flex items-start justify-between">
				<div>
					<Skeleton className="h-7 w-56" />
					<Skeleton className="mt-2 h-5 w-64" />
				</div>
				<Skeleton className="h-10 w-44" />
			</div>
			<div className="mt-6 space-y-3">
				{Array.from({ length: 8 }).map((_, idx) => (
					<Skeleton key={`bar-skel-${idx}`} className="h-9 w-full rounded-md" />
				))}
			</div>
		</div>
	);
}

export function ExpensesDonutChart({ className }: ExpensesDonutChartProps) {
	const [period, setPeriod] = useState<DashboardPeriod>("all_time");
	const [startDate, setStartDate] = useState<string | undefined>(undefined);
	const [endDate, setEndDate] = useState<string | undefined>(undefined);

	const isDateRangeInvalid = Boolean(
		period === "custom" && startDate && endDate && startDate > endDate,
	);

	const { data, isLoading } = useQuery({
		...orpc.analyst.analytics.expensesStats.queryOptions({
			input: {
				period,
				startDate: isDateRangeInvalid ? undefined : startDate,
				endDate: isDateRangeInvalid ? undefined : endDate,
			},
		}),
		placeholderData: (prev) => prev,
	});

	const expenseStats = (data as ExpenseCategoryStatsItem[] | undefined) ?? [];

	const { chartData, totalAmount, maxAmount } = useMemo(() => {
		const sorted = [...expenseStats].sort((a, b) => b.amount - a.amount);
		const total = sorted.reduce((sum, item) => sum + item.amount, 0);
		const max = sorted.length > 0 ? sorted[0].amount : 0;

		const transformedData = sorted.map((item) => {
			const color = item.color.startsWith("#") ? item.color : `#${item.color}`;
			return {
				category: item.id,
				name: item.name,
				amount: item.amount,
				fill: color,
				percentage: total > 0 ? (item.amount / total) * 100 : 0,
				barWidthPct: max > 0 ? (item.amount / max) * 100 : 0,
			};
		});

		return {
			chartData: transformedData,
			totalAmount: total,
			maxAmount: max,
		};
	}, [expenseStats]);

	const handlePeriodChange = (value: DashboardPeriod | null) => {
		if (!value) return;
		setPeriod(value);
		if (value === "custom") {
			const today = new Date().toISOString().split("T")[0];
			const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
				.toISOString()
				.split("T")[0];
			setStartDate((prev) => prev || thirtyDaysAgo);
			setEndDate((prev) => prev || today);
		} else {
			setStartDate(undefined);
			setEndDate(undefined);
		}
	};

	const handleDownloadCsv = () => {
		if (chartData.length === 0) return;
		const rows = chartData.map((entry) => ({
			Category: entry.name,
			Amount: entry.amount,
			Percentage: `${entry.percentage.toFixed(1)}%`,
		}));
		rows.push({
			Category: `Total (${chartData.length} categories)`,
			Amount: totalAmount,
			Percentage: "100.0%",
		});
		downloadExcelCompatibleCsv("expenses-by-category", rows);
	};

	if (isLoading && !data) {
		return <ExpensesDonutChartSkeleton className={className} />;
	}

	return (
		<section
			className={cn(
				"rounded-[20px] bg-white p-6 shadow-[0px_2px_8px_0px_rgba(0,0,0,0.08)] sm:p-7",
				className,
			)}
		>
			<div className="flex flex-wrap items-start justify-between gap-4">
				<div>
					<h2 className="text-[20px] font-semibold leading-tight text-[#111827] sm:text-[22px]">
						Expenses by Category
					</h2>
					<p className="mt-1 text-[14px] text-[#666] sm:text-[15px]">
						Breakdown of expenses for selected period
					</p>
				</div>

				<div className="flex flex-wrap items-center justify-end gap-2.5">
					<Select
						items={periodOptions}
						value={period}
						onValueChange={handlePeriodChange}
					>
						<SelectTrigger className="h-9 min-w-[165px] rounded-full border border-[#e5e7eb] bg-[#f8fafc] px-3.5 text-[13px] font-medium text-[#111827] shadow-2xs">
							<span className="flex items-center gap-2">
								<CalendarClockIcon className="size-4 shrink-0 text-[#545454]" />
								<SelectValue placeholder="All time" />
							</span>
						</SelectTrigger>
						<SelectContent>
							<SelectGroup>
								{periodOptions.map((option) => (
									<SelectItem key={option.value} value={option.value}>
										{option.label}
									</SelectItem>
								))}
							</SelectGroup>
						</SelectContent>
					</Select>

					{period === "custom" && (
						<div className="flex flex-wrap items-center gap-1.5">
							<Input
								type="date"
								aria-label="Start date"
								value={startDate || ""}
								max={endDate || undefined}
								onChange={(e) => setStartDate(e.target.value)}
								className={cn(
									"h-9 w-[132px] text-xs",
									isDateRangeInvalid &&
										"border-destructive focus-visible:ring-destructive text-destructive",
								)}
							/>
							<span className="text-xs text-muted-foreground">to</span>
							<Input
								type="date"
								aria-label="End date"
								value={endDate || ""}
								min={startDate || undefined}
								onChange={(e) => setEndDate(e.target.value)}
								className={cn(
									"h-9 w-[132px] text-xs",
									isDateRangeInvalid &&
										"border-destructive focus-visible:ring-destructive text-destructive",
								)}
							/>
						</div>
					)}

					<Button
						type="button"
						variant="outline"
						size="icon"
						disabled={chartData.length === 0}
						onClick={handleDownloadCsv}
						aria-label="Export Expenses by Category CSV"
						title="Download CSV"
						className="size-9 rounded-[10px] border-[#e5e7eb] bg-white shadow-[0px_2px_4px_rgba(0,0,0,0.06)] hover:bg-neutral-50"
					>
						<DownloadIcon className="size-4 text-[#1f2939]" />
					</Button>
				</div>
			</div>

			{chartData.length === 0 ? (
				<div className="flex h-60 items-center justify-center text-sm text-[#666]">
					No expenses recorded for this period.
				</div>
			) : (
				<div className="mt-6 flex flex-col">
					{/* Top 10 categories visible (~440px); inner scroll for remaining categories */}
					<div className="max-h-[456px] space-y-1 overflow-y-auto pr-2 [scrollbar-width:thin]">
						{chartData.map((entry) => (
							<div
								key={entry.category}
								className="grid h-[42px] grid-cols-[minmax(120px,190px)_minmax(0,1fr)_auto_auto] items-center gap-3 rounded-lg px-2 transition-colors hover:bg-slate-50 sm:gap-5"
							>
								<div className="flex min-w-0 items-center gap-2.5">
									<span
										className="size-2.5 shrink-0 rounded-full"
										style={{ backgroundColor: entry.fill }}
									/>
									<span
										className="truncate text-[14px] font-medium text-[#111827]"
										title={entry.name}
									>
										{entry.name}
									</span>
								</div>

								<div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
									<div
										className="h-full rounded-full transition-all duration-300"
										style={{
											width: `${maxAmount > 0 ? Math.max(entry.barWidthPct, 1.5) : 0}%`,
											backgroundColor: entry.fill,
										}}
									/>
								</div>

								<span className="min-w-[80px] text-right text-[14px] font-semibold text-[#111827] tabular-nums">
									{formatINR(entry.amount)}
								</span>

								<span className="w-12 text-right text-[13px] font-medium text-[#64748b] tabular-nums">
									{totalAmount > 0
										? `${entry.percentage.toFixed(1)}%`
										: "0.0%"}
								</span>
							</div>
						))}
					</div>

					<div className="mt-4 flex items-center justify-between border-t border-neutral-200 pt-3.5 text-[14px] font-semibold text-[#111827]">
						<span className="font-medium text-[#64748b]">
							Total ({chartData.length}{" "}
							{chartData.length === 1 ? "category" : "categories"})
						</span>
						<span className="text-[16px] font-bold tabular-nums">
							{formatINR(totalAmount)}
						</span>
					</div>
				</div>
			)}
		</section>
	);
}
