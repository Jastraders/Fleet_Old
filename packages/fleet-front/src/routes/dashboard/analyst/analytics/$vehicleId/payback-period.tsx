import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
	ArrowLeftIcon,
	CalendarIcon,
	ClockIcon,
	TrendingUpIcon,
	TruckIcon,
} from "lucide-react";
import { Suspense, useMemo } from "react";
import {
	Bar,
	CartesianGrid,
	ComposedChart,
	Line,
	ReferenceLine,
	XAxis,
	YAxis,
} from "recharts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import {
	type ChartConfig,
	ChartContainer,
	ChartLegend,
	ChartLegendContent,
	ChartTooltip,
	ChartTooltipContent,
} from "@/components/ui/chart";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import {
	Table,
	TableBody,
	TableCell,
	TableFooter,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { cn, formatINR } from "@/lib/utils";
import { orpc } from "@/orpc";

interface VehicleDetail {
	id: string;
	name: string;
	licensePlate: string;
	model?: string | null;
	year?: number | null;
}

interface VehicleMonthlyStatsItem {
	bucket: string;
	credit: number;
	debit: number;
	profit: number;
}

interface PaybackPeriodSummary {
	monthsToRecover: number | null;
	totalInvestment: number;
	totalProfit: number;
	monthsCount: number;
	avgMonthlyProfit: number;
	remainingAmount: number;
	recoveryProgressPct: number;
	status: "recovered" | "recovering" | "unprofitable" | "no_investment";
	estimatedBreakeven: string | null;
}

interface VehicleSummaryStatsResponse {
	paybackPeriod?: PaybackPeriodSummary;
}

export const Route = createFileRoute(
	"/dashboard/analyst/analytics/$vehicleId/payback-period",
)({
	loader: ({ context: { orpc, queryClient }, params: { vehicleId } }) => {
		queryClient.prefetchQuery(
			orpc.accountant.vehicles.get.queryOptions({ input: { id: vehicleId } }),
		);
		queryClient.prefetchQuery(
			orpc.analyst.analytics.vehicle.summaryStats.queryOptions({
				input: { vehicleId, period: "all_time" },
			}),
		);
		queryClient.prefetchQuery(
			orpc.analyst.analytics.vehicle.vehicleStats.queryOptions({
				input: { vehicleId, period: "all_time" },
			}),
		);
	},
	component: RouteComponent,
});

const chartConfig = {
	cumulativeProfit: {
		label: "Cumulative Profit",
		color: "#16a34a",
	},
	remainingToRecover: {
		label: "Remaining to Recover",
		color: "#d97706",
	},
} satisfies ChartConfig;

function formatMonthYear(isoBucket: string): string {
	const date = new Date(isoBucket);
	if (Number.isNaN(date.getTime())) return isoBucket;
	return date.toLocaleDateString("en-US", {
		month: "long",
		year: "numeric",
	});
}

function formatShortMonth(isoBucket: string): string {
	const date = new Date(isoBucket);
	if (Number.isNaN(date.getTime())) return isoBucket;
	return date.toLocaleDateString("en-US", {
		month: "short",
		year: "numeric",
	});
}

function PaybackPeriodSkeleton() {
	return (
		<div className="flex flex-1 flex-col gap-4 p-4 pt-0">
			<div className="flex items-center gap-4">
				<Skeleton className="h-9 w-9 rounded-md" />
				<div className="space-y-2">
					<Skeleton className="h-7 w-48" />
					<Skeleton className="h-4 w-32" />
				</div>
			</div>
			<div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
				<Skeleton className="h-24 rounded-xl" />
				<Skeleton className="h-24 rounded-xl" />
				<Skeleton className="h-24 rounded-xl" />
				<Skeleton className="h-24 rounded-xl" />
			</div>
			<Skeleton className="h-64 w-full rounded-xl" />
			<Skeleton className="h-80 w-full rounded-xl" />
		</div>
	);
}

function PaybackPeriodContent({ vehicleId }: { vehicleId: string }) {
	const navigate = useNavigate();

	const { data: vehicle } = useSuspenseQuery<VehicleDetail>({
		...orpc.accountant.vehicles.get.queryOptions({ input: { id: vehicleId } }),
	});

	const { data: summaryStats } = useSuspenseQuery<VehicleSummaryStatsResponse>({
		...orpc.analyst.analytics.vehicle.summaryStats.queryOptions({
			input: { vehicleId, period: "all_time" },
		}),
	});

	const { data: monthlyStats } = useSuspenseQuery<VehicleMonthlyStatsItem[]>({
		...orpc.analyst.analytics.vehicle.vehicleStats.queryOptions({
			input: { vehicleId, period: "all_time" },
		}),
	});

	const pb = summaryStats.paybackPeriod;
	const totalInvestment = pb?.totalInvestment ?? 0;

	const monthlyBreakdown = useMemo(() => {
		const chronological = [...(monthlyStats ?? [])].sort((a, b) =>
			a.bucket.localeCompare(b.bucket),
		);

		let cumulativeProfit = 0;
		return chronological.map((item, idx) => {
			const monthIndex = idx + 1;
			cumulativeProfit += item.profit || 0;
			const remainingToRecover = Math.max(
				totalInvestment - cumulativeProfit,
				0,
			);
			const avgProfitToDate = cumulativeProfit / monthIndex;
			const recoveryPct =
				totalInvestment > 0
					? Math.min(Math.max((cumulativeProfit / totalInvestment) * 100, 0), 100)
					: cumulativeProfit > 0
						? 100
						: 0;
			const estMonthsLeft =
				remainingToRecover <= 0
					? 0
					: avgProfitToDate > 0
						? Math.round((remainingToRecover / avgProfitToDate) * 10) / 10
						: null;

			return {
				bucket: item.bucket,
				monthLabel: formatMonthYear(item.bucket),
				shortMonth: formatShortMonth(item.bucket),
				monthNumber: monthIndex,
				revenue: item.credit || 0,
				expenses: item.debit || 0,
				monthProfit: item.profit || 0,
				cumulativeProfit,
				remainingToRecover,
				avgProfitToDate,
				recoveryPct: Math.round(recoveryPct * 10) / 10,
				estMonthsLeft,
			};
		});
	}, [monthlyStats, totalInvestment]);

	const status = pb?.status ?? "unprofitable";
	const isRecovered = status === "recovered";
	const isRecovering = status === "recovering";

	return (
		<div className="flex flex-1 flex-col gap-4 p-4 pt-0">
			{/* Vehicle Info Header */}
			<div className="flex flex-wrap items-center justify-between gap-4">
				<div className="flex items-center gap-4">
					<Button
						variant="outline"
						size="icon"
						type="button"
						onClick={() =>
							navigate({
								to: "/dashboard/analyst/analytics/$vehicleId",
								params: { vehicleId },
							})
						}
					>
						<ArrowLeftIcon className="h-4 w-4" />
					</Button>
					<div>
						<div className="flex items-center gap-2">
							<TruckIcon className="h-5 w-5 text-muted-foreground" />
							<h1 className="text-2xl font-bold tracking-tight">
								{vehicle.name} — Payback Period
							</h1>
						</div>
						<p className="text-sm text-muted-foreground">
							{vehicle.licensePlate}
							{vehicle.model ? ` • ${vehicle.model}` : ""}
							{vehicle.year ? ` (${vehicle.year})` : ""}
						</p>
					</div>
				</div>

				<Badge
					variant="outline"
					className={cn(
						"px-3 py-1 text-xs font-semibold",
						isRecovered
							? "border-emerald-300 bg-emerald-100 text-emerald-800"
							: isRecovering
								? "border-amber-300 bg-amber-100 text-amber-800"
								: "border-rose-300 bg-rose-100 text-rose-800",
					)}
				>
					{isRecovered
						? "Capital Recovered"
						: isRecovering && pb?.estimatedBreakeven
							? `Est. Breakeven: ${pb.estimatedBreakeven}`
							: status === "no_investment"
								? "No CapEx Recorded"
								: "Needs Positive Profit"}
				</Badge>
			</div>

			{/* Key Payback Metrics Strip */}
			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
				<Card className="shadow-xs">
					<CardHeader className="pb-2">
						<CardDescription>Total Investment (CapEx)</CardDescription>
						<CardTitle className="text-2xl font-bold tabular-nums">
							{formatINR(totalInvestment)}
						</CardTitle>
					</CardHeader>
				</Card>

				<Card className="shadow-xs">
					<CardHeader className="pb-2">
						<CardDescription>
							Total Profit ({pb?.monthsCount ?? 0}{" "}
							{pb?.monthsCount === 1 ? "Month" : "Months"})
						</CardDescription>
						<CardTitle
							className={cn(
								"text-2xl font-bold tabular-nums",
								(pb?.totalProfit ?? 0) >= 0
									? "text-emerald-600"
									: "text-destructive",
							)}
						>
							{formatINR(pb?.totalProfit ?? 0)}
						</CardTitle>
					</CardHeader>
				</Card>

				<Card className="shadow-xs">
					<CardHeader className="pb-2">
						<CardDescription>Average Monthly Profit</CardDescription>
						<CardTitle className="text-2xl font-bold tabular-nums">
							{formatINR(pb?.avgMonthlyProfit ?? 0)}
						</CardTitle>
					</CardHeader>
				</Card>

				<Card
					className={cn(
						"border-2 shadow-sm",
						isRecovered
							? "border-emerald-400/70 bg-linear-to-br from-emerald-50/90 via-white to-teal-50/60"
							: "border-amber-400/80 bg-linear-to-br from-amber-50/90 via-white to-orange-50/70",
					)}
				>
					<CardHeader className="pb-2">
						<CardDescription className="flex items-center gap-1.5 font-semibold text-foreground/80">
							<ClockIcon
								className={cn(
									"h-4 w-4",
									isRecovered ? "text-emerald-600" : "text-amber-600",
								)}
							/>
							Months to Recover
						</CardDescription>
						<CardTitle
							className={cn(
								"text-2xl font-bold tabular-nums",
								isRecovered
									? "text-emerald-700"
									: isRecovering
										? "text-amber-700"
										: "text-destructive",
							)}
						>
							{status === "no_investment" || isRecovered
								? "0 Months"
								: pb?.monthsToRecover !== null &&
									  pb?.monthsToRecover !== undefined
									? `${pb.monthsToRecover} ${
											pb.monthsToRecover === 1 ? "Month" : "Months"
										}`
									: "N/A"}
						</CardTitle>
					</CardHeader>
				</Card>
			</div>

			{/* Formula Summary Banner */}
			<div className="rounded-xl border border-amber-200/80 bg-amber-50/50 px-4 py-3 text-xs text-muted-foreground sm:text-sm">
				<span className="font-semibold text-foreground">Formula:</span>{" "}
				Months to Recover = (Total Investment − Total Profit) ÷ (Total Profit ÷
				N) ={" "}
				<span className="font-medium text-foreground">
					({formatINR(totalInvestment)} − {formatINR(pb?.totalProfit ?? 0)}) ÷{" "}
					{formatINR(pb?.avgMonthlyProfit ?? 0)}
				</span>{" "}
				={" "}
				<span className="font-bold text-amber-800">
					{status === "no_investment" || isRecovered
						? "0 Months (Recovered)"
						: pb?.monthsToRecover !== null && pb?.monthsToRecover !== undefined
							? `${pb.monthsToRecover} Months`
							: "N/A"}
				</span>
			</div>

			{/* Month-by-Month Calculation Breakdown Table */}
			<Card className="shadow-xs">
				<CardHeader>
					<CardTitle className="flex items-center gap-2 text-lg font-semibold">
						<CalendarIcon className="h-5 w-5 text-muted-foreground" />
						Month-by-Month Payback Calculation
					</CardTitle>
					<CardDescription>
						Cumulative capital recovery and remaining payback period after each
						month
					</CardDescription>
				</CardHeader>
				<CardContent>
					{monthlyBreakdown.length === 0 ? (
						<div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
							No monthly transaction data recorded for this vehicle yet.
						</div>
					) : (
						<div className="overflow-hidden rounded-lg border">
							<Table>
								<TableHeader className="bg-muted/50">
									<TableRow>
										<TableHead>Month</TableHead>
										<TableHead className="text-right">Revenue</TableHead>
										<TableHead className="text-right">Expenses</TableHead>
										<TableHead className="text-right">Month Profit</TableHead>
										<TableHead className="text-right">
											Cumulative Profit
										</TableHead>
										<TableHead className="text-right">
											Remaining to Recover
										</TableHead>
										<TableHead className="text-right">Avg/Mo Profit</TableHead>
										<TableHead className="text-right">Recovered %</TableHead>
										<TableHead className="text-right">
											Est. Months Left
										</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{monthlyBreakdown.map((row) => (
										<TableRow key={row.bucket}>
											<TableCell className="font-medium">
												<span className="mr-1.5 text-xs text-muted-foreground">
													M{row.monthNumber}
												</span>
												{row.monthLabel}
											</TableCell>
											<TableCell className="text-right text-emerald-600 tabular-nums">
												{formatINR(row.revenue)}
											</TableCell>
											<TableCell className="text-right text-rose-600 tabular-nums">
												{formatINR(row.expenses)}
											</TableCell>
											<TableCell
												className={cn(
													"text-right font-medium tabular-nums",
													row.monthProfit >= 0
														? "text-foreground"
														: "text-destructive",
												)}
											>
												{formatINR(row.monthProfit)}
											</TableCell>
											<TableCell className="text-right font-semibold text-emerald-700 tabular-nums">
												{formatINR(row.cumulativeProfit)}
											</TableCell>
											<TableCell className="text-right font-medium text-amber-700 tabular-nums">
												{formatINR(row.remainingToRecover)}
											</TableCell>
											<TableCell className="text-right tabular-nums">
												{formatINR(row.avgProfitToDate)}
											</TableCell>
											<TableCell className="text-right font-medium tabular-nums">
												{row.recoveryPct}%
											</TableCell>
											<TableCell className="text-right font-semibold tabular-nums">
												{row.estMonthsLeft === null
													? "N/A"
													: row.estMonthsLeft === 0
														? "Recovered"
														: `${row.estMonthsLeft} mo`}
											</TableCell>
										</TableRow>
									))}
								</TableBody>
								<TableFooter>
									<TableRow className="bg-muted/60 font-semibold">
										<TableCell>
											Current ({monthlyBreakdown.length}{" "}
											{monthlyBreakdown.length === 1 ? "month" : "months"})
										</TableCell>
										<TableCell className="text-right text-emerald-700 tabular-nums">
											{formatINR(
												monthlyBreakdown.reduce((s, r) => s + r.revenue, 0),
											)}
										</TableCell>
										<TableCell className="text-right text-rose-700 tabular-nums">
											{formatINR(
												monthlyBreakdown.reduce((s, r) => s + r.expenses, 0),
											)}
										</TableCell>
										<TableCell className="text-right tabular-nums">
											{formatINR(pb?.totalProfit ?? 0)}
										</TableCell>
										<TableCell className="text-right text-emerald-700 tabular-nums">
											{formatINR(pb?.totalProfit ?? 0)}
										</TableCell>
										<TableCell className="text-right text-amber-700 tabular-nums">
											{formatINR(pb?.remainingAmount ?? 0)}
										</TableCell>
										<TableCell className="text-right tabular-nums">
											{formatINR(pb?.avgMonthlyProfit ?? 0)}
										</TableCell>
										<TableCell className="text-right tabular-nums">
											{pb?.recoveryProgressPct ?? 0}%
										</TableCell>
										<TableCell className="text-right font-bold text-amber-800 tabular-nums">
											{isRecovered || status === "no_investment"
												? "0 mo"
												: pb?.monthsToRecover !== null &&
													  pb?.monthsToRecover !== undefined
													? `${pb.monthsToRecover} mo`
													: "N/A"}
										</TableCell>
									</TableRow>
								</TableFooter>
							</Table>
						</div>
					)}
				</CardContent>
			</Card>

			{/* Capital Recovery Graph Below Table */}
			<Card className="shadow-xs">
				<CardHeader>
					<CardTitle className="flex items-center gap-2 text-lg font-semibold">
						<TrendingUpIcon className="h-5 w-5 text-muted-foreground" />
						Capital Recovery Progress Graph
					</CardTitle>
					<CardDescription>
						Cumulative profit vs remaining investment against the CapEx target (
						{formatINR(totalInvestment)})
					</CardDescription>
				</CardHeader>
				<CardContent>
					{monthlyBreakdown.length === 0 ? (
						<div className="flex h-60 items-center justify-center text-sm text-muted-foreground">
							No chart data available yet.
						</div>
					) : (
						<ChartContainer
							id="vehicle-payback-chart"
							config={chartConfig}
							className="h-[320px] w-full"
						>
							<ComposedChart
								data={monthlyBreakdown}
								margin={{ top: 16, right: 16, left: 8, bottom: 8 }}
							>
								<CartesianGrid vertical={false} strokeDasharray="3 3" />
								<XAxis
									dataKey="shortMonth"
									tickLine={false}
									axisLine={false}
									tickMargin={8}
								/>
								<YAxis
									tickLine={false}
									axisLine={false}
									tickFormatter={(val) =>
										new Intl.NumberFormat("en-IN", {
											style: "currency",
											currency: "INR",
											maximumFractionDigits: 0,
										}).format(Number(val))
									}
								/>
								<ChartTooltip
									content={
										<ChartTooltipContent
											formatter={(value, name) => (
												<div className="flex w-full items-center justify-between gap-4">
													<span className="text-muted-foreground">
														{name === "cumulativeProfit"
															? "Cumulative Profit"
															: "Remaining to Recover"}
													</span>
													<span className="font-mono font-semibold tabular-nums">
														{formatINR(Number(value))}
													</span>
												</div>
											)}
										/>
									}
								/>
								<ChartLegend content={<ChartLegendContent />} />
								{totalInvestment > 0 && (
									<ReferenceLine
										y={totalInvestment}
										stroke="#0f172a"
										strokeDasharray="5 5"
										label={{
											value: `CapEx Target: ${formatINR(totalInvestment)}`,
											position: "insideTopRight",
											fill: "#0f172a",
											fontSize: 12,
										}}
									/>
								)}
								<Bar
									dataKey="cumulativeProfit"
									fill="var(--color-cumulativeProfit)"
									radius={[6, 6, 0, 0]}
									maxBarSize={48}
								/>
								<Line
									type="monotone"
									dataKey="remainingToRecover"
									stroke="var(--color-remainingToRecover)"
									strokeWidth={2.5}
									dot={{ r: 4 }}
									activeDot={{ r: 6 }}
								/>
							</ComposedChart>
						</ChartContainer>
					)}
				</CardContent>
			</Card>
		</div>
	);
}

function RouteComponent() {
	const { vehicleId } = Route.useParams();

	return (
		<>
			<header className="flex h-16 shrink-0 items-center justify-between gap-2 transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12">
				<div className="flex items-center gap-2 px-4">
					<SidebarTrigger className="-ml-1" />
					<Separator
						orientation="vertical"
						className="mr-2 data-[orientation=vertical]:h-4 self-center!"
					/>
					<span className="text-sm font-medium text-muted-foreground">
						Payback Period
					</span>
				</div>
			</header>
			<div className="@container/main flex flex-1 flex-col gap-2">
				<Suspense fallback={<PaybackPeriodSkeleton />}>
					<PaybackPeriodContent vehicleId={vehicleId} />
				</Suspense>
			</div>
		</>
	);
}
